//! Navegador dos bots: cada um tem o seu Chrome (ou Edge), com perfil próprio em `bots/<id>/navegador`.
//! Quem clica e digita é o Playwright MCP, que o Claude Code abre; o usuário entra nos sites uma vez, por aqui.

use crate::{chrome, platform};
use serde::Serialize;
use std::collections::HashMap;
use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::sync::Mutex;

/// Versão testada. Trocar aqui atualiza para todos.
const PACOTE: &str = "@playwright/mcp@0.0.88";
/// Opções que o Playwright também usa: sem elas, no Mac, o login feito aqui não valeria para ele.
const MESMO_PERFIL: &[&str] = &["--password-store=basic", "--use-mock-keychain", "--no-first-run", "--no-default-browser-check"];

/// Porta sorteada, para o IGNIS mostrar a página. Só aceita conexão desta máquina.
const PORTA: &str = "--remote-debugging-port=0";
/// Fora da tela: enquanto o bot trabalha, a janela não aparece na frente do que o usuário faz.
const ESCONDIDA: &[&str] = &[PORTA, "--window-position=-3000,-3000", "--window-size=1280,860"];
const VISIVEL: &[&str] = &[PORTA, "--window-position=80,60", "--window-size=1280,860"];

/// Janelas abertas para o usuário entrar nos sites, por bot.
static ABERTAS: Mutex<Option<HashMap<String, Child>>> = Mutex::new(None);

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
    let (_, exe) = browser()?;
    let save = |name: &str, json: serde_json::Value| {
        let path = bot.join(name);
        fs::write(&path, json.to_string()).map_err(|e| e.to_string()).map(|_| path)
    };
    // Os caminhos vão num arquivo, e não na linha de comando: o cmd do Windows estraga aspas e espaços.
    let options = save(
        "navegador.json",
        serde_json::json!({
            "browser": {
                "browserName": "chromium",
                "userDataDir": platform::plain(&profile(bot)),
                "launchOptions": { "executablePath": exe, "headless": false, "args": ESCONDIDA },
                "contextOptions": { "viewport": null },
            },
            "capabilities": ["core", "vision", "pdf"],
            "outputDir": platform::plain(&bot.join("navegador-arquivos")),
        }),
    )?;
    let mut args: Vec<String> = first.iter().map(|s| s.to_string()).collect();
    args.extend(["-y".into(), PACOTE.into(), "--config".into(), platform::shown(&options)]);
    save("mcp.json", serde_json::json!({ "mcpServers": { "navegador": { "command": program, "args": args } } }))
}

/// A janela de login deste bot ainda está aberta? Duas não usam o mesmo perfil ao mesmo tempo.
pub fn is_open(id: &str) -> bool {
    let mut guard = ABERTAS.lock().unwrap_or_else(|e| e.into_inner());
    guard.as_mut().and_then(|m| m.get_mut(id)).is_some_and(|c| matches!(c.try_wait(), Ok(None)))
}

/// Abre o navegador do bot para o usuário entrar nos sites. O login fica no perfil dele.
pub fn open(id: &str, bot: &Path) -> Result<(), String> {
    if is_open(id) {
        return Err("O navegador dele já está aberto.".into());
    }
    let (_, exe) = browser()?;
    let dir = profile(bot);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut arg = OsString::from("--user-data-dir=");
    arg.push(platform::plain(&dir));
    let child = std::process::Command::new(exe)
        .arg(arg)
        .args(MESMO_PERFIL)
        .args(VISIVEL)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Não consegui abrir o navegador: {e}"))?;
    ABERTAS.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_with(HashMap::new).insert(id.to_string(), child);
    Ok(())
}

#[derive(Serialize)]
pub struct Tela {
    titulo: String,
    url: String,
    /// JPEG em base64.
    imagem: String,
}

/// O que o navegador do bot está mostrando agora. None com ele fechado.
pub fn screen(bot: &Path) -> Option<Tela> {
    let mut page = chrome::page(&profile(bot))?;
    let imagem = page.picture()?;
    Some(Tela { titulo: std::mem::take(&mut page.title), url: std::mem::take(&mut page.url), imagem })
}

/// Traz para a frente a janela em que o bot está. Falso com ela fechada.
pub fn show(bot: &Path) -> bool {
    chrome::page(&profile(bot)).is_some_and(|mut p| p.show())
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
        let read = |p: &Path| serde_json::from_str::<serde_json::Value>(&fs::read_to_string(p).unwrap()).unwrap();
        let args = read(&mcp_config(&bot, None).unwrap())["mcpServers"]["navegador"]["args"].to_string();
        assert!(args.contains(PACOTE) && args.contains("navegador.json"));
        assert!(read(&bot.join("navegador.json"))["browser"]["userDataDir"].as_str().unwrap().ends_with("navegador"));
        let _ = fs::remove_dir_all(&bot);
    }
}
