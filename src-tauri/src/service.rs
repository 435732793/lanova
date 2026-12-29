use super::*;
use std::{
    io::{self, BufReader, Read},
    net::{Ipv4Addr, TcpListener},
    sync::atomic::{AtomicUsize, Ordering},
};
pub const MAX_FILE_BYTES: u64 = 5 * 1024 * 1024 * 1024;
pub fn check_size(size: u64) -> Result<()> {
    ensure!(size <= MAX_FILE_BYTES, "单个文件不能超过 5 GB");
    Ok(())
}
pub fn modified(meta: &fs::Metadata) -> Result<Value> {
    Ok(json!(
        meta.modified()?.duration_since(UNIX_EPOCH)?.as_secs_f64() * 1000.
    ))
}
pub fn name(raw: &str) -> String {
    raw.chars()
        .filter(|c| !c.is_control() && !matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'))
        .collect::<String>()
        .trim()
        .chars()
        .take(48)
        .collect()
}
pub fn filename(raw: &str) -> String {
    let mut n = String::new();
    for c in raw.chars() {
        if n.len() + c.len_utf8() > 175 {
            break;
        }
        n.push(
            if c.is_control()
                || "<>:\"/\\|?*".contains(c)
                || matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}')
            {
                '_'
            } else {
                c
            },
        );
    }
    let n = n.trim().trim_end_matches(['.', ' ']);
    if n.is_empty() {
        return "文件".into();
    }
    let stem = n.split('.').next().unwrap().to_ascii_uppercase();
    if matches!(stem.as_str(), "CON" | "NUL" | "PRN" | "AUX")
        || stem.starts_with("COM")
        || stem.starts_with("LPT")
    {
        return format!("_{n}");
    }
    n.to_owned()
}
pub fn row<'a>(data: &'a mut Value, peer: &str, id: &str) -> Result<&'a mut Value> {
    data["threads"]
        .get_mut(peer)
        .and_then(Value::as_array_mut)
        .context("会话不存在")?
        .iter_mut()
        .find(|v| v["id"] == id)
        .context("消息不存在")
}
fn append(data: &mut Value, peer: &str, item: Value) -> Result<()> {
    let items = &mut data["threads"][peer];
    if items.is_null() {
        *items = json!([]);
    }
    items.as_array_mut().context("会话无效")?.push(item);
    Ok(())
}
impl App {
    pub fn peer(&self, id: &str) -> Result<Value> {
        let p = self.state.lock().unwrap().data["peers"][id].clone();
        net::address(&p)?;
        Ok(p)
    }
    pub fn item(&self, peer: &str, id: &str) -> Result<Value> {
        Ok(row(&mut self.state.lock().unwrap().data, peer, id)?.clone())
    }
    pub fn register(
        &self,
        profile: &Value,
        ip: Ipv4Addr,
        verified: bool,
        manual: bool,
    ) -> Result<String> {
        let id = string(&profile["id"])?;
        let label = name(string(&profile["name"])?);
        ensure!(
            id.len() == 64
                && id
                    .bytes()
                    .all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase())
                && id != self.tls.id
                && !label.is_empty()
                && matches!(
                    profile["platform"].as_str(),
                    Some("darwin" | "win32" | "linux")
                ),
            "设备身份无效"
        );
        let mut state = self.state.lock().unwrap();
        let old = &state.data["peers"][id];
        let mut p = json!({"id":id,"ip":ip,"name":label,"platform":profile["platform"],"port":profile["port"],"manual":manual||old["manual"]==true,"verified":verified||old["verified"]==true});
        if profile["deviceKey"]
            .as_str()
            .is_some_and(|s| s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit()))
        {
            p["deviceKey"] = profile["deviceKey"].clone();
        }
        net::address(&p)?;
        let changed = *old != p;
        if changed {
            let mut next = state.data.clone();
            next["peers"][id] = p;
            save(&self.dir.join("state.json"), &next)?;
            state.data = next;
        }
        let last = state.seen.insert(id.into(), Instant::now());
        if changed || last.is_none_or(|t| t.elapsed().as_secs() >= 22) {
            self.change();
        }
        Ok(id.into())
    }
    pub fn connect(&self, p: &Value, manual: bool) -> Result<String> {
        let (remote, id) = self
            .tls
            .post(p, "/connect", &self.profile(), &mut Value::Null)?;
        ensure!(remote["id"] == id, "证书不匹配");
        self.register(&remote, *net::address(p)?.ip(), true, manual)
    }
    fn receive(&self, peer: &str, input: &Value) -> Result<Value> {
        let id = string(&input["id"])?;
        Uuid::parse_str(id)?;
        let mut item = json!({"id":id,"direction":"in","type":input["type"],"at":now()});
        match input["type"].as_str() {
            Some("text") => {
                let text = string(&input["text"])?;
                ensure!(
                    !text.trim().is_empty() && text.encode_utf16().count() <= 8000,
                    "消息无效"
                );
                item["text"] = json!(text);
                item["status"] = json!("sent");
            }
            Some("file") => {
                let size = input["size"].as_u64().context("文件大小无效")?;
                check_size(size)?;
                let n = filename(string(&input["name"])?);
                item["name"] = json!(n);
                item["size"] = json!(size);
                item["status"] = json!("offered");
                if input["textAttachment"] == true
                    && size <= 8388608
                    && n.to_lowercase().ends_with(".txt")
                {
                    item["textAttachment"] = json!(true);
                }
            }
            _ => bail!("无效消息"),
        }
        let (status, new) = self.edit(|data| {
            if let Ok(existing) = row(data, peer, id) {
                ensure!(
                    existing["direction"] == "in" && existing["type"] == item["type"],
                    "重复编号"
                );
                return Ok((existing["status"].clone(), false));
            }
            append(data, peer, item.clone())?;
            Ok((item["status"].clone(), true))
        })?;
        if new {
            let mut state = self.state.lock().unwrap();
            if !state.focused.iter().any(|id| id == peer) {
                *state.unread.entry(peer.into()).or_default() += 1;
            }
            state
                .alerts
                .push(json!({"peerId":peer,"itemId":id,"playSound":true}));
            self.change();
        }
        Ok(json!({"status":status}))
    }
    fn handle(&self, stream: &mut net::Stream, ip: Ipv4Addr) -> Result<()> {
        let peer = net::remote_id(stream)?;
        ensure!(peer != self.tls.id, "本机连接");
        let mut reader = BufReader::new(&mut *stream);
        let bytes = net::headers(&mut reader)?;
        let mut fields = [httparse::EMPTY_HEADER; 64];
        let mut req = httparse::Request::new(&mut fields);
        ensure!(req.parse(&bytes)?.is_complete(), "请求不完整");
        let path = req.path.context("请求路径无效")?;
        if req.method == Some("GET") {
            let id = path.strip_prefix("/file/").context("请求无效")?;
            Uuid::parse_str(id)?;
            let item = self.item(&peer, id)?;
            ensure!(
                item["direction"] == "out"
                    && item["type"] == "file"
                    && matches!(
                        item["status"].as_str(),
                        Some("sending" | "offered" | "failed")
                    ),
                "文件不可用"
            );
            let file = fs::File::open(string(&item["source"])?)?;
            let meta = file.metadata()?;
            check_size(meta.len())?;
            ensure!(
                meta.is_file()
                    && item["size"] == meta.len()
                    && (modified(&meta)?.as_f64().unwrap()
                        - item["sourceTime"].as_f64().unwrap_or(-1.))
                    .abs()
                        < 0.001,
                "原文件已变更"
            );
            write!(stream,"HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",meta.len())?;
            let _ = io::copy(&mut file.take(meta.len()), stream);
            return Ok(());
        }
        ensure!(req.method == Some("POST"), "请求无效");
        let body = net::read_json(&mut reader, net::length(req.headers)?)?;
        let result = match path {
            "/connect" | "/message" => {
                let profile = if path == "/connect" {
                    &body
                } else {
                    &body["profile"]
                };
                ensure!(profile["id"] == peer, "证书不匹配");
                self.register(profile, ip, true, false)?;
                if path == "/connect" {
                    self.profile()
                } else {
                    self.receive(&peer, &body["item"])?
                }
            }
            "/receipt" => {
                let id = string(&body["id"])?;
                let status = string(&body["status"])?;
                ensure!(matches!(status, "complete" | "declined"), "回执无效");
                self.edit(|d| {
                    let item = row(d, &peer, id)?;
                    ensure!(
                        item["type"] == "file" && item["direction"] == "out",
                        "回执无效"
                    );
                    if !matches!(item["status"].as_str(), Some("complete" | "declined")) {
                        item["status"] = json!(status);
                    }
                    Ok(())
                })?;
                self.release(&self.item(&peer, id)?);
                json!({"ok":true})
            }
            _ => bail!("请求无效"),
        };
        respond(stream, "200 OK", &result)
    }
    fn release(&self, item: &Value) {
        if item["textAttachment"] != true
            && matches!(item["status"].as_str(), Some("complete" | "declined"))
        {
            let id = item["id"].as_str().unwrap_or("");
            if Uuid::parse_str(id).is_ok() {
                let path = self.dir.join("clipboard-files").join(id);
                if item["source"] == json!(path) {
                    let _ = fs::remove_file(path);
                }
            }
        }
    }
    pub fn send(&self, peer: &str, mut item: Value, retry: bool) -> Result<()> {
        let p = self.peer(peer)?;
        if item["type"] == "file" {
            check_size(item["size"].as_u64().context("文件大小无效")?)?;
        }
        let id = string(&item["id"])?.to_owned();
        item["status"] = json!("sending");
        item.as_object_mut().unwrap().remove("error");
        self.edit(|d| {
            if retry {
                let old = row(d, peer, &id)?;
                ensure!(
                    old["status"] == "failed" && old["direction"] == "out",
                    "状态已改变"
                );
                *old = item.clone();
                Ok(())
            } else {
                append(d, peer, item.clone())
            }
        })?;
        let mut wire = json!({});
        for k in ["id", "type", "name", "text", "size", "textAttachment"] {
            if !item[k].is_null() {
                wire[k] = item[k].clone();
            }
        }
        let mut trace = json!({"peerId":peer,"type":item["type"],"at":now()});
        let start = Instant::now();
        let result = self
            .tls
            .post(
                &p,
                "/message",
                &json!({"profile":self.profile(),"item":wire}),
                &mut trace,
            )
            .and_then(|(body, _)| {
                let status = string(&body["status"])?;
                if item["type"] == "text" {
                    ensure!(status == "sent", "消息未确认");
                    Ok("sent")
                } else {
                    match status {
                        "complete" => Ok("complete"),
                        "declined" => Ok("declined"),
                        "offered" | "downloading" | "failed" => Ok("offered"),
                        _ => bail!("邀请未确认"),
                    }
                }
            });
        trace[if result.is_ok() { "ack" } else { "failed" }] = elapsed(start);
        {
            let mut s = self.state.lock().unwrap();
            s.deliveries.insert(0, trace);
            s.deliveries.truncate(32);
        }
        self.edit(|d| {
            let it = row(d, peer, &id)?;
            if it["status"] == "sending" {
                match result {
                    Ok(status) => it["status"] = json!(status),
                    Err(e) => {
                        it["status"] = json!("failed");
                        it["error"] = json!(e.to_string());
                    }
                }
            }
            Ok(())
        })?;
        self.release(&self.item(peer, &id)?);
        Ok(())
    }
    pub fn receipt(&self, peer: &str, id: &str) -> Result<()> {
        let item = self.item(peer, id)?;
        self.tls.post(
            &self.peer(peer)?,
            "/receipt",
            &json!({"id":id,"status":item["receipt"]}),
            &mut Value::Null,
        )?;
        self.edit(|d| {
            row(d, peer, id)?.as_object_mut().unwrap().remove("receipt");
            Ok(())
        })
    }
    pub fn accept(&self, peer: &str, id: &str, dir: Option<PathBuf>, decline: bool) -> Result<()> {
        let p = self.peer(peer)?;
        let item = self.edit(|d| {
            let it = row(d, peer, id)?;
            ensure!(
                it["direction"] == "in"
                    && it["type"] == "file"
                    && matches!(it["status"].as_str(), Some("offered" | "failed")),
                "文件不可接收"
            );
            it.as_object_mut().unwrap().remove("error");
            if decline {
                it["status"] = json!("declined");
                it["receipt"] = json!("declined");
            } else {
                check_size(it["size"].as_u64().context("文件大小无效")?)?;
                it["status"] = json!("downloading");
            }
            Ok(it.clone())
        })?;
        if !decline {
            let result = self.download(&p, &item, dir);
            self.state.lock().unwrap().progress.remove(id);
            self.edit(|d| {
                let it = row(d, peer, id)?;
                match result {
                    Ok((path, version)) => {
                        it["savedPath"] = json!(path);
                        it["savedVersion"] = version;
                        it["status"] = json!("complete");
                        it["receipt"] = json!("complete");
                    }
                    Err(e) => {
                        it["status"] = json!("failed");
                        it["error"] = json!(e.to_string());
                    }
                }
                Ok(())
            })?;
        }
        if self.item(peer, id)?["receipt"].is_string() {
            let _ = self.receipt(peer, id);
        }
        Ok(())
    }
    fn download(
        &self,
        peer: &Value,
        item: &Value,
        dir: Option<PathBuf>,
    ) -> Result<(PathBuf, Value)> {
        let folder = match dir {
            Some(d) => d,
            None => PathBuf::from(string(
                &self.state.lock().unwrap().data["settings"]["downloadDir"],
            )?),
        };
        fs::create_dir_all(&folder)?;
        let id = string(&item["id"])?;
        Uuid::parse_str(id)?;
        let (mut input, size, _) =
            self.tls
                .request(peer, &format!("/file/{id}"), None, &mut Value::Null)?;
        ensure!(item["size"] == size, "文件大小不一致");
        let mut tmp = tempfile::NamedTempFile::new_in(&folder)?;
        let mut received = 0;
        let mut buf = vec![0; 128 * 1024];
        let mut last = Instant::now();
        while received < size {
            let max = (size - received).min(buf.len() as u64) as usize;
            let n = input.read(&mut buf[..max])?;
            ensure!(n > 0, "传输中断");
            tmp.write_all(&buf[..n])?;
            received += n as u64;
            if last.elapsed().as_millis() > 120 {
                self.state
                    .lock()
                    .unwrap()
                    .progress
                    .insert(id.to_owned(), received as f64 / size as f64);
                self.change();
                last = Instant::now();
            }
        }
        tmp.as_file().sync_all()?;
        let name = filename(string(&item["name"])?);
        let base = Path::new(&name).file_stem().unwrap().to_string_lossy();
        for n in 0..10000 {
            let path = if n == 0 {
                folder.join(&name)
            } else {
                folder.join(format!("{base} ({n}){}", &name[base.len()..]))
            };
            match tmp.persist_noclobber(&path) {
                Ok(file) => {
                    drop(file);
                    let version = received::version(&fs::symlink_metadata(&path)?);
                    return Ok((path, version));
                }
                Err(e) if e.error.kind() == io::ErrorKind::AlreadyExists => tmp = e.file,
                Err(e) => return Err(e.into()),
            }
        }
        bail!("同名文件过多")
    }
}
fn respond(s: &mut net::Stream, status: &str, body: &Value) -> Result<()> {
    let data = serde_json::to_vec(body)?;
    write!(s,"HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",data.len())?;
    s.write_all(&data)?;
    Ok(())
}
pub fn listen(app: Arc<App>, listener: TcpListener) {
    thread::spawn(move || {
        let count = Arc::new(AtomicUsize::new(0));
        for tcp in listener.incoming().flatten() {
            let Ok(std::net::SocketAddr::V4(addr)) = tcp.peer_addr() else {
                continue;
            };
            if count.load(Ordering::Relaxed) >= 32 || !net::local(*addr.ip()) {
                continue;
            }
            let app = app.clone();
            let count = count.clone();
            count.fetch_add(1, Ordering::Relaxed);
            thread::spawn(move || {
                if let Ok(mut stream) = app.tls.accept(tcp) {
                    if app.handle(&mut stream, *addr.ip()).is_err() {
                        let _ = respond(
                            &mut stream,
                            "400 Bad Request",
                            &json!({"error":"请求无法处理，请重试。"}),
                        );
                    }
                    let _ = stream.shutdown();
                }
                count.fetch_sub(1, Ordering::Relaxed);
            });
        }
    });
}
