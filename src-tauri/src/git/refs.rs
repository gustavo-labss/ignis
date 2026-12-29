//! Branches, tags e stashes, com as contas feitas pelo git: o histórico da tela vem por partes e
//! não serve para dizer quanto falta enviar nem o que já entrou na principal.

use super::base::{git, linha, principal, Principal, SEP};
use crate::{par_map, platform};
use serde::Serialize;
use std::collections::HashSet;
use std::path::Path;

const MAX_TAGS: &str = "--count=1000";
/// Alcance da linha principal usado para separar "juntada" de "sem commits".
const MAX_LINE: &str = "-n60000";

#[derive(Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Branch {
    /// Referência completa ("refs/remotes/origin/x"): é o que identifica a branch.
    #[serde(rename = "ref")]
    pub reference: String,
    /// Como mostrar: "x" ou "origin/x".
    pub name: String,
    /// Sem o nome do servidor: "x".
    pub short: String,
    /// Servidor de uma branch remota; vazio nas locais.
    pub remote: Option<String>,
    pub sha: String,
    pub current: bool,
    pub upstream: Option<String>,
    pub gone: bool,
    /// Em relação à branch que acompanha.
    pub ahead: u32,
    pub behind: u32,
    /// Em relação à principal.
    pub ahead_main: Option<u32>,
    pub behind_main: Option<u32>,
    /// "principal", "aberta", "juntada" ou "semCommits".
    pub state: Option<&'static str>,
    pub date: String,
    pub author: String,
    pub subject: String,
    /// Pasta da worktree em que ela está aberta.
    pub worktree: Option<String>,
}

#[derive(Serialize, Debug)]
pub struct Tag {
    pub name: String,
    pub sha: String,
    pub date: String,
}

#[derive(Serialize, Debug)]
pub struct Stash {
    /// Identifica o stash; a posição muda quando outro é criado.
    pub sha: String,
    pub index: usize,
    pub message: String,
    pub date: String,
}

#[derive(Serialize, Debug)]
pub struct Refs {
    pub repo: String,
    pub main: Option<String>,
    pub branches: Vec<Branch>,
    pub tags: Vec<Tag>,
    pub stashes: Vec<Stash>,
}

/// "ahead 2, behind 1", "gone" ou vazio.
fn parse_track(text: &str) -> (u32, u32, bool) {
    let n = |word: &str| {
        text.split(", ").find_map(|p| p.strip_prefix(word)?.trim().parse().ok()).unwrap_or(0)
    };
    (n("ahead"), n("behind"), text == "gone")
}

fn pair(text: &str) -> Option<(u32, u32)> {
    let (a, b) = text.split_once(' ')?;
    Some((a.parse().ok()?, b.parse().ok()?))
}

/// Uma linha do `for-each-ref` das branches; `None` para atalhos como `origin/HEAD`.
fn parse_branch(line: &str, remotes: &[String]) -> Option<Branch> {
    let mut f = line.splitn(11, SEP);
    let reference = f.next()?;
    let sha = f.next()?.to_string();
    let current = f.next()? == "*";
    let upstream = f.next()?;
    let (ahead, behind, gone) = parse_track(f.next()?);
    let date = f.next()?.to_string();
    let author = f.next()?.to_string();
    let worktree = f.next()?;
    let symref = f.next()?;
    let main = pair(f.next()?);
    let subject = f.next()?.to_string();
    if !symref.is_empty() {
        return None;
    }
    let (name, remote, short) = if let Some(n) = reference.strip_prefix("refs/heads/") {
        (n, None, n)
    } else {
        let n = reference.strip_prefix("refs/remotes/")?;
        // O nome de um servidor pode ter "/": vale o maior que couber.
        let server = remotes
            .iter()
            .filter(|r| n.strip_prefix(r.as_str()).is_some_and(|rest| rest.starts_with('/')))
            .max_by_key(|r| r.len())
            .cloned()
            .unwrap_or_else(|| n.split('/').next().unwrap_or_default().to_string());
        let short = n.get(server.len() + 1..).unwrap_or(n);
        (n, Some(server), short)
    };
    Some(Branch {
        name: name.into(),
        short: short.into(),
        remote,
        reference: reference.into(),
        sha,
        current,
        upstream: (!upstream.is_empty()).then(|| upstream.into()),
        gone,
        ahead,
        behind,
        ahead_main: main.map(|m| m.0),
        behind_main: main.map(|m| m.1),
        state: None,
        date,
        author,
        subject,
        worktree: (!worktree.is_empty()).then(|| platform::shown(Path::new(worktree))),
    })
}

fn branch_format(ahead_behind: &str) -> String {
    let campos = [
        "%(refname)",
        "%(objectname)",
        "%(HEAD)",
        "%(upstream:short)",
        "%(upstream:track,nobracket)",
        "%(committerdate:iso-strict)",
        "%(authorname)",
        "%(worktreepath)",
        "%(symref)",
        ahead_behind,
        "%(contents:subject)",
    ];
    format!("--format={}", campos.join("%1f"))
}

fn branches(repo: &Path, base: Option<&Principal>) -> Result<Vec<Branch>, String> {
    let remotes: Vec<String> = git(repo, &["remote"])?.lines().map(String::from).collect();
    let read = |atom: &str| {
        let format = branch_format(atom);
        git(repo, &["for-each-ref", "--sort=-committerdate", &format, "refs/heads", "refs/remotes"])
    };
    // `ahead-behind` existe desde o Git 2.41; antes disso, pergunta-se branch a branch.
    let fast = base.and_then(|p| read(&format!("%(ahead-behind:{})", p.reference)).ok());
    let slow = base.filter(|_| fast.is_none());
    let text = match fast {
        Some(text) => text,
        None => read("")?,
    };
    let mut list: Vec<Branch> = text.lines().filter_map(|l| parse_branch(l, &remotes)).collect();
    if let Some(p) = slow {
        let counts = par_map(&list, |b| {
            let range = format!("{}...{}", b.reference, p.reference);
            let n = linha(repo, &["rev-list", "--left-right", "--count", &range])?;
            pair(&n.replace('\t', " "))
        });
        for (b, n) in list.iter_mut().zip(counts) {
            b.ahead_main = n.map(|n| n.0);
            b.behind_main = n.map(|n| n.1);
        }
    }
    Ok(list)
}

fn set_states(repo: &Path, base: &Principal, list: &mut [Branch]) {
    let line = git(repo, &["rev-list", "--first-parent", MAX_LINE, &base.reference]).unwrap_or_default();
    let line: HashSet<&str> = line.lines().collect();
    // A local e a do servidor com o nome da principal são a principal.
    let short = base.name.strip_prefix("origin/").unwrap_or(&base.name);
    for b in list {
        b.state = if b.reference == base.reference || b.short == short {
            Some("principal")
        } else {
            b.ahead_main.map(|ahead| match ahead {
                0 if line.contains(b.sha.as_str()) => "semCommits",
                0 => "juntada",
                _ => "aberta",
            })
        };
    }
}

fn tags(repo: &Path) -> Result<Vec<Tag>, String> {
    let text = git(
        repo,
        &[
            "for-each-ref",
            "--sort=-creatordate",
            MAX_TAGS,
            "--format=%(refname:strip=2)%1f%(objectname)%1f%(*objectname)%1f%(creatordate:iso-strict)",
            "refs/tags",
        ],
    )?;
    Ok(text
        .lines()
        .filter_map(|line| {
            let mut f = line.split(SEP);
            let (name, object, peeled, date) = (f.next()?, f.next()?, f.next()?, f.next()?);
            // Tag anotada aponta para um objeto próprio; interessa o commit.
            let sha = if peeled.is_empty() { object } else { peeled };
            Some(Tag { name: name.into(), sha: sha.into(), date: date.into() })
        })
        .collect())
}

fn stashes(repo: &Path) -> Result<Vec<Stash>, String> {
    let text = git(repo, &["stash", "list", "--format=%H%x1f%cI%x1f%gs"])?;
    Ok(text
        .lines()
        .enumerate()
        .filter_map(|(index, line)| {
            let mut f = line.splitn(3, SEP);
            let (sha, date, message) = (f.next()?, f.next()?, f.next()?);
            Some(Stash { sha: sha.into(), index, message: message.into(), date: date.into() })
        })
        .collect())
}

pub fn ler(repo: &Path) -> Result<Refs, String> {
    let base = principal(repo);
    let mut list = branches(repo, base.as_ref())?;
    if let Some(p) = &base {
        set_states(repo, p, &mut list);
    }
    Ok(Refs {
        repo: platform::shown(repo),
        main: base.map(|p| p.name),
        branches: list,
        tags: tags(repo)?,
        stashes: stashes(repo)?,
    })
}
