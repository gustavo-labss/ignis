//! Bot do projeto: conversa pelo Claude Code em modo não interativo (`claude -p`).
//! Usa o login e o plano do Claude Code, sem chave de API, e só tem ferramentas de leitura.

use crate::{platform, root_of, safe_token, AppState};
use serde::Serialize;
use std::io::Write;
use std::process::Stdio;
use tauri::{AppHandle, Manager, State};

#[derive(Serialize, Debug, PartialEq)]
pub struct BotReply {
    text: String,
    session: Option<String>,
}

fn parse_reply(stdout: &str, stderr: &str) -> Result<BotReply, String> {
    let Ok(json) = serde_json::from_str::<serde_json::Value>(stdout.trim()) else {
        let detail = [stderr.trim(), stdout.trim()].into_iter().find(|s| !s.is_empty());
        return Err(detail.unwrap_or("O Claude Code não respondeu").to_string());
    };
    let text = json["result"].as_str().unwrap_or_default().to_string();
    if json["is_error"].as_bool().unwrap_or(false) || text.is_empty() {
        return Err(if text.is_empty() { "O Claude Code não devolveu uma resposta".into() } else { text });
    }
    Ok(BotReply { text, session: json["session_id"].as_str().map(String::from) })
}

fn ask(app: &AppHandle, prompt: String, model: &str, session: Option<&str>) -> Result<BotReply, String> {
    let state = app.state::<AppState>();
    let root = root_of(&state)?;
    let line = platform::claude_command();
    let mut cmd = platform::background(&line[0]);
    cmd.args(&line[1..])
        .args(["-p", "--output-format", "json", "--model", model])
        .args(["--permission-mode", "dontAsk"])
        .args(["--tools", "Read,Glob,Grep"])
        .args(["--disallowedTools", "mcp__*"]);
    if let Some(id) = session {
        cmd.args(["--resume", id]);
    }
    cmd.current_dir(&root).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());

    let mut child = {
        let mut running = state.bot.lock().map_err(|e| e.to_string())?;
        if running.is_some() {
            return Err("O bot ainda está respondendo".into());
        }
        let child = cmd
            .spawn()
            .map_err(|e| format!("Não consegui abrir o Claude Code. Ele está instalado? ({e})"))?;
        *running = Some(child.id());
        child
    };
    // A pergunta vai pela entrada padrão: sem limite de tamanho e sem problema com aspas.
    if let Some(mut stdin) = child.stdin.take() {
        std::thread::spawn(move || {
            let _ = stdin.write_all(prompt.as_bytes());
        });
    }
    let out = child.wait_with_output();
    if let Ok(mut running) = state.bot.lock() {
        *running = None;
    }
    let out = out.map_err(|e| e.to_string())?;
    parse_reply(&String::from_utf8_lossy(&out.stdout), &String::from_utf8_lossy(&out.stderr))
}

#[tauri::command]
pub async fn bot_ask(
    prompt: String,
    model: String,
    session: Option<String>,
    app: AppHandle,
) -> Result<BotReply, String> {
    if !safe_token(&model, 64) {
        return Err("Modelo inválido".into());
    }
    if session.as_deref().is_some_and(|s| !safe_token(s, 64)) {
        return Err("Conversa inválida".into());
    }
    tauri::async_runtime::spawn_blocking(move || ask(&app, prompt, &model, session.as_deref()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn bot_cancel(state: State<AppState>) -> Result<(), String> {
    if let Some(pid) = *state.bot.lock().map_err(|e| e.to_string())? {
        platform::kill_tree(pid);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_resposta_e_erros() {
        let ok = parse_reply(r#"{"result":"oi","session_id":"abc","is_error":false}"#, "").unwrap();
        assert_eq!(ok, BotReply { text: "oi".into(), session: Some("abc".into()) });
        assert_eq!(parse_reply(r#"{"result":"sem login","is_error":true}"#, ""), Err("sem login".into()));
        assert_eq!(parse_reply("", "falhou\n"), Err("falhou".into()));
        assert!(parse_reply("", "").is_err());
    }
}
