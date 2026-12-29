#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod commands;
mod discovery;
mod net;
mod received;
mod service;
mod system;
use anyhow::{bail, ensure, Context, Result};
use net::{Tls, PORT};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{Emitter, Manager};
use uuid::Uuid;

fn string(v: &Value) -> Result<&str> {
    v.as_str().context("参数无效")
}
fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
fn elapsed(start: Instant) -> Value {
    json!((start.elapsed().as_secs_f64() * 10000.).round() / 10.)
}
fn save(file: &Path, data: &Value) -> Result<()> {
    let mut tmp = tempfile::NamedTempFile::new_in(file.parent().unwrap())?;
    serde_json::to_writer(tmp.as_file_mut(), data)?;
    tmp.as_file().sync_all()?;
    tmp.persist(file)?;
    Ok(())
}
struct State {
    data: Value,
    seen: HashMap<String, Instant>,
    unread: HashMap<String, u32>,
    focused: Vec<String>,
    deliveries: Vec<Value>,
    progress: HashMap<String, f64>,
    limited: bool,
    alerts: Vec<Value>,
}
struct App {
    dir: PathBuf,
    _lock: fs::File,
    tls: Tls,
    port: u16,
    state: Mutex<State>,
    window: Option<tauri::AppHandle>,
    uploads: Mutex<HashMap<Uuid, commands::Upload>>,
    dirty: std::sync::atomic::AtomicBool,
    discovery: Mutex<Option<Arc<std::net::UdpSocket>>>,
}
impl App {
    fn load(
        dir: PathBuf,
        legacy: &Path,
        downloads: PathBuf,
        port: u16,
        window: Option<tauri::AppHandle>,
    ) -> Result<Arc<Self>> {
        fs::create_dir_all(&dir)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&dir, fs::Permissions::from_mode(0o700))?;
        }
        let lock = fs::File::create(dir.join("session.lock"))?;
        fs2::FileExt::try_lock_exclusive(&lock).context("星联已在运行")?;
        // The session lock guarantees no live process owns leftover partial uploads.
        if let Ok(entries) = fs::read_dir(dir.join("clipboard-files")) {
            for entry in entries.flatten() {
                if entry.file_name().to_string_lossy().starts_with(".upload-") {
                    let _ = fs::remove_file(entry.path());
                }
            }
        }
        let file = dir.join("state.json");
        let importing = !file.try_exists()? && legacy.join("identity.json").try_exists()?;
        if importing {
            let identity: Value = serde_json::from_slice(&fs::read(legacy.join("identity.json"))?)?;
            save(&dir.join("identity.json"), &identity)?;
        }
        let tls = Tls::load(&dir)?;
        let source = if importing {
            legacy.join("state.json")
        } else {
            file.clone()
        };
        let mut data = if source.try_exists()? {
            serde_json::from_slice(&fs::read(source)?)?
        } else {
            json!({"settings":{"name":std::env::var("COMPUTERNAME").or_else(|_|std::env::var("USER")).unwrap_or("我的设备".into()),"downloadDir":downloads,"notificationSound":true},"threads":{},"peers":{}})
        };
        ensure!(
            data["settings"].is_object() && data["peers"].is_object(),
            "本地数据格式无效"
        );
        for thread in data["threads"]
            .as_object_mut()
            .context("记录无效")?
            .values_mut()
        {
            for item in thread.as_array_mut().context("会话无效")? {
                ensure!(item.is_object(), "消息记录无效");
                if item["status"] == "sending" || item["status"] == "downloading" {
                    item["status"] = json!("failed");
                    item["error"] = json!("上次操作被中断");
                }
                if importing {
                    if let Some(path) = item["source"].as_str().map(PathBuf::from) {
                        if path.parent() == Some(&legacy.join("clipboard-files")) && path.is_file()
                        {
                            let folder = dir.join("clipboard-files");
                            fs::create_dir_all(&folder)?;
                            let dst = folder.join(path.file_name().unwrap());
                            fs::copy(path, &dst)?;
                            item["sourceTime"] = service::modified(&fs::metadata(&dst)?)?;
                            item["source"] = json!(dst);
                        }
                    }
                }
            }
        }
        save(&file, &data)?;
        Ok(Arc::new(Self {
            dir,
            _lock: lock,
            tls,
            port,
            window,
            uploads: Mutex::new(HashMap::new()),
            dirty: true.into(),
            discovery: Mutex::new(None),
            state: Mutex::new(State {
                data,
                seen: HashMap::new(),
                unread: HashMap::new(),
                focused: Vec::new(),
                deliveries: vec![],
                progress: HashMap::new(),
                limited: true,
                alerts: vec![],
            }),
        }))
    }
    fn profile(&self) -> Value {
        let state = self.state.lock().unwrap();
        json!({"id":self.tls.id,"name":state.data["settings"]["name"],"port":self.port,"platform":if cfg!(windows){"win32"}else{"darwin"}})
    }
    fn change(&self) {
        self.dirty.store(true, std::sync::atomic::Ordering::Release);
    }
    fn edit<T>(&self, action: impl FnOnce(&mut Value) -> Result<T>) -> Result<T> {
        let mut state = self.state.lock().unwrap();
        let mut next = state.data.clone();
        let value = action(&mut next)?;
        save(&self.dir.join("state.json"), &next)?;
        state.data = next;
        self.change();
        Ok(value)
    }
    fn snapshot(&self) -> Value {
        let profile = self.profile();
        let addresses: Vec<_> = net::adapters()
            .iter()
            .map(|i| format!("{}:{}", i.ip(), self.port))
            .collect();
        let state = self.state.lock().unwrap();
        let mut peers = vec![];
        for (id, p) in state.data["peers"].as_object().unwrap() {
            let mut peer = p.clone();
            peer["online"] = json!(state
                .seen
                .get(id)
                .is_some_and(|at| at.elapsed().as_secs() < 22));
            peer["ids"] = json!([id]);
            peers.push(peer);
        }
        let mut threads = state.data["threads"].clone();
        for rows in threads.as_object_mut().unwrap().values_mut() {
            for row in rows.as_array_mut().unwrap() {
                if row["source"].is_string()
                    && matches!(row["status"].as_str(), Some("complete" | "declined"))
                    && row["textAttachment"] != true
                    && row["source"]
                        == json!(self
                            .dir
                            .join("clipboard-files")
                            .join(row["id"].as_str().unwrap_or("")))
                {
                    row["sourceReleased"] = json!(true);
                }
                let saved = row["savedPath"].is_string();
                row["saved"] = json!(saved);
                row["progress"] = json!(state.progress.get(row["id"].as_str().unwrap_or("")));
                for key in [
                    "source",
                    "sourceTime",
                    "savedPath",
                    "savedVersion",
                    "receipt",
                ] {
                    row.as_object_mut().unwrap().remove(key);
                }
            }
        }
        json!({"self":profile,"addresses":addresses,"peers":peers,"threads":threads,"deliveries":state.deliveries,"unread":state.unread,"settings":state.data["settings"],"status":if state.limited{"limited"}else{"ready"}})
    }
    fn notice(&self, message: String) {
        if let Some(w) = &self.window {
            let _ = w.emit("notice", message);
        }
    }
}
#[tauri::command]
async fn invoke(
    app: tauri::State<'_, Arc<App>>,
    op: String,
    args: Vec<Value>,
) -> Result<Value, String> {
    let app = app.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        commands::run(&app, &op, &args).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}
fn main() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.menu(system::menu).on_menu_event(system::show_about);
    builder
        .setup(|handle| {
            let paths = handle.path();
            let listener = std::net::TcpListener::bind(("0.0.0.0", PORT)).or_else(|e| {
                if e.kind() == std::io::ErrorKind::AddrInUse {
                    std::net::TcpListener::bind(("0.0.0.0", 0))
                } else {
                    Err(e)
                }
            })?;
            let app = App::load(
                paths.app_data_dir()?,
                &paths.data_dir()?.join("星联"),
                paths.download_dir()?.join("星联"),
                listener.local_addr()?.port(),
                Some(handle.handle().clone()),
            )?;
            service::listen(app.clone(), listener);
            discovery::start(app.clone());
            handle.manage(app.clone());
            thread::spawn(move || loop {
                thread::sleep(Duration::from_millis(100));
                if app.dirty.swap(false, std::sync::atomic::Ordering::AcqRel) {
                    let alerts = std::mem::take(&mut app.state.lock().unwrap().alerts);
                    let _ = app
                        .window
                        .as_ref()
                        .unwrap()
                        .emit("state", json!([app.snapshot(), alerts]));
                }
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
                let app = window.state::<Arc<App>>().inner().clone();
                let peer = app.state.lock().unwrap().focused.first().cloned();
                if let Some(peer) = peer {
                    let paths = paths.clone();
                    thread::spawn(move || {
                        if let Err(e) = commands::files(&app, &peer, paths) {
                            app.notice(e.to_string());
                        }
                    });
                }
            }
        })
        .invoke_handler(tauri::generate_handler![invoke, commands::clipboard_chunk])
        .run(tauri::generate_context!())
        .expect("星联启动失败");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader};
    use std::process::{Command, Stdio};
    #[test]
    fn electron_roundtrip() -> Result<()> {
        let temp = tempfile::tempdir()?;
        let legacy = temp.path().join("legacy");
        let mut child = Command::new("node")
            .arg("../test/native-peer.cjs")
            .arg(&legacy)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()?;
        let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
        let port = lines.next().context("no port")??.parse::<u16>()?;
        let listener = std::net::TcpListener::bind(("127.0.0.1", 0))?;
        let app = App::load(
            temp.path().join("new"),
            &temp.path().join("empty"),
            temp.path().to_owned(),
            listener.local_addr()?.port(),
            None,
        )?;
        service::listen(app.clone(), listener);
        assert!(app.item("missing", "missing").is_err());
        assert_eq!(app.snapshot()["threads"], json!({}));
        let mismatch = json!({"ip":"127.0.0.1","port":port,"id":"a".repeat(64)});
        assert!(app.connect(&mismatch, true).is_err());
        let peer = app.connect(&json!({"ip":"127.0.0.1","port":port}), true)?;
        commands::run(
            &app,
            "sendClipboard",
            &[json!(peer), json!("轻量版"), json!([])],
        )?;
        assert!(app.snapshot()["deliveries"][0]["ack"].is_number());
        let source = temp.path().join("测试.bin");
        let bytes = vec![19u8; 1024 * 1024 + 1];
        fs::write(&source, &bytes)?;
        commands::files(&app, &peer, vec![source])?;
        writeln!(child.stdin.as_mut().unwrap(), "{}", app.tls.id)?;
        ensure!(
            lines.next().context("legacy exited")?? == "ready",
            "legacy failed"
        );
        let snapshot = app.snapshot();
        let rows = &snapshot["threads"][&peer];
        assert_eq!(rows[1]["status"], "complete");
        assert_eq!(rows[2]["text"], "旧版");
        let id = string(&rows[3]["id"])?;
        app.accept(&peer, id, None, false)?;
        let received_path = temp.path().join("测试 (1).bin");
        assert_eq!(fs::read(&received_path)?, bytes);
        assert_eq!(app.item(&peer, id)?["status"], "complete");
        let list = commands::run(&app, "receivedFiles", &[])?;
        assert_eq!(list.as_array().unwrap().len(), 1);
        assert_eq!(list[0]["name"], "测试 (1).bin");
        assert_eq!(list[0]["size"], bytes.len());
        let original = app.item(&peer, id)?;
        app.edit(|d| {
            d["threads"][&peer][3]["savedVersion"] = Value::Null;
            Ok(())
        })?;
        assert_eq!(received::list(&app), json!([]));
        assert_eq!(
            received::clear(&app, list.as_array().unwrap())?["removed"],
            0
        );
        assert_eq!(fs::read(&received_path)?, bytes);
        app.edit(|d| {
            d["threads"][&peer][3] = original.clone();
            Ok(())
        })?;
        assert_eq!(received::locate(&original)?, received_path);
        assert_eq!(commands::run(&app, "clearReceived", &[list])?["removed"], 1);
        assert!(!received_path.exists());
        assert!(temp.path().join("测试.bin").exists());
        assert!(received::locate(&original).is_err());
        let cleaned = app.snapshot();
        assert_eq!(cleaned["threads"][&peer][3]["fileRemoved"], true);
        assert_eq!(cleaned["threads"][&peer][3]["saved"], false);
        drop(child.stdin.take());
        assert!(child.wait()?.success());
        let imported = App::load(
            temp.path().join("import"),
            &legacy,
            temp.path().to_owned(),
            port,
            None,
        )?;
        assert_eq!(imported.tls.id, peer);
        assert_eq!(
            imported.snapshot()["threads"][&app.tls.id][3]["status"],
            "complete"
        );
        Ok(())
    }
}
