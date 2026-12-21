use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};
use rfd::FileDialog;
fn file_item(path: &Path, id: Uuid, label: &str) -> Result<Value> {
    let meta = fs::metadata(path)?;
    ensure!(meta.is_file(), "仅支持发送文件");
    Ok(
        json!({"id":id.to_string(),"at":now(),"direction":"out","type":"file","name":service::filename(label),"size":meta.len(),"source":path,"sourceTime":service::modified(&meta)?}),
    )
}
fn stage(app: &App, data: &[u8], name: &str) -> Result<Value> {
    let folder = app.dir.join("clipboard-files");
    fs::create_dir_all(&folder)?;
    let id = Uuid::new_v4();
    let path = folder.join(id.to_string());
    fs::File::create_new(&path)?.write_all(data)?;
    file_item(&path, id, name)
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
        "sendClipboard" => {
            let peer = text(0)?;
            app.peer(peer)?;
            let message = text(1)?;
            let mut items = vec![];
            let mut size = 0;
            if !message.trim().is_empty() {
                if message.encode_utf16().count() > 4000
                    || message.replace('\r', "\n").split('\n').count() > 40
                {
                    ensure!(message.len() <= 8388608, "长消息超过 8 MB");
                    size = message.len();
                    let mut item = stage(app, message.as_bytes(), "长消息.txt")?;
                    item["textAttachment"] = json!(true);
                    items.push(item);
                } else {
                    items.push(json!({"id":Uuid::new_v4().to_string(),"type":"text","text":message,"at":now(),"direction":"out"}));
                }
            }
            for part in arg(2).as_array().context("附件无效")? {
                let bytes = STANDARD.decode(string(&part["data"])?)?;
                size += bytes.len();
                ensure!(size <= 67108864, "剪贴板附件超过 64 MB");
                items.push(stage(app, &bytes, string(&part["name"])?)?);
            }
            for item in items {
                app.send(peer, item, false)?;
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
