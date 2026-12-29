use super::*;

pub fn version(meta: &fs::Metadata) -> Value {
    let millis = |time: std::io::Result<SystemTime>| {
        time.ok()?
            .duration_since(UNIX_EPOCH)
            .ok()
            .map(|d| d.as_millis() as u64)
    };
    json!({"modified":millis(meta.modified()),"created":millis(meta.created())})
}

fn saved_path(item: &Value) -> Option<&Path> {
    if item["direction"] != "in" || item["type"] != "file" || item["status"] != "complete" {
        return None;
    }
    item["savedPath"]
        .as_str()
        .map(Path::new)
        .filter(|p| p.is_absolute())
}

fn inspect(item: &Value, path: &Path) -> Result<(fs::Metadata, Value)> {
    let meta = fs::symlink_metadata(path)
        .with_context(|| format!("无法找到接收文件：{}", path.display()))?;
    let current = version(&meta);
    let matches = if item["savedVersion"].is_null() {
        // Older records have the size and the time the offer arrived.
        let offered = item["at"].as_u64().unwrap_or(0);
        current["modified"]
            .as_u64()
            .is_some_and(|t| t.saturating_add(2000) >= offered)
    } else {
        item["savedVersion"] == current
    };
    ensure!(
        meta.is_file() && item["size"] == meta.len() && matches,
        "接收文件已更改或被替换：{}",
        path.display()
    );
    Ok((meta, current))
}

pub fn locate(item: &Value) -> Result<&Path> {
    let path = saved_path(item).context("此传输没有可显示的本地文件")?;
    inspect(item, path)?;
    Ok(path)
}

// Older items can still be revealed. A fresh stat cannot establish ownership for deletion.
fn cleanup_path(item: &Value) -> Option<&Path> {
    item["savedVersion"]["modified"].as_u64()?;
    saved_path(item)
}

pub fn list(app: &App) -> Value {
    let threads = app.state.lock().unwrap().data["threads"].clone();
    let mut entries = HashMap::<PathBuf, Value>::new();
    for (peer, rows) in threads.as_object().into_iter().flatten() {
        for item in rows.as_array().into_iter().flatten() {
            let Some(path) = cleanup_path(item) else {
                continue;
            };
            let Ok((meta, current)) = inspect(item, path) else {
                continue;
            };
            let key = fs::canonicalize(path).unwrap_or_else(|_| path.to_owned());
            let at = current["modified"]
                .as_u64()
                .unwrap_or_else(|| item["at"].as_u64().unwrap_or(0));
            let entry = entries.entry(key).or_insert(Value::Null);
            if entry.is_null() || item["at"].as_u64() > entry["offered"].as_u64() {
                *entry = json!({"peerId":peer,"id":item["id"],"name":path.file_name().map(|n| n.to_string_lossy()),
                    "path":path,"at":at,"size":meta.len(),"version":current,"offered":item["at"]});
            }
        }
    }
    json!(entries.into_values().collect::<Vec<_>>())
}

pub fn clear(app: &App, selected: &[Value]) -> Result<Value> {
    // Hold the state lock while checking and removing files so cleanups cannot overlap.
    let mut state = app.state.lock().unwrap();
    let mut removed = 0;
    let mut bytes = 0;
    for entry in selected {
        let (Ok(peer), Ok(id)) = (string(&entry["peerId"]), string(&entry["id"])) else {
            continue;
        };
        let Ok(item) = service::row(&mut state.data, peer, id) else {
            continue;
        };
        let Some(path) = cleanup_path(item) else {
            continue;
        };
        let Ok((meta, current)) = inspect(item, path) else {
            continue;
        };
        if current != entry["version"] || fs::remove_file(path).is_err() {
            continue;
        }
        removed += 1;
        bytes += meta.len();
        let row = item.as_object_mut().unwrap();
        row.remove("savedPath");
        row.remove("savedVersion");
        item["fileRemoved"] = json!(true);
    }
    if removed > 0 {
        app.change();
        save(&app.dir.join("state.json"), &state.data).context("文件已清理，但无法保存传输记录")?;
    }
    Ok(json!({"removed":removed,"bytes":bytes,"skipped":selected.len()-removed}))
}

pub fn open_directory(path: &Path) -> Result<()> {
    fs::create_dir_all(path).context("无法创建接收目录")?;
    #[cfg(windows)]
    return windows_shell::open(path);
    #[cfg(not(windows))]
    mac_open(path, false)
}

pub fn reveal(path: &Path) -> Result<()> {
    #[cfg(windows)]
    return windows_shell::reveal(path);
    #[cfg(not(windows))]
    mac_open(path, true)
}

pub fn uninstall() -> Result<()> {
    #[cfg(windows)]
    return windows_shell::open(Path::new("ms-settings:appsfeatures"));
    #[cfg(not(windows))]
    {
        let exe = std::env::current_exe()?;
        let bundle = exe
            .ancestors()
            .find(|p| p.extension().is_some_and(|ext| ext == "app"))
            .context("请在已安装的星联应用中使用手动卸载")?;
        reveal(bundle)
    }
}

#[cfg(not(windows))]
fn mac_open(path: &Path, select: bool) -> Result<()> {
    let mut command = std::process::Command::new("/usr/bin/open");
    if select {
        command.arg("-R");
    }
    let output = command.arg(path).output().context("无法启动 Finder")?;
    ensure!(
        output.status.success(),
        "Finder 无法显示此位置：{}",
        path.display()
    );
    Ok(())
}

#[cfg(windows)]
mod windows_shell {
    use super::*;
    use std::os::windows::ffi::OsStrExt;
    use windows::{
        core::PCWSTR,
        Win32::{
            System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED},
            UI::{
                Shell::{ILCreateFromPathW, ILFree, SHOpenFolderAndSelectItems, ShellExecuteW},
                WindowsAndMessaging::SW_SHOWNORMAL,
            },
        },
    };

    fn wide(path: &Path) -> Vec<u16> {
        path.as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    pub fn open(path: &Path) -> Result<()> {
        let path_wide = wide(path);
        let result = unsafe {
            ShellExecuteW(
                None,
                PCWSTR::null(),
                PCWSTR(path_wide.as_ptr()),
                PCWSTR::null(),
                PCWSTR::null(),
                SW_SHOWNORMAL,
            )
        };
        ensure!(
            result.0 as isize > 32,
            "Windows 无法打开此位置：{}",
            path.display()
        );
        Ok(())
    }

    pub fn reveal(path: &Path) -> Result<()> {
        let path_wide = wide(path);
        // An absolute item ID lets Explorer select Unicode filenames without command-line parsing.
        unsafe {
            CoInitializeEx(None, COINIT_APARTMENTTHREADED)
                .ok()
                .context("无法启动文件资源管理器")?;
            let item = ILCreateFromPathW(PCWSTR(path_wide.as_ptr()));
            let result = if item.is_null() {
                Err(anyhow::anyhow!("无法定位接收文件：{}", path.display()))
            } else {
                let result = SHOpenFolderAndSelectItems(item, None, 0)
                    .context("文件资源管理器无法选中此文件");
                ILFree(Some(item));
                result
            };
            CoUninitialize();
            result
        }
    }
}
