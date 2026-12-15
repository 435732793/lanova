use super::*;
use openssl::{
    asn1::Asn1Time,
    hash::MessageDigest,
    pkey::PKey,
    rsa::Rsa,
    ssl::*,
    x509::{X509NameBuilder, X509},
};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, SocketAddrV4, TcpStream};

pub const PORT: u16 = 45832;
pub fn adapters() -> Vec<if_addrs::Interface> {
    if_addrs::get_if_addrs()
        .unwrap_or_default()
        .into_iter()
        .filter(|i| !i.is_loopback() && i.ip().is_ipv4())
        .collect()
}
pub fn local(ip: Ipv4Addr) -> bool {
    ip.is_loopback()
        || adapters().iter().any(|i| match &i.addr {
            if_addrs::IfAddr::V4(v) => {
                u32::from(v.netmask) != 0
                    && (u32::from(ip) ^ u32::from(v.ip)) & u32::from(v.netmask) == 0
            }
            _ => false,
        })
}
pub fn address(p: &Value) -> Result<SocketAddrV4> {
    let ip = p["ip"].as_str().context("设备地址未知")?.parse()?;
    let port = u16::try_from(p["port"].as_u64().unwrap_or(0))?;
    ensure!(local(ip) && port != 0, "仅支持局域网 IPv4 地址");
    Ok(SocketAddrV4::new(ip, port))
}
pub fn fingerprint(bytes: &[u8]) -> String {
    openssl::sha::sha256(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}
fn create_identity() -> Result<Value> {
    let key = PKey::from_rsa(Rsa::generate(2048)?)?;
    let mut name = X509NameBuilder::new()?;
    name.append_entry_by_text("CN", "Xinglian Device")?;
    let name = name.build();
    let mut cert = X509::builder()?;
    cert.set_version(2)?;
    let serial = openssl::bn::BigNum::from_slice(Uuid::new_v4().as_bytes())?.to_asn1_integer()?;
    cert.set_serial_number(&serial)?;
    cert.set_subject_name(&name)?;
    cert.set_issuer_name(&name)?;
    cert.set_pubkey(&key)?;
    cert.set_not_before(Asn1Time::days_from_now(0)?.as_ref())?;
    cert.set_not_after(Asn1Time::days_from_now(3650)?.as_ref())?;
    cert.sign(&key, MessageDigest::sha256())?;
    Ok(
        json!({"cert":String::from_utf8(cert.build().to_pem()?)?,"key":String::from_utf8(key.rsa()?.private_key_to_pem()?)?}),
    )
}
pub struct Tls {
    pub id: String,
    ctx: SslContext,
}
pub type Stream = SslStream<TcpStream>;
impl Tls {
    pub fn load(dir: &Path) -> Result<Self> {
        let file = dir.join("identity.json");
        if !file.try_exists()? {
            save(&file, &create_identity()?)?;
        }
        let identity: Value = serde_json::from_slice(&fs::read(file)?)?;
        let cert = X509::from_pem(string(&identity["cert"])?.as_bytes())?;
        let key = PKey::private_key_from_pem(string(&identity["key"])?.as_bytes())?;
        let mut ctx = SslContextBuilder::new(SslMethod::tls())?;
        ctx.set_certificate(&cert)?;
        ctx.set_private_key(&key)?;
        ctx.check_private_key()?;
        ctx.set_min_proto_version(Some(SslVersion::TLS1_2))?;
        // Self-signed peers prove key possession in TLS. Pin their DER hash before sending any payload.
        ctx.set_verify_callback(
            SslVerifyMode::PEER | SslVerifyMode::FAIL_IF_NO_PEER_CERT,
            |_, _| true,
        );
        ctx.set_options(SslOptions::NO_RENEGOTIATION);
        Ok(Self {
            id: fingerprint(&cert.to_der()?),
            ctx: ctx.build(),
        })
    }
    fn stream(&self, tcp: TcpStream) -> Result<Stream> {
        tcp.set_read_timeout(Some(Duration::from_secs(20)))?;
        tcp.set_write_timeout(Some(Duration::from_secs(20)))?;
        tcp.set_nodelay(true)?;
        Ok(SslStream::new(Ssl::new(&self.ctx)?, tcp)?)
    }
    pub fn accept(&self, tcp: TcpStream) -> Result<Stream> {
        let mut s = self.stream(tcp)?;
        s.accept()?;
        Ok(s)
    }
    pub fn request(
        &self,
        peer: &Value,
        path: &str,
        body: Option<&Value>,
        trace: &mut Value,
    ) -> Result<(BufReader<Stream>, u64, String)> {
        let addr = address(peer)?;
        let now = Instant::now();
        trace["destination"] = json!(addr.to_string());
        let tcp = TcpStream::connect_timeout(&addr.into(), Duration::from_millis(6500))?;
        trace["tcp"] = elapsed(now);
        trace["source"] = json!(tcp.local_addr()?.ip());
        let mut s = self.stream(tcp)?;
        s.connect()?;
        let id = remote_id(&s)?;
        ensure!(
            peer["id"].is_null() || peer["id"] == id,
            "设备证书指纹不匹配"
        );
        trace["tls"] = elapsed(now);
        trace["protocol"] = json!(s.ssl().version_str().replace("TLSv", "TLS"));
        let data = body
            .map(serde_json::to_vec)
            .transpose()?
            .unwrap_or_default();
        ensure!(data.len() <= 65536, "请求过大");
        trace["bytes"] = json!(data.len());
        let method = if body.is_some() { "POST" } else { "GET" };
        write!(s,"{method} {path} HTTP/1.1\r\nHost: {addr}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",data.len())?;
        s.write_all(&data)?;
        s.flush()?;
        trace["sent"] = elapsed(now);
        let mut reader = BufReader::new(s);
        let bytes = headers(&mut reader)?;
        let mut fields = [httparse::EMPTY_HEADER; 64];
        let mut response = httparse::Response::new(&mut fields);
        ensure!(response.parse(&bytes)?.is_complete(), "响应不完整");
        let size = length(response.headers)?;
        if response.code != Some(200) {
            let err = read_json(&mut reader, size)?;
            bail!("{}", err["error"].as_str().unwrap_or("对方拒绝请求"));
        }
        Ok((reader, size, id))
    }
    pub fn post(
        &self,
        peer: &Value,
        path: &str,
        body: &Value,
        trace: &mut Value,
    ) -> Result<(Value, String)> {
        let (mut reader, size, id) = self.request(peer, path, Some(body), trace)?;
        Ok((read_json(&mut reader, size)?, id))
    }
}
pub fn remote_id(s: &Stream) -> Result<String> {
    Ok(fingerprint(
        &s.ssl()
            .peer_certificate()
            .context("缺少对端证书")?
            .to_der()?,
    ))
}
pub fn headers(reader: &mut impl BufRead) -> Result<Vec<u8>> {
    let mut bytes = Vec::new();
    let mut capped = reader.take(8192);
    while !bytes.ends_with(b"\r\n\r\n") {
        ensure!(capped.read_until(b'\n', &mut bytes)? > 0, "请求头无效");
    }
    Ok(bytes)
}
pub fn length(fields: &[httparse::Header]) -> Result<u64> {
    ensure!(
        !fields
            .iter()
            .any(|h| h.name.eq_ignore_ascii_case("transfer-encoding")),
        "不支持分块编码"
    );
    let mut values = fields
        .iter()
        .filter(|h| h.name.eq_ignore_ascii_case("content-length"));
    let n = values
        .next()
        .map(|h| std::str::from_utf8(h.value))
        .transpose()?
        .unwrap_or("0")
        .parse()?;
    ensure!(values.next().is_none(), "重复长度");
    Ok(n)
}
pub fn read_json(reader: &mut impl Read, size: u64) -> Result<Value> {
    ensure!(size <= 65536, "请求内容过大");
    let mut bytes = vec![0; size as usize];
    reader.read_exact(&mut bytes)?;
    Ok(serde_json::from_slice(&bytes)?)
}
