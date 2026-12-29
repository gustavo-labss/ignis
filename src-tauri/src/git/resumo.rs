//! Onde se está: branch, o que falta enviar e receber, e os arquivos alterados.

use super::base::{git, head, linha, principal};
use crate::platform;
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

/// Arquivos que a tela recebe; `total` diz quantos são ao todo.
const MAX_FILES: usize = 2000;
/// Arquivo novo maior que isto fica sem contagem de linhas.
const MAX_NEW_FILE: u64 = 1024 * 1024;
/// Quanto se lê, somando todos os arquivos novos, para contar linhas.
const MAX_NEW_BYTES: u64 = 8 * 1024 * 1024;
/// Árvore vazia do git: a base da comparação quando ainda não há commit.
const EMPTY_TREE: &str = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

#[derive(Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Change {
    /// Caminho a partir da raiz do repositório, com "/".
    pub path: String,
    /// Nome anterior, quando foi renomeado ou copiado.
    pub old_path: Option<String>,
    /// "M", "A", "D", "R", "C" ou "U" (conflito).
    pub st: char,
    /// Tem mudança preparada para o commit.
    pub staged: bool,
    /// Tem mudança ainda não preparada.
    pub unstaged: bool,
    pub untracked: bool,
    pub conflict: bool,
    /// Linhas somadas e removidas; vazio em arquivo binário ou grande demais.
    pub add: Option<u32>,
    pub del: Option<u32>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Resumo {
    /// Repositório lido, para conferir antes de qualquer ação.
    pub repo: String,
    /// Vazio quando se está num commit, fora de branch.
    pub branch: Option<String>,
    /// Vazio quando ainda não há commit.
    pub head: Option<String>,
    pub upstream: Option<String>,
    /// A branch acompanhava uma do servidor que não existe mais.
    pub gone: bool,
    pub ahead: u32,
    pub behind: u32,
    /// Commits que ainda não estão no servidor, com ou sem branch acompanhada.
    pub to_push: u32,
    pub remotes: Vec<String>,
    /// Branch principal ("origin/main").
    pub main: Option<String>,
    /// "merge", "rebase", "cherry-pick" ou "revert" começado e não terminado.
    pub operation: Option<&'static str>,
    pub total: usize,
    pub files: Vec<Change>,
}

#[derive(Default)]
struct Status {
    branch: Option<String>,
    upstream: Option<String>,
    ab: Option<(u32, u32)>,
    files: Vec<Change>,
}

/// Lê `git status --porcelain=v2 --branch -z`.
fn parse_status(text: &str) -> Status {
    let mut out = Status::default();
    let mut items = text.split('\0');
    while let Some(item) = items.next() {
        if let Some(head) = item.strip_prefix("# branch.head ") {
            out.branch = (head != "(detached)").then(|| head.to_string());
        } else if let Some(upstream) = item.strip_prefix("# branch.upstream ") {
            out.upstream = Some(upstream.to_string());
        } else if let Some(ab) = item.strip_prefix("# branch.ab ") {
            let mut n = ab.split(' ').filter_map(|v| v.get(1..)?.parse().ok());
            out.ab = n.next().zip(n.next());
        } else if let Some(path) = item.strip_prefix("? ") {
            out.files.push(Change { path: path.into(), st: 'A', unstaged: true, untracked: true, ..Default::default() });
        } else {
            // Quantos campos vêm antes do caminho em cada tipo de linha.
            let campos = match item.get(..2) {
                Some("1 ") => 9,
                Some("2 ") => 10,
                Some("u ") => 11,
                _ => continue,
            };
            let parts: Vec<&str> = item.splitn(campos, ' ').collect();
            let (Some(xy), Some(path)) = (parts.get(1), parts.get(campos - 1)) else { continue };
            let mut xy = xy.chars();
            let (x, y) = (xy.next().unwrap_or('.'), xy.next().unwrap_or('.'));
            let conflict = campos == 11;
            // O nome antigo vem no item seguinte.
            let old_path = (campos == 10).then(|| items.next().unwrap_or_default().to_string());
            let st = match () {
                _ if conflict => 'U',
                _ if old_path.is_some() => if x == 'C' || y == 'C' { 'C' } else { 'R' },
                _ if x == 'D' || y == 'D' => 'D',
                _ if x == 'A' || y == 'A' => 'A',
                _ => 'M',
            };
            out.files.push(Change {
                path: path.to_string(),
                old_path,
                st,
                staged: !conflict && x != '.',
                unstaged: conflict || y != '.',
                conflict,
                ..Default::default()
            });
        }
    }
    out
}

/// Lê `git diff --numstat -z`: caminho para (somadas, removidas). Binário vem com "-".
fn parse_numstat(text: &str) -> HashMap<String, (Option<u32>, Option<u32>)> {
    let mut out = HashMap::new();
    let mut items = text.split('\0');
    while let Some(item) = items.next() {
        let mut parts = item.splitn(3, '\t');
        let (Some(add), Some(del), Some(path)) = (parts.next(), parts.next(), parts.next()) else { continue };
        let path = if path.is_empty() {
            // Renomeado: o nome antigo e o novo vêm nos dois itens seguintes.
            items.next();
            items.next().unwrap_or_default()
        } else {
            path
        };
        out.insert(path.to_string(), (add.parse().ok(), del.parse().ok()));
    }
    out
}

/// Linhas de um arquivo novo, que o `git diff` não conta. `left` é o quanto ainda se pode ler.
fn count_lines(file: &Path, left: &mut u64) -> Option<u32> {
    let meta = fs::symlink_metadata(file).ok()?;
    if !meta.is_file() || meta.len() > MAX_NEW_FILE.min(*left) {
        return None;
    }
    *left -= meta.len();
    let bytes = fs::read(file).ok()?;
    if bytes.contains(&0) {
        return None;
    }
    let breaks = bytes.iter().filter(|b| **b == b'\n').count();
    Some((breaks + usize::from(bytes.last().is_some_and(|b| *b != b'\n'))) as u32)
}

fn operation(repo: &Path) -> Option<&'static str> {
    let dir = PathBuf::from(linha(repo, &["rev-parse", "--absolute-git-dir"])?);
    [
        ("rebase-merge", "rebase"),
        ("rebase-apply", "rebase"),
        ("MERGE_HEAD", "merge"),
        ("CHERRY_PICK_HEAD", "cherry-pick"),
        ("REVERT_HEAD", "revert"),
    ]
    .iter()
    .find_map(|(file, name)| dir.join(file).exists().then_some(*name))
}

pub fn ler(repo: &Path) -> Result<Resumo, String> {
    let text = git(repo, &["status", "--porcelain=v2", "--branch", "--untracked-files=all", "-z"])?;
    let status = parse_status(&text);
    let head = head(repo);
    let total = status.files.len();
    let mut files = status.files;
    files.truncate(MAX_FILES);

    let base = if head.is_some() { "HEAD" } else { EMPTY_TREE };
    let stats = git(repo, &["diff", "--numstat", "-z", "-M", "--no-ext-diff", "--no-textconv", base, "--"])
        .map(|t| parse_numstat(&t))
        .unwrap_or_default();
    let top = linha(repo, &["rev-parse", "--show-toplevel"]).map(PathBuf::from).unwrap_or_else(|| repo.to_path_buf());
    let mut left = MAX_NEW_BYTES;
    for f in &mut files {
        if f.untracked {
            f.add = count_lines(&top.join(&f.path), &mut left);
            f.del = f.add.map(|_| 0);
        } else if let Some((add, del)) = stats.get(&f.path) {
            (f.add, f.del) = (*add, *del);
        }
    }

    let (ahead, behind) = status.ab.unwrap_or_default();
    let to_push = match status.ab {
        Some((ahead, _)) => ahead,
        // Sem branch acompanhada: conta o que nenhum servidor tem.
        None => head
            .as_ref()
            .and_then(|_| linha(repo, &["rev-list", "--count", "HEAD", "--not", "--remotes"]))
            .and_then(|n| n.parse().ok())
            .unwrap_or(0),
    };
    let remotes = git(repo, &["remote"])?.lines().map(String::from).collect();

    Ok(Resumo {
        repo: platform::shown(repo),
        branch: status.branch,
        head,
        gone: status.upstream.is_some() && status.ab.is_none(),
        upstream: status.upstream,
        ahead,
        behind,
        to_push,
        remotes,
        main: principal(repo).map(|p| p.name),
        operation: operation(repo),
        total,
        files,
    })
}
