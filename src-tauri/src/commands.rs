use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use rfd::FileDialog;
fn file_item(path: &Path, id: Uuid, label: &str) -> Result<Value> {
    let meta = fs::metadata(path)?;
    ensure!(meta.is_file(), "仅支持发送文件");
    service::check_size(meta.len())?;
    Ok(
        json!({"id":id.to_string(),"at":now(),"direction":"out","type":"file","name":service::filename(label),"size":meta.len(),"source":path,"sourceTime":service::modified(&meta)?}),
    )
}
pub struct Upload {
    file: tempfile::NamedTempFile,
    name: String,
    size: u64,
    written: u64,
}

impl Upload {
    fn new(dir: &Path, name: &str, size: u64) -> Result<Self> {
        service::check_size(size)?;
        let folder = dir.join("clipboard-files");
        fs::create_dir_all(&folder)?;
        let file = tempfile::Builder::new()
            .prefix(".upload-")
            .tempfile_in(folder)?;
        Ok(Self {
            file,
            name: name.to_owned(),
            size,
            written: 0,
        })
    }

    fn write(&mut self, offset: u64, bytes: &[u8]) -> Result<()> {
        ensure!(
            offset == self.written && bytes.len() as u64 <= self.size - self.written,
            "附件分块位置或大小无效"
        );
        self.file.write_all(bytes)?;
        self.written += bytes.len() as u64;
        Ok(())
    }

    fn finish(self, id: Uuid) -> Result<(Value, tempfile::TempPath)> {
        ensure!(self.written == self.size, "附件读取不完整");
        let path = self.file.into_temp_path();
        let dest = path.with_file_name(id.to_string());
        path.persist_noclobber(&dest)?;
        let path = tempfile::TempPath::try_from_path(dest)?;
        Ok((file_item(&path, id, &self.name)?, path))
    }
}

#[tauri::command]
pub async fn clipboard_chunk(
    app: tauri::State<'_, Arc<App>>,
    request: tauri::ipc::Request<'_>,
) -> Result<(), String> {
    let header = |key: &str| {
        request
            .headers()
            .get(key)
            .and_then(|v| v.to_str().ok())
            .ok_or("附件参数无效")
    };
    let id = Uuid::parse_str(header("x-upload")?).map_err(|_| "附件编号无效")?;
    let offset = header("x-offset")?
        .parse::<u64>()
        .map_err(|_| "附件位置无效")?;
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("附件数据无效".into());
    };
    if data.len() > 2 * 1024 * 1024 {
        return Err("附件分块过大".into());
    }
    let mut uploads = app.uploads.lock().unwrap();
    uploads
        .get_mut(&id)
        .ok_or("附件已失效")?
        .write(offset, data)
        .map_err(|e| e.to_string())
}

pub fn files(app: &App, id: &str, paths: Vec<PathBuf>) -> Result<()> {
    for path in paths {
        app.send(
            id,
            file_item(
                &path,
                Uuid::new_v4(),
                &path.file_name().context("文件名无效")?.to_string_lossy(),
            )?,
            false,
        )?;
    }
    Ok(())
}
pub fn run(app: &App, op: &str, args: &[Value]) -> Result<Value> {
    let arg = |i: usize| args.get(i).unwrap_or(&Value::Null);
    let text = |i| string(arg(i));
    match op {
        "get" => return Ok(app.snapshot()),
        "systemInfo" => return Ok(system::info()),
        "view" => {
            let mut s = app.state.lock().unwrap();
            let ids: Vec<String> = arg(1)
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .map(String::from)
                .collect();
            for id in &ids {
                s.unread.remove(id);
            }
            s.focused = ids;
            app.change();
        }
        "refresh" => discovery::refresh(app),
        "add" => {
            let mut parts = text(0)?.trim().split(':');
            let ip = parts.next().unwrap();
            let port = parts
                .next()
                .map(str::parse::<u16>)
                .transpose()?
                .unwrap_or(PORT);
            ensure!(parts.next().is_none(), "地址无效");
            return Ok(json!(app.connect(&json!({"ip":ip,"port":port}), true)?));
        }
        "topology" => return discovery::topology(app, text(0)?),
        "rename" => {
            let label = service::name(text(0)?);
            ensure!(!label.is_empty(), "请输入名称");
            app.edit(|d| {
                d["settings"]["name"] = json!(label);
                Ok(())
            })?;
            discovery::refresh(app);
        }
        "notificationSound" => app.edit(|d| {
            d["settings"]["notificationSound"] = json!(arg(0) == true);
            Ok(())
        })?,
        "directory" => {
            if let Some(dir) = FileDialog::new().pick_folder() {
                app.edit(|d| {
                    d["settings"]["downloadDir"] = json!(dir);
                    Ok(())
                })?;
            }
        }
        "openDirectory" => {
            let folder = app.state.lock().unwrap().data["settings"]["downloadDir"].clone();
            received::open_directory(Path::new(string(&folder)?))?;
        }
        "receivedFiles" => return Ok(received::list(app)),
        "clearReceived" => return received::clear(app, arg(0).as_array().context("文件列表无效")?),
        "uninstall" => received::uninstall()?,
        "chooseFiles" => {
            if let Some(paths) = FileDialog::new().pick_files() {
                files(app, text(0)?, paths)?;
            }
        }
        "beginClipboard" => {
            let upload = Upload::new(&app.dir, text(0)?, arg(1).as_u64().context("文件大小无效")?)?;
            let id = Uuid::new_v4();
            app.uploads.lock().unwrap().insert(id, upload);
            return Ok(json!(id.to_string()));
        }
        "abortClipboard" => {
            let mut uploads = app.uploads.lock().unwrap();
            for value in arg(0).as_array().context("附件无效")? {
                uploads.remove(&Uuid::parse_str(string(value)?)?);
            }
        }
        "sendClipboard" => {
            let peer = text(0)?;
            app.peer(peer)?;
            let message = text(1)?;
            let mut items = vec![];

            if !message.trim().is_empty() {
                if message.encode_utf16().count() > 4000
                    || message.replace('\r', "\n").split('\n').count() > 40
                {
                    ensure!(message.len() <= 8388608, "长消息超过 8 MB");
                    let mut upload = Upload::new(&app.dir, "长消息.txt", message.len() as u64)?;
                    upload.write(0, message.as_bytes())?;
                    let (mut item, path) = upload.finish(Uuid::new_v4())?;
                    item["textAttachment"] = json!(true);
                    items.push((item, Some(path)));
                } else {
                    items.push((json!({"id":Uuid::new_v4().to_string(),"type":"text","text":message,"at":now(),"direction":"out"}), None));
                }
            }
            for part in arg(2).as_array().context("附件无效")? {
                let id = Uuid::parse_str(string(part)?)?;
                let upload = app
                    .uploads
                    .lock()
                    .unwrap()
                    .remove(&id)
                    .context("附件已失效")?;
                let (item, path) = upload.finish(id)?;
                items.push((item, Some(path)));
            }
            for (item, path) in items {
                let id = string(&item["id"])?.to_owned();
                let result = app.send(peer, item, false);
                // Keep queued sources for retries, drop any that never reached the history.
                if let Some(path) = path {
                    if app.item(peer, &id).is_ok() && path.exists() {
                        path.keep()?;
                    }
                }
                result?;
            }
        }
        "accept" | "decline" => {
            let dir = if arg(2) == true {
                let Some(dir) = FileDialog::new().pick_folder() else {
                    return Ok(Value::Null);
                };
                Some(dir)
            } else {
                None
            };
            app.accept(text(0)?, text(1)?, dir, op == "decline")?;
        }
        "retry" => {
            let peer = text(0)?;
            let item = app.item(peer, text(1)?)?;
            if item["direction"] == "out" {
                app.send(peer, item, true)?
            } else {
                app.accept(peer, text(1)?, None, false)?
            }
        }
        "copy" | "copyMessage" => {
            let content = if op == "copy" {
                text(0)?.to_owned()
            } else {
                let item = app.item(text(0)?, text(1)?)?;
                if item["type"] == "text" {
                    string(&item["text"])?.to_owned()
                } else {
                    ensure!(item["textAttachment"] == true, "不是文本附件");
                    let path = string(
                        &item[if item["direction"] == "out" {
                            "source"
                        } else {
                            "savedPath"
                        }],
                    )?;
                    let len = fs::metadata(path)?.len();
                    ensure!(len <= 8388608 && item["size"] == len, "文件已更改");
                    fs::read_to_string(path)?
                }
            };
            arboard::Clipboard::new()?.set_text(content)?;
        }
        "previewChunk" => {
            let item = app.item(text(0)?, text(1)?)?;
            return preview_chunk(&item, arg(2).as_u64().context("预览位置无效")?);
        }
        "reveal" => {
            let item = app.item(text(0)?, text(1)?)?;
            received::reveal(received::locate(&item)?)?;
        }
        _ => bail!("不支持该操作"),
    }
    Ok(Value::Null)
}

fn preview_chunk(item: &Value, offset: u64) -> Result<Value> {
    use std::io::{Read, Seek, SeekFrom};
    let ext = string(&item["name"])?
        .rsplit_once('.')
        .context("无文件扩展名")?
        .1
        .to_ascii_lowercase();
    let formats = "png jpg jpeg gif webp bmp avif mp4 m4v webm mov mp3 wav ogg m4a aac flac";
    ensure!(
        item["type"] == "file" && formats.split_whitespace().any(|x| x == ext),
        "不支持预览此文件"
    );
    let size = item["size"].as_u64().context("文件大小无效")?;
    ensure!(
        offset < size && size <= 64 * 1024 * 1024,
        "预览文件大小或位置无效"
    );
    let outgoing = item["direction"] == "out";
    let path = if outgoing {
        Path::new(string(&item["source"])?)
    } else {
        received::locate(item)?
    };
    let mut file = fs::File::open(path)?;
    let meta = file.metadata()?;
    ensure!(meta.is_file() && meta.len() == size, "文件已更改");
    if outgoing {
        let modified = service::modified(&meta)?.as_f64().context("文件时间无效")?;
        ensure!(
            (modified - item["sourceTime"].as_f64().unwrap_or(-1.)).abs() < 0.001,
            "原文件已变更"
        );
    }
    file.seek(SeekFrom::Start(offset))?;
    let mut bytes = vec![0; (size - offset).min(1024 * 1024) as usize];
    file.read_exact(&mut bytes)?;
    Ok(Value::String(STANDARD.encode(bytes)))
}

#[test]
fn local_media_preview() -> Result<()> {
    let mut file = tempfile::NamedTempFile::new()?;
    file.write_all(b"test")?;
    let mut item = file_item(file.path(), Uuid::new_v4(), "song.MP3")?;
    assert_eq!(preview_chunk(&item, 1)?, "ZXN0");
    assert!(preview_chunk(&item, 4).is_err());
    item["sourceTime"] = json!(0);
    assert!(preview_chunk(&item, 0).is_err());
    item["direction"] = json!("in");
    item["savedPath"] = json!(file.path());
    item["savedVersion"] = received::version(&file.as_file().metadata()?);
    assert!(preview_chunk(&item, 0).is_err());
    item["status"] = json!("complete");
    assert_eq!(preview_chunk(&item, 0)?, "dGVzdA==");
    item["name"] = json!("doc.html");
    assert!(preview_chunk(&item, 0).is_err());
    Ok(())
}

#[test]
fn clipboard_limits_and_cleanup() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let max = 5_u64 * 1024 * 1024 * 1024;
    assert!(Upload::new(dir.path(), "a", max + 1).is_err());
    let boundary = tempfile::NamedTempFile::new_in(dir.path())?;
    boundary.as_file().set_len(max)?;
    assert_eq!(
        file_item(boundary.path(), Uuid::new_v4(), "at limit")?["size"],
        max
    );
    boundary.as_file().set_len(max + 1)?;
    assert!(file_item(boundary.path(), Uuid::new_v4(), "too large").is_err());

    let mut partial = Upload::new(dir.path(), "a", max)?;
    assert!(partial.write(1, b"x").is_err());
    partial.write(0, b"x")?;
    assert!(partial.finish(Uuid::new_v4()).is_err());
    assert_eq!(fs::read_dir(dir.path().join("clipboard-files"))?.count(), 0);

    let mut upload = Upload::new(dir.path(), "test.dmg", 68 * 1024 * 1024 + 1)?;
    let chunk = vec![5; 2 * 1024 * 1024];
    for index in 0..34 {
        upload.write(index * chunk.len() as u64, &chunk)?;
    }
    assert!(upload.write(upload.written, b"xx").is_err());
    upload.write(upload.written, b"x")?;
    let (item, path) = upload.finish(Uuid::new_v4())?;
    assert_eq!(item["size"], 68 * 1024 * 1024 + 1);
    assert_eq!(item["name"], "test.dmg");
    drop(path);
    assert_eq!(fs::read_dir(dir.path().join("clipboard-files"))?.count(), 0);
    Ok(())
}
