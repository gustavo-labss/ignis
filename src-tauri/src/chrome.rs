//! Conversa com um Chrome aberto na máquina pelo protocolo de depuração dele: serve para ver a página e trazer a janela.
//! A porta é sorteada pelo Chrome a cada abertura e fica no perfil, em `DevToolsActivePort`.

use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::Path;
use std::time::Duration;
use tungstenite::{client::client_with_config, protocol::WebSocketConfig, Message, WebSocket};

const ESPERA: Duration = Duration::from_secs(4);

/// Uma página aberta. A lista do Chrome começa pela mais recente.
pub struct Page {
    pub title: String,
    pub url: String,
    id: String,
    socket: WebSocket<TcpStream>,
}

fn port(profile: &Path) -> Option<u16> {
    std::fs::read_to_string(profile.join("DevToolsActivePort")).ok()?.lines().next()?.trim().parse().ok()
}

fn connect(port: u16) -> Option<TcpStream> {
    let stream = TcpStream::connect_timeout(&SocketAddr::from(([127, 0, 0, 1], port)), Duration::from_millis(400)).ok()?;
    stream.set_read_timeout(Some(ESPERA)).ok()?;
    stream.set_write_timeout(Some(ESPERA)).ok()?;
    Some(stream)
}

fn targets(port: u16) -> Option<Value> {
    let mut stream = connect(port)?;
    write!(stream, "GET /json/list HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n").ok()?;
    let mut reader = BufReader::new(stream);
    let mut size = 0;
    loop {
        let mut line = String::new();
        if reader.read_line(&mut line).ok()? == 0 || line.trim().is_empty() {
            break;
        }
        if let Some((name, value)) = line.split_once(':') {
            if name.eq_ignore_ascii_case("content-length") {
                size = value.trim().parse().ok()?;
            }
        }
    }
    let mut body = Vec::new();
    reader.take(size).read_to_end(&mut body).ok()?;
    serde_json::from_slice(&body).ok()
}

/// A página que está na frente no Chrome desse perfil. None com ele fechado.
pub fn page(profile: &Path) -> Option<Page> {
    let port = port(profile)?;
    let list = targets(port)?;
    let target = list.as_array()?.iter().find(|t| t["type"] == "page" && !t["url"].as_str().unwrap_or_default().starts_with("devtools:"))?;
    let id = target["id"].as_str()?.to_string();
    let text = |k: &str| target[k].as_str().unwrap_or_default().to_string();
    // Uma imagem cheia passa do limite de quadro padrão.
    let config = WebSocketConfig::default().max_frame_size(Some(64 << 20)).max_message_size(Some(64 << 20));
    let (socket, _) = client_with_config(format!("ws://127.0.0.1:{port}/devtools/page/{id}"), connect(port)?, Some(config)).ok()?;
    Some(Page { title: text("title"), url: text("url"), id, socket })
}

impl Page {
    fn call(&mut self, method: &str, params: Value) -> Option<Value> {
        self.socket.send(Message::text(json!({ "id": 1, "method": method, "params": params }).to_string())).ok()?;
        loop {
            let Message::Text(text) = self.socket.read().ok()? else { continue };
            let reply: Value = serde_json::from_str(&text).ok()?;
            if reply["id"] == 1 {
                return reply.get("result").cloned();
            }
        }
    }

    /// JPEG em base64 do que aparece na página.
    pub fn picture(&mut self) -> Option<String> {
        let r = self.call("Page.captureScreenshot", json!({ "format": "jpeg", "quality": 60, "optimizeForSpeed": true }))?;
        r["data"].as_str().map(String::from)
    }

    /// Traz a janela para a tela, na frente.
    pub fn show(&mut self) -> bool {
        let window = self.call("Browser.getWindowForTarget", json!({ "targetId": self.id })).and_then(|w| w["windowId"].as_i64());
        let Some(window) = window else { return false };
        // Uma janela minimizada só aceita a posição depois de voltar ao normal.
        self.call("Browser.setWindowBounds", json!({ "windowId": window, "bounds": { "windowState": "normal" } }));
        let moved = self.call("Browser.setWindowBounds", json!({ "windowId": window, "bounds": { "left": 80, "top": 60, "width": 1280, "height": 860 } }));
        self.call("Page.bringToFront", json!({}));
        moved.is_some()
    }
}
