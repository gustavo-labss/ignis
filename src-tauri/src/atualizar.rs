//! Atualização: cada push na main publica uma release `main-<número>` (ver .github/workflows/build.yml).
//! O app compara esse número com o que foi gravado nele na compilação.
//! Baixa com o `curl` que já vem no Windows e no Mac.

use crate::platform;
use serde::Deserialize;
use std::path::PathBuf;
use std::process::Command;
use tauri::AppHandle;

const RELEASE: &str = "https://api.github.com/repos/gustavo-labss/ignis/releases/latest";
const BAIXAR: &str = "https://github.com/gustavo-labss/ignis/releases/download/";
const EXTENSAO: &str = if cfg!(windows) { "-setup.exe" } else { ".dmg" };

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    assets: Vec<Asset>,
}

#[derive(Deserialize)]
struct Asset {
    name: String,
    browser_download_url: String,
}

/// Número desta compilação. Fora do GitHub Actions da main não há, e o app não se oferece para atualizar.
fn minha() -> Option<u64> {
    option_env!("IGNIS_BUILD").and_then(|n| n.parse().ok())
}

/// Número e endereço do instalador, se a release é mais nova que `atual`.
fn escolher(json: &str, atual: u64, extensao: &str) -> Option<(u64, String)> {
    let release: Release = serde_json::from_str(json).ok()?;
    let numero: u64 = release.tag_name.strip_prefix("main-")?.parse().ok()?;
    if numero <= atual {
        return None;
    }
    let asset = release
        .assets
        .into_iter()
        .find(|a| a.name.ends_with(extensao) && a.browser_download_url.starts_with(BAIXAR))?;
    Some((numero, asset.browser_download_url))
}

fn curl(args: &[&str]) -> Result<Vec<u8>, String> {
    let saida = platform::background("curl")
        .args(["-fsSL", "-H", "User-Agent: ignis"])
        .args(args)
        .output()
        .map_err(|e| e.to_string())?;
    if !saida.status.success() {
        return Err(String::from_utf8_lossy(&saida.stderr).trim().to_string());
    }
    Ok(saida.stdout)
}

fn procurar() -> Option<(u64, String)> {
    let atual = minha()?;
    let json = curl(&["--max-time", "20", RELEASE]).ok()?;
    escolher(&String::from_utf8_lossy(&json), atual, EXTENSAO)
}

fn instalador(numero: u64) -> PathBuf {
    std::env::temp_dir().join(format!("ignis-main-{numero}{EXTENSAO}"))
}

/// Número da versão nova, se houver.
#[tauri::command(async)]
pub fn atualizacao_ver() -> Option<u64> {
    procurar().map(|(numero, _)| numero)
}

/// Baixa o instalador da versão nova e devolve o número dela.
#[tauri::command(async)]
pub fn atualizacao_baixar() -> Result<u64, String> {
    let (numero, url) = procurar().ok_or("Não encontrei a versão nova")?;
    let destino = instalador(numero);
    let caminho = destino.to_str().ok_or("Caminho inválido")?;
    curl(&["--max-time", "600", "-o", caminho, &url])?;
    Ok(numero)
}

/// Abre o instalador baixado e fecha o app, para ele poder ser substituído.
#[tauri::command(async)]
pub fn atualizacao_instalar(numero: u64, app: AppHandle) -> Result<(), String> {
    let arquivo = instalador(numero);
    if !arquivo.is_file() {
        return Err("O instalador não foi baixado".into());
    }
    let mut abrir = if cfg!(windows) {
        Command::new(&arquivo)
    } else {
        let mut c = Command::new("open");
        c.arg(&arquivo);
        c
    };
    abrir.spawn().map_err(|e| e.to_string())?;
    // `app.exit` não passa pelo fechamento da janela: o login em andamento sai aqui.
    crate::contas::cancelar_login();
    app.exit(0);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn so_oferece_versao_mais_nova_e_do_proprio_repositorio() {
        let json = |tag: &str, url: &str| format!(r#"{{"tag_name":"{tag}","assets":[{{"name":"IGNIS-setup.exe","browser_download_url":"{url}"}}]}}"#);
        let url = format!("{BAIXAR}main-8/IGNIS-setup.exe");
        assert_eq!(escolher(&json("main-8", &url), 7, "-setup.exe"), Some((8, url.clone())));
        assert_eq!(escolher(&json("main-8", &url), 8, "-setup.exe"), None);
        assert_eq!(escolher(&json("v0.4.0", &url), 7, "-setup.exe"), None);
        assert_eq!(escolher(&json("main-8", "https://exemplo.com/x-setup.exe"), 7, "-setup.exe"), None);
        assert_eq!(escolher(&json("main-8", &url), 7, ".dmg"), None);
        assert_eq!(escolher("limite de pedidos", 7, ".dmg"), None);
    }

    /// O endereço do repositório está escrito aqui de propósito: se o dono mudar e alguém esquecer
    /// de trocar BAIXAR, o botão Atualizar para de oferecer versão nova e este teste avisa antes.
    #[test]
    fn aceita_o_instalador_do_repositorio_de_hoje_e_recusa_o_de_outro_dono() {
        let json = |url: &str| format!(r#"{{"tag_name":"main-9","assets":[{{"name":"IGNIS-setup.exe","browser_download_url":"{url}"}}]}}"#);
        let nosso = "https://github.com/gustavo-labss/ignis/releases/download/main-9/IGNIS-setup.exe";
        let outro = "https://github.com/gustvex/ignis/releases/download/main-9/IGNIS-setup.exe";
        assert_eq!(escolher(&json(nosso), 8, "-setup.exe"), Some((9, nosso.to_string())));
        assert_eq!(escolher(&json(outro), 8, "-setup.exe"), None);
        assert!(RELEASE.contains("/repos/gustavo-labss/ignis/"));
    }
}
