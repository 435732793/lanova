use super::*;
use std::process::Command;

#[cfg(target_os = "macos")]
fn platform_info() -> Value {
    let read = |cmd: &str, args: &[&str]| -> Option<String> {
        let output = Command::new(cmd).args(args).output().ok()?;
        output
            .status
            .success()
            .then(|| String::from_utf8_lossy(&output.stdout).trim().to_owned())
    };
    let sysctl = |key: &str| read("/usr/sbin/sysctl", &["-n", key]);
    let number = |key| sysctl(key)?.parse::<u64>().ok();
    json!({
        "os":read("/usr/bin/sw_vers", &["-productVersion"]).map(|s|format!("macOS {s}")),
        "systemBuild":read("/usr/bin/sw_vers", &["-buildVersion"]),
        "model":sysctl("hw.model"), "processor":sysctl("machdep.cpu.brand_string"),
        "hardware":if number("hw.optional.arm64")==Some(1) {Some("arm64".into())} else {sysctl("hw.machine")},
        "cores":number("hw.logicalcpu"),"memory":number("hw.memsize")
    })
}

#[cfg(windows)]
fn platform_info() -> Value {
    use std::os::windows::process::CommandExt;
    let powershell = PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_default())
        .join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
    Command::new(powershell)
        .creation_flags(0x08000000)
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            include_str!("../../src/system.ps1"),
        ])
        .output()
        .ok()
        .and_then(|out| serde_json::from_slice::<Value>(&out.stdout).ok())
        .filter(Value::is_object)
        .unwrap_or_else(|| json!({}))
}

pub fn info() -> Value {
    let mut info = platform_info();
    let exe = std::env::current_exe().ok();
    let location = exe
        .as_deref()
        .and_then(|p| {
            p.ancestors()
                .find(|p| p.extension().is_some_and(|e| e == "app"))
        })
        .or(exe.as_deref());
    #[cfg(windows)]
    let root = PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_default());
    #[cfg(not(windows))]
    let root = Path::new("/");
    info["total"] = json!(fs2::total_space(&root).ok());
    info["available"] = json!(fs2::available_space(&root).ok());
    info["product"] = json!("星联");
    info["version"] = json!(env!("CARGO_PKG_VERSION"));
    info["runtime"] = json!("Tauri");
    info["arch"] = json!(match std::env::consts::ARCH {
        "aarch64" => "arm64",
        "x86_64" => "x64",
        other => other,
    });
    info["location"] = json!(location);
    info["collected"] = json!(now());
    info
}

#[cfg(target_os = "macos")]
pub fn menu(app: &tauri::AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem};
    let menu = Menu::default(app)?;
    if let Some(sub) = menu.items()?.first().and_then(|m| m.as_submenu()) {
        let about = MenuItem::with_id(app, "xl-about", "关于星联", true, None::<&str>)?;
        sub.remove_at(0)?;
        sub.insert(&about, 0)?;
    }
    Ok(menu)
}

#[cfg(target_os = "macos")]
pub fn show_about(app: &tauri::AppHandle, event: tauri::menu::MenuEvent) {
    if event.id().as_ref() != "xl-about" {
        return;
    }
    let (tx, rx) = std::sync::mpsc::channel();
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.set_focus();
        let _ = w.eval_with_callback("Boolean(window.openAbout?.())", move |result| {
            let _ = tx.send(result);
        });
    }
    thread::spawn(move || {
        if rx.recv_timeout(Duration::from_secs(2)).as_deref() != Ok("true") {
            rfd::MessageDialog::new()
                .set_title("关于星联")
                .set_description(format!(
                    "星联 {} · 局域网聊天与文件传输\nMIT 许可证 · 更新服务未配置",
                    env!("CARGO_PKG_VERSION")
                ))
                .show();
        }
    });
}

#[test]
fn reads_system_twice() {
    let first = info();
    thread::sleep(Duration::from_millis(10));
    let second = info();
    assert!(second["collected"].as_u64() > first["collected"].as_u64());
    assert!(second["cores"].as_u64().unwrap() > 0);
    assert!(second["memory"].as_u64().unwrap() > 0);
    assert!(second["total"].as_u64().unwrap() >= second["available"].as_u64().unwrap());
    assert!(second["os"].is_string());
}
