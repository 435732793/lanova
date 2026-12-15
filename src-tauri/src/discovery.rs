use super::*;
use socket2::{Domain, Socket, Type};
use std::net::{Ipv4Addr, SocketAddr, UdpSocket};
const GROUP: Ipv4Addr = Ipv4Addr::new(239, 255, 76, 32);
fn bind() -> Result<UdpSocket> {
    let s = Socket::new(Domain::IPV4, Type::DGRAM, None)?;
    s.set_reuse_address(true)?;
    s.bind(&SocketAddr::from(([0, 0, 0, 0], PORT)).into())?;
    s.set_broadcast(true)?;
    Ok(s.into())
}
fn packet(app: &App, query: bool) -> Vec<u8> {
    json!({"magic":"xinglian/1","profile":app.profile(),"query":query})
        .to_string()
        .into_bytes()
}
fn announce(app: &App, s: &UdpSocket, query: bool) {
    let bytes = packet(app, query);
    for i in net::adapters() {
        if let if_addrs::IfAddr::V4(v) = i.addr {
            let _ = s.join_multicast_v4(&GROUP, &v.ip);
            let _ = socket2::SockRef::from(s).set_multicast_if_v4(&v.ip);
            let _ = s.send_to(&bytes, (GROUP, PORT));
            if let Some(ip) = v.broadcast {
                let _ = s.send_to(&bytes, (ip, PORT));
            }
        }
    }
    let _ = s.send_to(&bytes, (Ipv4Addr::BROADCAST, PORT));
}
pub fn refresh(app: &App) {
    if let Some(s) = app.discovery.lock().unwrap().as_ref() {
        announce(app, s, true);
    }
}
pub fn start(app: Arc<App>) {
    let socket = bind().ok().map(Arc::new);
    if let Some(s) = socket.clone() {
        *app.discovery.lock().unwrap() = Some(s.clone());
        app.state.lock().unwrap().limited = false;
        let a = app.clone();
        thread::spawn(move || {
            let mut buf = [0; 2049];
            while let Ok((size, SocketAddr::V4(addr))) = s.recv_from(&mut buf) {
                if size > 2048
                    || !net::local(*addr.ip())
                    || net::adapters().iter().any(|i| i.ip() == *addr.ip())
                {
                    continue;
                }
                let Ok(v) = serde_json::from_slice::<Value>(&buf[..size]) else {
                    continue;
                };
                if v["magic"] == "xinglian/1"
                    && a.register(&v["profile"], *addr.ip(), false, false).is_ok()
                    && v["query"] == true
                {
                    let _ = s.send_to(&packet(&a, false), addr);
                }
            }
        });
    }
    if let Some(s) = socket {
        let a = app.clone();
        thread::spawn(move || {
            announce(&a, &s, true);
            loop {
                thread::sleep(Duration::from_millis(5500));
                announce(&a, &s, false);
            }
        });
    }
    thread::spawn(move || loop {
        let (manual, receipts) = {
            let mut state = app.state.lock().unwrap();
            let before = state.seen.len();
            state.seen.retain(|_, t| t.elapsed().as_secs() < 22);
            if before != state.seen.len() {
                app.change();
            }
            let manual: Vec<_> = state.data["peers"]
                .as_object()
                .unwrap()
                .values()
                .filter(|p| p["manual"] == true)
                .cloned()
                .collect();
            let mut receipts = Vec::new();
            for (id, items) in state.data["threads"].as_object().unwrap() {
                if state.seen.contains_key(id) {
                    for row in items.as_array().unwrap() {
                        if row["receipt"].is_string() {
                            receipts.push((id.clone(), row["id"].clone()));
                        }
                    }
                }
            }
            (manual, receipts)
        };
        for p in manual {
            let _ = app.connect(&p, false);
        }
        for (id, item) in receipts {
            if let Some(msg) = item.as_str() {
                let _ = app.receipt(&id, msg);
            }
        }
        thread::sleep(Duration::from_millis(5500));
    });
}
pub fn topology(app: &App, id: &str) -> Result<Value> {
    let peer = app.peer(id)?;
    let addr = net::address(&peer)?;
    let ip = addr.ip().to_string();
    let source = UdpSocket::bind(("0.0.0.0", 0))
        .and_then(|s| {
            s.connect(addr)?;
            s.local_addr()
        })
        .ok()
        .map(|a| a.ip());
    let adapter = net::adapters()
        .into_iter()
        .find(|a| Some(a.ip()) == source)
        .map(|a| a.name);
    let trace = thread::spawn(move || {
        #[cfg(windows)]
        let mut cmd = {
            use std::os::windows::process::CommandExt;
            let mut c = std::process::Command::new("tracert.exe");
            c.creation_flags(0x08000000)
                .args(["-d", "-h", "8", "-w", "400"]);
            c
        };
        #[cfg(not(windows))]
        let mut cmd = {
            let mut c = std::process::Command::new("/usr/sbin/traceroute");
            c.args(["-n", "-m", "8", "-q", "1", "-w", "1"]);
            c
        };
        cmd.arg(ip).output()
    });
    let start = Instant::now();
    let latency = app.connect(&peer, false).ok().map(|_| elapsed(start));
    let mut hops = vec![];
    if let Ok(Ok(output)) = trace.join() {
        let re = regex::Regex::new(r"(?:<\s*)?\d+(?:[.,]\d+)?\s*ms")?;
        for line in String::from_utf8_lossy(&output.stdout).lines() {
            let mut parts = line.split_whitespace();
            let Some(n) = parts
                .next()
                .and_then(|v| v.parse::<u8>().ok())
                .filter(|n| (1..=8).contains(n))
            else {
                continue;
            };
            let ip = parts.find_map(|v| v.parse::<Ipv4Addr>().ok());
            hops.push(json!({"number":n,"ip":ip,"latency":re.find(line).map(|m|m.as_str())}));
        }
    }
    Ok(
        json!({"available":!hops.is_empty(),"hops":hops,"source":source,"adapter":adapter,"destination":addr.ip(),"latency":latency}),
    )
}
