//! O que o resto do módulo usa: rodar o git, o HEAD e a branch principal.

use crate::{platform, run_cmd};
use std::path::Path;
use std::process::Command;

/// Separador dos campos nas saídas do git.
pub const SEP: char = '\x1f';

/// Nomes comuns da branch principal, na ordem de preferência.
const PRINCIPAIS: &[&str] = &["main", "master", "producao", "production", "trunk"];

pub fn git(repo: &Path, args: &[&str]) -> Result<String, String> {
    let mut cmd: Command = platform::background("git");
    // A saída precisa ser igual em qualquer idioma e configuração, porque é lida aqui.
    cmd.env("LC_ALL", "C").env("GIT_TERMINAL_PROMPT", "0").arg("-C").arg(repo);
    cmd.args(["-c", "core.quotePath=false", "-c", "i18n.logOutputEncoding=utf-8"]);
    cmd.args(["-c", "log.showSignature=false", "-c", "color.ui=false"]);
    run_cmd(cmd.args(args))
}

/// Saída de uma linha; `None` quando o git recusa ou não responde nada.
pub fn linha(repo: &Path, args: &[&str]) -> Option<String> {
    let text = git(repo, args).ok()?;
    let text = text.trim();
    (!text.is_empty()).then(|| text.to_string())
}

/// Commit em que se está. Não existe num repositório sem nenhum commit.
pub fn head(repo: &Path) -> Option<String> {
    linha(repo, &["rev-parse", "--verify", "-q", "HEAD"])
}

pub struct Principal {
    /// Como a tela mostra: "origin/main" ou "main".
    pub name: String,
    /// Referência completa, a que se passa ao git.
    pub reference: String,
}

/// A branch principal. A do servidor vem antes da local, que costuma ficar atrasada. O
/// `origin/HEAD` só decide quando nenhum nome comum existe: ele pode apontar para qualquer branch.
pub fn principal(repo: &Path) -> Option<Principal> {
    let text = git(repo, &["for-each-ref", "--format=%(refname)", "refs/heads", "refs/remotes/origin"]).ok()?;
    let refs: Vec<&str> = text.lines().collect();
    let achar = |nome: &str| {
        let remota = format!("refs/remotes/origin/{nome}");
        if refs.contains(&remota.as_str()) {
            return Some(Principal { name: format!("origin/{nome}"), reference: remota });
        }
        let local = format!("refs/heads/{nome}");
        refs.contains(&local.as_str()).then(|| Principal { name: nome.to_string(), reference: local })
    };
    PRINCIPAIS
        .iter()
        .find_map(|n| achar(n))
        .or_else(|| {
            let alvo = linha(repo, &["symbolic-ref", "-q", "refs/remotes/origin/HEAD"])?;
            achar(alvo.strip_prefix("refs/remotes/origin/")?)
        })
        .or_else(|| achar("develop"))
}
