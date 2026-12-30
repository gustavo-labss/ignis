//! Navegador dos bots: cada um tem o seu Chrome (ou Edge), com perfil próprio em `bots/<id>/navegador`.
//! Quem abre é o IGNIS, sem janela, na primeira vez que o bot usa; o Playwright MCP, que o Claude Code abre, só se
//! liga nele para clicar e digitar. Assim ele continua aberto entre uma execução e outra. O usuário acompanha pelo
//! painel e entra nos sites uma vez, por uma janela de verdade.

use crate::{chrome, platform};
use serde::Serialize;
use std::collections::HashMap;
use std::ffi::OsString;
use std::fs;
use std::io;
use std::net::{Shutdown, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// Versão testada. Trocar aqui atualiza para todos.
const PACOTE: &str = "@playwright/mcp@0.0.88";
/// Opções que o Playwright também usa: sem elas, no Mac, o login feito aqui não valeria para ele.
const MESMO_PERFIL: &[&str] = &["--password-store=basic", "--use-mock-keychain", "--no-first-run", "--no-default-browser-check"];

/// Porta sorteada, para o IGNIS mostrar a página. Só aceita conexão desta máquina.
const PORTA: &str = "--remote-debugging-port=0";
/// Sem janela nenhuma: enquanto o bot trabalha, nada aparece na tela nem na barra de tarefas.
const ESCONDIDA: &[&str] = &[PORTA, "--headless=new", "--window-size=1280,860"];
const VISIVEL: &[&str] = &[PORTA, "--window-position=80,60", "--window-size=1280,860"];

/// Janelas abertas para o usuário entrar nos sites, por bot.
static ABERTAS: Mutex<Option<HashMap<String, Child>>> = Mutex::new(None);
/// A porta em que o Playwright se liga, por pasta de bot (ver `bridge`).
static PONTES: Mutex<Option<HashMap<PathBuf, u16>>> = Mutex::new(None);
/// Um de cada vez abre ou fecha um navegador escondido.
static VEZ: Mutex<()> = Mutex::new(());

fn candidates() -> Vec<(&'static str, PathBuf)> {
    if cfg!(windows) {
        let bases: Vec<PathBuf> = ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"].iter().filter_map(std::env::var_os).map(PathBuf::from).collect();
        let at = |name: &'static str, parts: [&str; 4]| bases.iter().map(|b| (name, parts.iter().fold(b.clone(), |p, x| p.join(x)))).collect::<Vec<_>>();
        [at("Chrome", ["Google", "Chrome", "Application", "chrome.exe"]), at("Edge", ["Microsoft", "Edge", "Application", "msedge.exe"])].concat()
    } else if cfg!(target_os = "macos") {
        vec![
            ("Chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome".into()),
            ("Edge", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge".into()),
        ]
    } else {
        ["google-chrome", "chromium"].iter().filter_map(|n| platform::find(n)).map(|p| ("Chrome", p)).collect()
    }
}

fn browser() -> Result<(&'static str, PathBuf), String> {
    candidates().into_iter().find(|(_, p)| p.is_file()).ok_or_else(|| "Instale o Chrome ou o Edge para o bot usar o navegador.".to_string())
}

/// Programa e primeiros argumentos do npx, que baixa e abre o Playwright MCP.
/// O Node vem do PATH, do shell do usuário ou do nvm/fnm/Volta, nunca da pasta do projeto.
fn npx(projeto: Option<&Path>) -> Result<(String, Vec<&'static str>), String> {
    let found = platform::node_tool("npx", projeto)?;
    Ok(if cfg!(windows) { ("cmd".into(), vec!["/d", "/c", "npx"]) } else { (found.display().to_string(), vec![]) })
}

fn profile(bot: &Path) -> PathBuf {
    bot.join("navegador")
}

/// O navegador que os bots usam, ou o que falta instalar.
#[tauri::command(async)]
pub fn navegador_estado() -> Result<String, String> {
    npx(None)?;
    browser().map(|(name, _)| name.to_string())
}

/// Grava a configuração do navegador do bot e devolve o arquivo para o `--mcp-config` do Claude Code.
pub fn mcp_config(bot: &Path, projeto: Option<&Path>) -> Result<PathBuf, String> {
    let (program, first) = npx(projeto)?;
    browser()?;
    let port = bridge(bot)?;
    let write = |name: &str, text: String| {
        let path = bot.join(name);
        fs::write(&path, text).map_err(|e| e.to_string()).map(|_| path)
    };
    let save = |name: &str, json: serde_json::Value| write(name, json.to_string());
    let mouse = write("navegador-mouse.js", include_str!("navegador_mouse.js").to_string())?;
    // Os caminhos vão num arquivo, e não na linha de comando: o cmd do Windows estraga aspas e espaços.
    let options = save(
        "navegador.json",
        serde_json::json!({
            "browser": {
                "browserName": "chromium",
                "cdpEndpoint": format!("http://127.0.0.1:{port}"),
                "initScript": [platform::plain(&mouse)],
            },
            "capabilities": ["core", "vision", "pdf"],
            "outputDir": platform::plain(&bot.join("navegador-arquivos")),
        }),
    )?;
    let mut args: Vec<String> = first.iter().map(|s| s.to_string()).collect();
    args.extend(["-y".into(), PACOTE.into(), "--config".into(), platform::shown(&options)]);
    save("mcp.json", serde_json::json!({ "mcpServers": { "navegador": { "command": program, "args": args } } }))
}

/// Abre o Chrome ou o Edge no perfil do bot.
fn launch(bot: &Path, args: &[&str]) -> Result<Child, String> {
    let (_, exe) = browser()?;
    let dir = profile(bot);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut arg = OsString::from("--user-data-dir=");
    arg.push(platform::plain(&dir));
    std::process::Command::new(exe)
        .arg(arg)
        .args(MESMO_PERFIL)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Não consegui abrir o navegador: {e}"))
}

/// O navegador escondido do bot: a porta dele, abrindo se estiver fechado.
fn ensure(bot: &Path) -> Result<u16, String> {
    let _vez = VEZ.lock().unwrap_or_else(|e| e.into_inner());
    // Bot excluído não ganha a pasta de volta.
    if !bot.join("bot.md").is_file() {
        return Err("Bot não encontrado".into());
    }
    let dir = profile(bot);
    if let Some((port, _)) = chrome::running(&dir) {
        return Ok(port);
    }
    // A porta da vez passada ainda está anotada: esperar por ela enganaria.
    let _ = fs::remove_file(dir.join("DevToolsActivePort"));
    let mut child = launch(bot, ESCONDIDA)?;
    // Colhido à parte, para não ficar processo morto pendurado no Mac.
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(20) {
        if let Some((port, _)) = chrome::running(&dir) {
            return Ok(port);
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    Err("O navegador não abriu.".into())
}

/// Leva o que o Playwright manda para o navegador do bot, e a resposta de volta.
fn connect(client: TcpStream, bot: &Path) -> Option<()> {
    let server = TcpStream::connect(("127.0.0.1", ensure(bot).ok()?)).ok()?;
    let (mut from_client, mut to_server) = (client.try_clone().ok()?, server.try_clone().ok()?);
    std::thread::spawn(move || {
        let _ = io::copy(&mut from_client, &mut to_server);
        let _ = to_server.shutdown(Shutdown::Write);
    });
    let (mut from_server, mut to_client) = (server, client);
    let _ = io::copy(&mut from_server, &mut to_client);
    let _ = to_client.shutdown(Shutdown::Both);
    Some(())
}

/// Porta local fixa do bot, que o IGNIS atende: o navegador só abre quando o Playwright se liga, ou seja,
/// quando o bot usa o navegador de verdade.
fn bridge(bot: &Path) -> Result<u16, String> {
    let mut guard = PONTES.lock().unwrap_or_else(|e| e.into_inner());
    let bridges = guard.get_or_insert_with(HashMap::new);
    if let Some(port) = bridges.get(bot) {
        return Ok(*port);
    }
    let fail = |e: io::Error| format!("Não consegui preparar o navegador: {e}");
    let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(fail)?;
    let port = listener.local_addr().map_err(fail)?.port();
    let dir = bot.to_path_buf();
    std::thread::spawn(move || {
        for client in listener.incoming().flatten() {
            let dir = dir.clone();
            std::thread::spawn(move || connect(client, &dir));
        }
    });
    bridges.insert(bot.to_path_buf(), port);
    Ok(port)
}

/// Fecha o navegador escondido do bot. A janela que o usuário abriu fica.
pub fn close(bot: &Path) {
    let _vez = VEZ.lock().unwrap_or_else(|e| e.into_inner());
    let dir = profile(bot);
    if !matches!(chrome::running(&dir), Some((_, false))) {
        chrome::close(&dir);
    }
}

/// Fecha os escondidos de todos os bots: ao sair do IGNIS e ao trocar de conta. Sem janela, ninguém os fecharia.
pub fn close_all(bots: &Path) {
    let Ok(items) = fs::read_dir(bots) else { return };
    for bot in items.flatten() {
        close(&bot.path());
    }
}

/// A janela de login deste bot ainda está aberta? Duas não usam o mesmo perfil ao mesmo tempo.
pub fn is_open(id: &str, bot: &Path) -> bool {
    let mut guard = ABERTAS.lock().unwrap_or_else(|e| e.into_inner());
    let ours = guard.as_mut().and_then(|m| m.get_mut(id)).is_some_and(|c| matches!(c.try_wait(), Ok(None)));
    // No Windows o processo aberto pode passar a vez a outro: a janela também se conhece pela porta.
    ours || matches!(chrome::running(&profile(bot)), Some((_, false)))
}

/// Abre o navegador do bot para o usuário entrar nos sites. O login fica no perfil dele.
pub fn open(id: &str, bot: &Path) -> Result<(), String> {
    if is_open(id, bot) {
        return Err("O navegador dele já está aberto.".into());
    }
    close(bot);
    let child = launch(bot, VISIVEL)?;
    ABERTAS.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_with(HashMap::new).insert(id.to_string(), child);
    Ok(())
}

#[derive(Serialize)]
pub struct Tela {
    titulo: String,
    url: String,
    /// JPEG em base64.
    imagem: String,
    largura: f64,
    altura: f64,
    mouse: Option<chrome::Mouse>,
}

/// O que o navegador do bot está mostrando agora. None com ele fechado.
pub fn screen(bot: &Path) -> Option<Tela> {
    let mut page = chrome::page(&profile(bot))?;
    let imagem = page.picture()?;
    let (largura, altura, mouse) = page.pointer()?;
    Some(Tela { titulo: std::mem::take(&mut page.title), url: std::mem::take(&mut page.url), imagem, largura, altura, mouse })
}

/// Traz para a frente a janela de login já aberta. Falso sem ela: o navegador escondido não tem o que mostrar.
pub fn show(bot: &Path) -> bool {
    let dir = profile(bot);
    matches!(chrome::running(&dir), Some((_, false))) && chrome::page(&dir).is_some_and(|mut p| p.show())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn configuracao_aponta_para_o_perfil_do_bot() {
        if navegador_estado().is_err() {
            return;
        }
        let bot = std::env::temp_dir().join(format!("ignis navegador {}", std::process::id()));
        fs::create_dir_all(&bot).unwrap();
        fs::write(bot.join("navegador-mouse.js"), "velho").unwrap();
        let read = |p: &Path| serde_json::from_str::<serde_json::Value>(&fs::read_to_string(p).unwrap()).unwrap();
        let args = read(&mcp_config(&bot, None).unwrap())["mcpServers"]["navegador"]["args"].to_string();
        assert!(args.contains(PACOTE) && args.contains("navegador.json"));
        let browser = read(&bot.join("navegador.json"))["browser"].clone();
        let endpoint = browser["cdpEndpoint"].as_str().unwrap().to_string();
        assert!(endpoint.starts_with("http://127.0.0.1:"));
        assert!(fs::read_to_string(bot.join("navegador-mouse.js")).unwrap().contains("__ignisMouse"));
        // A mesma porta na execução seguinte, e nenhum navegador aberto só por configurar.
        mcp_config(&bot, None).unwrap();
        assert_eq!(read(&bot.join("navegador.json"))["browser"]["cdpEndpoint"], endpoint.as_str());
        assert!(!bot.join("navegador").join("DevToolsActivePort").exists());
        let _ = fs::remove_dir_all(&bot);
    }

    /// Abre o Chrome ou o Edge de verdade, sem janela: rodar à mão com `cargo test --lib navegador -- --ignored`.
    #[test]
    #[ignore]
    fn abre_pela_ponte_continua_aberto_e_fecha() {
        let bot = std::env::temp_dir().join(format!("ignis ponte {}", std::process::id()));
        fs::create_dir_all(&bot).unwrap();
        fs::write(bot.join("bot.md"), "").unwrap();
        let port = bridge(&bot).unwrap();
        let ask = || {
            let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
            io::Write::write_all(&mut stream, format!("GET /json/version HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n").as_bytes()).unwrap();
            let mut reply = Vec::new();
            stream.set_read_timeout(Some(Duration::from_secs(30))).unwrap();
            let mut piece = [0u8; 4096];
            while !String::from_utf8_lossy(&reply).contains("webSocketDebuggerUrl") {
                let n = io::Read::read(&mut stream, &mut piece).unwrap();
                assert!(n > 0, "fechou sem responder");
                reply.extend_from_slice(&piece[..n]);
            }
            String::from_utf8_lossy(&reply).into_owned()
        };
        // O endereço que o Playwright recebe volta pela ponte, e não direto ao navegador.
        assert!(ask().contains(&format!("ws://127.0.0.1:{port}/devtools/browser/")));
        assert!(matches!(chrome::running(&profile(&bot)), Some((_, true))));
        assert!(!is_open("ponte", &bot) && !show(&bot));
        let tela = screen(&bot).expect("sem imagem");
        assert!(tela.largura > 0.0 && !tela.imagem.is_empty() && tela.mouse.is_none());
        close(&bot);
        assert!(chrome::running(&profile(&bot)).is_none());
        std::thread::sleep(Duration::from_secs(1));
        let _ = fs::remove_dir_all(&bot);
    }
}
