//! Diferenças entre macOS, Windows e Linux ficam todas aqui.

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::Command;

pub fn home_dir() -> Option<PathBuf> {
    let var = if cfg!(windows) { "USERPROFILE" } else { "HOME" };
    std::env::var_os(var).filter(|v| !v.is_empty()).map(PathBuf::from)
}

/// Caminho para mostrar e para passar a outros programas.
/// No Windows, `canonicalize` devolve `\\?\C:\...`, que o git e o cmd não aceitam.
pub fn plain(p: &Path) -> PathBuf {
    dunce::simplified(p).to_path_buf()
}

/// Caminho como a interface usa: sempre com `/`, que o Windows também aceita.
pub fn shown(p: &Path) -> String {
    let text = p.display().to_string();
    if cfg!(windows) { text.replace('\\', "/") } else { text }
}

/// Pastas onde git, gh e claude costumam estar. Apps abertos pelo Finder têm um PATH curto.
fn extra_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Some(home) = home_dir() {
        dirs.push(home.join(".local").join("bin"));
    }
    if cfg!(windows) {
        if let Some(appdata) = std::env::var_os("APPDATA") {
            dirs.push(PathBuf::from(appdata).join("npm"));
        }
    } else {
        dirs.push("/opt/homebrew/bin".into());
        dirs.push("/usr/local/bin".into());
    }
    dirs
}

/// PATH com as pastas extras na frente, usando o separador certo de cada sistema.
pub fn search_path() -> OsString {
    let current = std::env::var_os("PATH").unwrap_or_default();
    let dirs = extra_dirs().into_iter().chain(std::env::split_paths(&current));
    std::env::join_paths(dirs).unwrap_or(current)
}

/// Nome deste computador, para a pessoa saber de onde veio uma versão.
pub fn computador() -> String {
    let saida = |programa: &str, args: &[&str]| {
        let out = background(programa).args(args).output().ok().filter(|o| o.status.success())?;
        Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
    };
    let nome = if cfg!(windows) {
        std::env::var("COMPUTERNAME").ok()
    } else if cfg!(target_os = "macos") {
        saida("scutil", &["--get", "ComputerName"])
    } else {
        std::env::var("ICARUS_COMPUTADOR").ok().or_else(|| saida("hostname", &[]))
    };
    // Vai em nome de arquivo e no cabeçalho dos bots.
    let limpo: String = nome.unwrap_or_default().chars().filter(|c| c.is_alphanumeric() || " -_".contains(*c)).take(40).collect();
    if limpo.trim().is_empty() { "este computador".into() } else { limpo.trim().to_string() }
}

/// Procura um programa no PATH.
pub fn find(name: &str) -> Option<PathBuf> {
    std::env::split_paths(&search_path()).map(|dir| dir.join(name)).find(|p| p.is_file())
}

/// Comando em segundo plano. No Windows, evita que uma janela preta pisque a cada chamada.
pub fn background(program: impl AsRef<std::ffi::OsStr>) -> Command {
    let mut cmd = Command::new(program);
    cmd.env("PATH", search_path());
    // Ler o status não deve disputar o repositório com o git que você usa no terminal.
    cmd.env("GIT_OPTIONAL_LOCKS", "0");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// Programa e primeiros argumentos para abrir o Claude Code.
pub fn claude_command() -> Vec<OsString> {
    let names: &[&str] = if cfg!(windows) { &["claude.exe", "claude.cmd"] } else { &["claude"] };
    for dir in std::env::split_paths(&search_path()) {
        for name in names {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return launch_line(&candidate);
            }
        }
    }
    vec!["claude".into()]
}

/// A instalação por npm no Windows é um script `.cmd`, que precisa do cmd.exe.
/// O `call` evita que o cmd remova as aspas quando há espaços no caminho.
fn launch_line(program: &Path) -> Vec<OsString> {
    if program.extension().is_some_and(|e| e.eq_ignore_ascii_case("cmd")) {
        ["cmd.exe", "/d", "/c", "call"]
            .into_iter()
            .map(OsString::from)
            .chain([program.as_os_str().to_owned()])
            .collect()
    } else {
        vec![program.as_os_str().to_owned()]
    }
}

/// Encerra um processo e, no Windows, também os filhos dele.
pub fn kill_tree(pid: u32) {
    let pid = pid.to_string();
    let _ = if cfg!(windows) {
        background("taskkill").args(["/PID", &pid, "/T", "/F"]).output()
    } else {
        background("kill").arg(&pid).output()
    };
}

/// PowerShell do Windows: o 7 se estiver instalado, senão o que vem no sistema.
pub fn windows_shell() -> PathBuf {
    std::env::split_paths(&search_path())
        .map(|dir| dir.join("pwsh.exe"))
        .find(|p| p.is_file())
        .unwrap_or_else(|| "powershell.exe".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn caminho_simples_nao_tem_prefixo_verbatim() {
        let shown = plain(&std::env::temp_dir().canonicalize().unwrap());
        assert!(!shown.display().to_string().starts_with(r"\\?\"));
        assert!(shown.is_dir());
    }

    #[test]
    fn script_cmd_passa_pelo_cmd_exe() {
        let line = launch_line(Path::new("claude.cmd"));
        assert_eq!(line[0], "cmd.exe");
        assert_eq!(line.last().unwrap(), "claude.cmd");
        assert_eq!(launch_line(Path::new("claude.exe")).len(), 1);
    }
}
