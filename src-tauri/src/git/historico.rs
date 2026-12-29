//! Commits do grafo, por partes, do mais novo para o mais antigo.

use super::base::{git, head, linha, SEP};
use crate::platform;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::path::Path;

pub const PAGE: u32 = 300;
const MAX_PAGE: u32 = 5000;
/// Branches num filtro; acima disso a linha de comando do Windows estoura.
const MAX_FILTER: usize = 100;

/// Etiqueta de um commit no grafo.
#[derive(Serialize, Debug, Clone)]
pub struct Label {
    /// "x", "origin/x", o nome da tag ou "HEAD".
    pub name: String,
    /// "branch", "remote" ou "tag".
    #[serde(rename = "type")]
    pub kind: &'static str,
    /// É onde se está.
    pub head: bool,
}

#[derive(Serialize, Debug)]
pub struct Commit {
    pub sha: String,
    pub parents: Vec<String>,
    pub author: String,
    pub date: String,
    pub message: String,
    pub refs: Vec<Label>,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct History {
    pub repo: String,
    pub commits: Vec<Commit>,
    /// Há commits mais antigos: peça a próxima parte com `pular`.
    pub has_more: bool,
}

/// Etiquetas por commit e as referências completas que existem.
type Labels = (HashMap<String, Vec<Label>>, HashSet<String>);

fn labels(repo: &Path, head: Option<&str>) -> Result<Labels, String> {
    let text = git(
        repo,
        &[
            "for-each-ref",
            "--format=%(refname)%1f%(objectname)%1f%(*objectname)%1f%(HEAD)%1f%(symref)",
            "refs/heads",
            "refs/remotes",
            "refs/tags",
        ],
    )?;
    let mut by_sha: HashMap<String, Vec<Label>> = HashMap::new();
    let mut known = HashSet::new();
    for line in text.lines() {
        let mut f = line.split(SEP);
        let (Some(full), Some(object), Some(peeled), Some(mark), Some(symref)) =
            (f.next(), f.next(), f.next(), f.next(), f.next())
        else {
            continue;
        };
        if !symref.is_empty() {
            continue;
        }
        let Some((kind, name)) = [("refs/heads/", "branch"), ("refs/remotes/", "remote"), ("refs/tags/", "tag")]
            .iter()
            .find_map(|(prefix, kind)| Some((*kind, full.strip_prefix(prefix)?)))
        else {
            continue;
        };
        known.insert(full.to_string());
        let sha = if peeled.is_empty() { object } else { peeled };
        by_sha.entry(sha.into()).or_default().push(Label { name: name.into(), kind, head: mark == "*" });
    }
    // Fora de branch, o HEAD ganha etiqueta própria.
    if let Some(sha) = head.filter(|_| linha(repo, &["symbolic-ref", "-q", "HEAD"]).is_none()) {
        by_sha.entry(sha.into()).or_default().insert(0, Label { name: "HEAD".into(), kind: "branch", head: true });
    }
    Ok((by_sha, known))
}

/// `filtro` são referências completas; sem ele, vêm todas as branches, remotas, tags e o HEAD.
pub fn ler(repo: &Path, pular: u32, limite: u32, filtro: Option<&[String]>) -> Result<History, String> {
    // Fora de um repositório, o erro do git diz o que há.
    git(repo, &["rev-parse", "--git-dir"])?;
    let head = head(repo);
    let (mut by_sha, known) = labels(repo, head.as_deref())?;
    let empty = || History { repo: platform::shown(repo), commits: Vec::new(), has_more: false };

    let revs: Vec<&str> = match filtro {
        Some(list) => {
            if list.len() > MAX_FILTER {
                return Err("Branches demais no filtro. Escolha menos.".into());
            }
            // Só o que o próprio git listou: nada que a tela mande vira opção do comando.
            if list.iter().any(|r| !known.contains(r)) {
                return Err("Uma branch do filtro não existe mais. Atualize e tente de novo.".into());
            }
            list.iter().map(String::as_str).collect()
        }
        None if head.is_none() && known.is_empty() => Vec::new(),
        None => ["--branches", "--remotes", "--tags"].into_iter().chain(head.is_some().then_some("HEAD")).collect(),
    };
    if revs.is_empty() {
        return Ok(empty());
    }

    let limite = limite.clamp(1, MAX_PAGE) as usize;
    let max = format!("-n{}", limite + 1);
    let skip = format!("--skip={pular}");
    let mut args = vec![
        "log",
        // Por data, sem mostrar um pai antes do filho.
        "--date-order",
        "--no-decorate",
        &max,
        &skip,
        "--format=%H%x1f%P%x1f%an%x1f%aI%x1f%s",
    ];
    args.extend(revs);
    args.push("--");
    let text = git(repo, &args)?;
    let mut commits: Vec<Commit> = text
        .lines()
        .filter_map(|line| {
            let mut f = line.splitn(5, SEP);
            let (sha, parents, author, date, message) = (f.next()?, f.next()?, f.next()?, f.next()?, f.next()?);
            Some(Commit {
                sha: sha.into(),
                parents: parents.split_whitespace().map(String::from).collect(),
                author: author.into(),
                date: date.into(),
                message: message.into(),
                refs: by_sha.remove(sha).unwrap_or_default(),
            })
        })
        .collect();
    let has_more = commits.len() > limite;
    commits.truncate(limite);
    Ok(History { commits, has_more, ..empty() })
}
