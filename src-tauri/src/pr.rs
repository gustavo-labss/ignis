//! Pull requests. No GitHub vêm do `gh`. No Azure DevOps vêm do histórico local, sem login:
//! cada PR concluído deixa um commit "Merged PR 123: título".

use crate::{ambientes, inside_root, main_branch, platform, repo_confirmado, repo_of, root_of, run_cmd, AppState};
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::path::Path;
use tauri::State;

/// Teto de PRs por leitura; a tela pede aos poucos.
const MAX_PRS: usize = 300;

#[derive(Debug, PartialEq, Clone, Copy)]
enum Kind {
    GitHub,
    Azure,
    Other,
}

/// Endereço do repositório no navegador, sem usuário nem senha.
fn web_url(remote: &str) -> Option<(Kind, String)> {
    let remote = remote.trim().trim_end_matches('/');
    let (scheme, rest) = match remote.split_once("://") {
        Some(("ssh" | "git", rest)) => ("https", rest.to_string()),
        Some((s @ ("http" | "https"), rest)) => (s, rest.to_string()),
        Some(_) => return None,
        // usuario@servidor:caminho
        None => ("https", remote.split_once('@')?.1.replacen(':', "/", 1)),
    };
    let (host, path) = rest.split_once('/')?;
    let host = host.rsplit('@').next()?;
    let path = path.strip_suffix(".git").unwrap_or(path);
    // SSH do Azure: v3/organização/projeto/repositório.
    if let Some(p) = path.strip_prefix("v3/").filter(|_| host.contains("azure.com") || host.contains("visualstudio.com")) {
        let mut parts = p.splitn(3, '/');
        let (org, project, repo) = (parts.next()?, parts.next()?, parts.next()?);
        return Some((Kind::Azure, format!("https://dev.azure.com/{org}/{project}/_git/{repo}")));
    }
    let kind = if format!("/{path}").contains("/_git/") {
        Kind::Azure
    } else if host == "github.com" {
        Kind::GitHub
    } else {
        Kind::Other
    };
    Some((kind, format!("{scheme}://{host}/{path}")))
}

fn encode(text: &str) -> String {
    text.bytes()
        .map(|b| if b.is_ascii_alphanumeric() || b"-_.".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") })
        .collect()
}

fn branch_url(kind: Kind, web: &str, branch: &str) -> String {
    let path = branch.split('/').map(encode).collect::<Vec<_>>().join("/");
    match kind {
        Kind::Azure => format!("{web}?version=GB{}", encode(branch)),
        Kind::GitHub => format!("{web}/tree/{path}"),
        Kind::Other => format!("{web}/-/tree/{path}"),
    }
}

fn git(repo: &Path, args: &[&str]) -> Result<String, String> {
    run_cmd(platform::background("git").arg("-C").arg(repo).args(args))
}

fn remote_of(repo: &Path) -> Option<(Kind, String)> {
    web_url(&git(repo, &["remote", "get-url", "origin"]).ok()?)
}

#[derive(Debug, PartialEq, Clone)]
struct Merged {
    hash: String,
    /// Ponta da branch do PR. Não existe quando o PR foi juntado num commit só (squash).
    tip: Option<String>,
    number: u32,
    title: String,
    author: String,
}

/// "Merged PR 123: título" vira (123, título).
fn parse_subject(subject: &str) -> Option<(u32, &str)> {
    let (number, title) = subject.strip_prefix("Merged PR ")?.split_once(':')?;
    Some((number.parse().ok()?, title.trim()))
}

/// PRs concluídos no histórico, do mais novo para o mais antigo.
fn merged(repo: &Path, limit: usize) -> Result<Vec<Merged>, String> {
    let max = format!("-n{limit}");
    let text = git(
        repo,
        &["log", "--all", "--no-color", "--grep=^Merged PR [0-9]", "--format=%H%x1f%P%x1f%an%x1f%s", &max],
    )?;
    Ok(text
        .lines()
        .filter_map(|line| {
            let mut f = line.splitn(4, '\x1f');
            let (hash, parents, author, subject) = (f.next()?, f.next()?, f.next()?, f.next()?);
            let (number, title) = parse_subject(subject)?;
            Some(Merged {
                hash: hash.into(),
                tip: parents.split(' ').nth(1).map(String::from),
                number,
                title: title.into(),
                author: author.into(),
            })
        })
        .collect())
}

/// Número do PR pela ponta da branch dele.
pub fn numbers_by_tip(repo: &Path) -> HashMap<String, u32> {
    let list = merged(repo, 5000).unwrap_or_default();
    // O mais novo vem primeiro; ao contrário, é ele que fica.
    list.into_iter().rev().filter_map(|m| Some((m.tip?, m.number))).collect()
}

/// Commits da linha principal de cada ambiente: dizem em qual deles um PR entrou.
fn env_lines(repo: &Path) -> Vec<(String, HashSet<String>)> {
    ambientes::envs(repo)
        .into_iter()
        .map(|e| {
            let text = git(repo, &["rev-list", "--first-parent", "-n5000", &e.reference]).unwrap_or_default();
            (e.name, text.lines().map(String::from).collect())
        })
        .collect()
}

fn azure_list(repo: &Path, web: &str, limit: usize) -> Result<String, String> {
    let refs = git(repo, &["for-each-ref", "--format=%(objectname) %(refname:lstrip=2)", "refs/heads", "refs/remotes/origin"])?;
    let mut names: HashMap<&str, &str> = HashMap::new();
    for (hash, name) in refs.lines().filter_map(|l| l.split_once(' ')) {
        names.entry(hash).or_insert(name.strip_prefix("origin/").unwrap_or(name));
    }
    let lines = env_lines(repo);
    let list: Vec<Value> = merged(repo, limit)?
        .into_iter()
        .map(|m| {
            json!({
                "number": m.number,
                "title": m.title,
                "headRefName": m.tip.as_deref().and_then(|t| names.get(t)).unwrap_or(&""),
                "baseRefName": lines.iter().find(|(_, l)| l.contains(&m.hash)).map_or("", |(name, _)| name.as_str()),
                "author": { "login": m.author },
                "isDraft": false,
                "state": "MERGED",
                "url": format!("{web}/pullrequest/{}", m.number),
                "headRefOid": m.tip,
            })
        })
        .collect();
    Ok(Value::from(list).to_string())
}

fn azure_detail(repo: &Path, number: u32) -> Result<String, String> {
    let found = merged(repo, 2000)?.into_iter().find(|m| m.number == number).ok_or("PR não encontrado no histórico")?;
    // O que o PR trouxe: o commit de junção comparado com o que havia antes dele.
    let before = format!("{}^1", found.hash);
    let text = git(repo, &["diff", "--numstat", "--no-renames", "--no-color", &before, &found.hash])?;
    let files: Vec<Value> = crate::parse_numstat(&text)
        .into_iter()
        .map(|(path, added, removed)| json!({ "path": path, "additions": added, "deletions": removed }))
        .collect();
    Ok(json!({ "files": files }).to_string())
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Link {
    url: String,
    /// Número do PR. Sem ele, o endereço é o da branch.
    number: Option<u32>,
}

/// PR concluído de uma branch: aquele cuja ponta é um commit próprio dela.
fn merged_pr_of(repo: &Path, branch: &str) -> Option<u32> {
    let chain = |r: &str, n: &str| -> Option<Vec<String>> {
        Some(git(repo, &["rev-list", "--first-parent", n, r, "--"]).ok()?.lines().map(String::from).collect())
    };
    let mut base: HashSet<String> = env_lines(repo).into_iter().flat_map(|(_, line)| line).collect();
    if let Some(line) = main_branch(repo).and_then(|b| chain(&b, "-n5000")) {
        base.extend(line);
    }
    // Até encontrar um dos ambientes, os commits são da própria branch.
    let own: HashSet<String> = chain(branch, "-n300")?.into_iter().take_while(|h| !base.contains(h)).collect();
    merged(repo, 2000).ok()?.into_iter().find(|m| m.tip.as_ref().is_some_and(|t| own.contains(t))).map(|m| m.number)
}

fn link_of(repo: &Path, branch: &str) -> Result<Link, String> {
    let (kind, web) = remote_of(repo).ok_or("Este repositório não tem um servidor (origin) configurado")?;
    if kind == Kind::Azure {
        if let Some(n) = merged_pr_of(repo, branch) {
            return Ok(Link { url: format!("{web}/pullrequest/{n}"), number: Some(n) });
        }
    }
    if kind == Kind::GitHub {
        let mut cmd = platform::background("gh");
        cmd.current_dir(repo).args(["pr", "list", "--state", "all", "--limit", "1", "--json", "number,url", "--head", branch]);
        // Sem `gh`, ainda dá para abrir a branch.
        let found = run_cmd(&mut cmd).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok());
        if let Some(pr) = found.as_ref().and_then(|v| v.get(0)) {
            if let (Some(url), Some(n)) = (pr["url"].as_str(), pr["number"].as_u64()) {
                return Ok(Link { url: url.into(), number: Some(n as u32) });
            }
        }
    }
    let remote_ref = format!("refs/remotes/origin/{branch}");
    if git(repo, &["show-ref", "--verify", "--quiet", &remote_ref]).is_err() {
        return Err(format!("A branch {branch} não tem PR conhecido e ainda não foi enviada ao servidor"));
    }
    Ok(Link { url: branch_url(kind, &web, branch), number: None })
}

#[tauri::command(async)]
pub fn pr_list(limit: Option<usize>, state: State<AppState>) -> Result<String, String> {
    let repo = repo_of(&state)?;
    let limit = limit.unwrap_or(30).clamp(1, MAX_PRS);
    match remote_of(&repo) {
        Some((Kind::Azure, web)) => azure_list(&repo, &web, limit),
        _ => run_cmd(platform::background("gh").current_dir(&repo).args([
            "pr",
            "list",
            "--state",
            "all",
            "--limit",
            limit.to_string().as_str(),
            "--json",
            "number,title,headRefName,baseRefName,author,isDraft,state,url",
        ])),
    }
}

/// Arquivos alterados de um PR.
#[tauri::command(async)]
pub fn pr_detail(number: u32, state: State<AppState>) -> Result<String, String> {
    let repo = repo_of(&state)?;
    if let Some((Kind::Azure, _)) = remote_of(&repo) {
        return azure_detail(&repo, number);
    }
    let num = number.to_string();
    run_cmd(platform::background("gh").current_dir(&repo).args([
        "pr",
        "view",
        num.as_str(),
        "--json",
        "number,title,author,headRefName,baseRefName,url,isDraft,state,files",
    ]))
}

/// Endereço do PR de uma branch ou, sem PR conhecido, o da branch no servidor.
#[tauri::command(async)]
pub fn pr_link(repo: String, branch: String, state: State<AppState>) -> Result<Link, String> {
    // Confere que a pasta continua dentro do que está aberto.
    inside_root(&root_of(&state)?, &repo)?;
    link_of(&repo_confirmado(&state, &repo)?, &branch)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn endereco_do_servidor_em_cada_formato() {
        let azure = Some((Kind::Azure, "https://dev.azure.com/org/Meu%20Projeto/_git/back".to_string()));
        assert_eq!(web_url("https://org@dev.azure.com/org/Meu%20Projeto/_git/back\n"), azure);
        assert_eq!(web_url("git@ssh.dev.azure.com:v3/org/Meu%20Projeto/back"), azure);
        assert_eq!(web_url("ssh://git@ssh.dev.azure.com/v3/org/Meu%20Projeto/back"), azure);
        assert_eq!(web_url("https://org.visualstudio.com/P/_git/r").unwrap(), (Kind::Azure, "https://org.visualstudio.com/P/_git/r".into()));
        assert_eq!(web_url("http://tfs.local:8080/tfs/C/P/_git/r").unwrap(), (Kind::Azure, "http://tfs.local:8080/tfs/C/P/_git/r".into()));
        let github = Some((Kind::GitHub, "https://github.com/a/b".to_string()));
        assert_eq!(web_url("git@github.com:a/b.git"), github);
        // Senha guardada no endereço nunca vai para o navegador.
        assert_eq!(web_url("https://eu:senha@github.com/a/b.git"), github);
        assert_eq!(web_url("/caminho/local"), None);
        assert_eq!(branch_url(Kind::Azure, "w", "feat/x"), "w?version=GBfeat%2Fx");
    }

    #[test]
    fn le_o_titulo_do_azure() {
        assert_eq!(parse_subject("Merged PR 20580: feat(14079): regras"), Some((20580, "feat(14079): regras")));
        assert_eq!(parse_subject("Merged PR x: y"), None);
        assert_eq!(parse_subject("feat: Merged PR 1: y"), None);
    }

    #[test]
    fn acha_o_pr_de_cada_branch_no_historico_do_azure() {
        let dir = std::env::temp_dir().join(format!("icarus-pr-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let g = |args: &[&str]| {
            let mut all = vec!["-c", "user.name=t", "-c", "user.email=t@e.invalid", "-c", "commit.gpgsign=false"];
            all.extend(args);
            git(&dir, &all).unwrap()
        };
        let commit = |file: &str, msg: &str| {
            fs::write(dir.join(file), msg).unwrap();
            g(&["add", "."]);
            g(&["commit", "-q", "-m", msg]);
        };
        g(&["init", "-q", "-b", "main"]);
        g(&["remote", "add", "origin", "https://org@dev.azure.com/org/P/_git/back"]);
        commit("a", "inicial");
        g(&["checkout", "-q", "-b", "card-1"]);
        commit("b", "feat um");
        g(&["checkout", "-q", "main"]);
        g(&["merge", "-q", "--no-ff", "-m", "Merged PR 10: feat um", "card-1"]);
        // card-2 nasce depois do PR 10 e ainda não tem PR; parada tem só o que a main já tinha.
        g(&["branch", "parada"]);
        g(&["checkout", "-q", "-b", "card-2"]);
        commit("c", "feat dois");
        // card-1 seguiu depois do PR: ele continua sendo o PR dela.
        g(&["checkout", "-q", "card-1"]);
        commit("d", "mais um");

        let url = |b: &str| link_of(&dir, b);
        assert_eq!(url("card-1").unwrap(), Link { url: "https://dev.azure.com/org/P/_git/back/pullrequest/10".into(), number: Some(10) });
        assert!(url("card-2").unwrap_err().contains("ainda não foi enviada"));
        g(&["update-ref", "refs/remotes/origin/card-2", "card-2"]);
        assert_eq!(url("card-2").unwrap(), Link { url: "https://dev.azure.com/org/P/_git/back?version=GBcard-2".into(), number: None });
        assert_eq!(merged_pr_of(&dir, "parada"), None);

        let list: Value = serde_json::from_str(&azure_list(&dir, "w", 30).unwrap()).unwrap();
        assert_eq!((list[0]["number"].as_u64(), list[0]["url"].as_str()), (Some(10), Some("w/pullrequest/10")));
        assert_eq!(list[0]["baseRefName"], "main");
        let detail: Value = serde_json::from_str(&azure_detail(&dir, 10).unwrap()).unwrap();
        assert_eq!(detail["files"][0]["path"], "b");
        let _ = fs::remove_dir_all(&dir);
    }
}
