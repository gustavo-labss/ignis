//! O git local do espelho. Sem remoto e sem envio.

use super::gravar::INDICE;
use crate::platform;
use std::path::Path;

fn git(pasta: &Path, args: &[&str]) -> Result<String, String> {
    let mut cmd = platform::background("git");
    cmd.env("LC_ALL", "C").env("GIT_TERMINAL_PROMPT", "0").arg("-C").arg(pasta);
    // Os bytes entram como estão, e os nomes valem ao pé da letra.
    cmd.args(["--literal-pathspecs", "-c", "core.autocrlf=false", "-c", "core.safecrlf=false", "-c", "core.quotePath=false"]);
    cmd.args(["-c", "core.longpaths=true", "-c", "commit.gpgsign=false"]);
    let saida = cmd.args(args).output().map_err(|e| format!("o git não abriu: {e}"))?;
    if saida.status.success() {
        Ok(String::from_utf8_lossy(&saida.stdout).into_owned())
    } else {
        Err(String::from_utf8_lossy(&saida.stderr).trim().to_string())
    }
}

/// Registra o que o IGNIS gerou, e só isso. Devolve se houve commit.
pub fn registrar(pasta: &Path, atuais: &[String], removidos: &[String]) -> Result<bool, String> {
    if !pasta.join(".git").exists() {
        git(pasta, &["init", "-q"])?;
    }
    // Primeiro sai o que foi removido, senão uma troca só de maiúsculas fica fora do git.
    for parte in removidos.chunks(40) {
        let parte: Vec<&str> = parte.iter().map(String::as_str).collect();
        git(pasta, &[&["rm", "--cached", "-q", "--ignore-unmatch", "--"], &parte[..]].concat())?;
    }
    let mut lista: Vec<&str> = atuais.iter().map(String::as_str).filter(|r| pasta.join(r).is_file()).collect();
    lista.push(INDICE);
    for parte in lista.chunks(40) {
        git(pasta, &[&["add", "-f", "--"], parte].concat())?;
    }
    if git(pasta, &["status", "--porcelain", "--untracked-files=no"])?.trim().is_empty() {
        return Ok(false);
    }
    let tem = |chave: &str| git(pasta, &["config", chave]).is_ok();
    let autor: &[&str] = if tem("user.name") && tem("user.email") { &[] } else { &["-c", "user.name=IGNIS", "-c", "user.email=ignis@localhost"] };
    git(pasta, &[autor, &["commit", "-q", "--no-verify", "-m", "Exportação do IGNIS"]].concat())?;
    Ok(true)
}
