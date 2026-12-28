//! Ambientes do projeto (dev, stage, homologação, release e main/produção) e as branches filhas de cada um.
//! O histórico é lido num comando só e as contas são feitas aqui: com centenas de branches,
//! perguntar uma a uma ao git deixaria a tela esperando.

use crate::{platform, pr, repo_of, run_cmd, AppState};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::path::Path;
use tauri::State;

/// Quantas filhas a tela recebe, das mais novas para as mais antigas.
const MAX_CHILDREN: usize = 300;
/// Commits lidos. O que passar disso é antigo demais para o desenho.
const MAX_COMMITS: &str = "-n60000";

/// Nomes aceitos de cada ambiente, na ordem de preferência.
const NAMES: &[(&str, &str, &[&str])] = &[
    ("dev", "Dev", &["dev", "develop", "development"]),
    ("stage", "Stage", &["stage", "staging"]),
    ("homolog", "Homologação", &["homologacao", "homolog", "hml"]),
    ("release", "Release", &["release"]),
    ("main", "Main", &["main", "master", "producao", "production"]),
];

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Env {
    pub id: String,
    label: String,
    /// Nome da branch, sem "origin/".
    pub name: String,
    /// O que o git entende: a do servidor quando existe, porque a local costuma estar atrasada.
    #[serde(skip)]
    pub reference: String,
}

struct Ref {
    /// Sem "refs/heads/" nem "refs/remotes/origin/".
    name: String,
    local: bool,
    hash: String,
    date: String,
    author: String,
    subject: String,
}

fn refs(repo: &Path) -> Result<Vec<Ref>, String> {
    let text = run_cmd(platform::background("git").arg("-C").arg(repo).args([
        "for-each-ref",
        "--sort=-committerdate",
        "--format=%(refname)%1f%(objectname)%1f%(committerdate:iso-strict)%1f%(authorname)%1f%(subject)",
        "refs/heads",
        "refs/remotes/origin",
    ]))?;
    Ok(text
        .lines()
        .filter_map(|line| {
            let mut f = line.splitn(5, '\x1f').map(String::from);
            let full = f.next()?;
            let (name, local) = match full.strip_prefix("refs/heads/") {
                Some(n) => (n, true),
                None => (full.strip_prefix("refs/remotes/origin/")?, false),
            };
            (name != "HEAD").then_some(())?;
            Some(Ref { name: name.into(), local, hash: f.next()?, date: f.next()?, author: f.next()?, subject: f.next()? })
        })
        .collect())
}

fn envs_from(refs: &[Ref]) -> Vec<Env> {
    let env = |id: &str, label: &str, name: &str| {
        let remote = refs.iter().any(|r| !r.local && r.name == name);
        Env {
            id: id.into(),
            label: label.into(),
            name: name.into(),
            reference: if remote { format!("refs/remotes/origin/{name}") } else { format!("refs/heads/{name}") },
        }
    };
    NAMES
        .iter()
        .filter_map(|(id, label, names)| {
            let exact = names.iter().find(|n| refs.iter().any(|r| r.name == **n)).map(|n| n.to_string());
            // Projetos com "release/1.2": vale a mais nova.
            let name = exact.or_else(|| {
                let prefix = format!("{id}/");
                (*id == "release").then(|| refs.iter().find(|r| r.name.starts_with(&prefix)))?.map(|r| r.name.clone())
            })?;
            Some(env(id, label, &name))
        })
        .collect()
}

pub fn envs(repo: &Path) -> Vec<Env> {
    refs(repo).map(|r| envs_from(&r)).unwrap_or_default()
}

/// Ambiente escrito no fim do nome: "feat/x-card-1-promocao-main" é da main.
fn env_by_suffix<'a>(name: &str, envs: &'a [Env]) -> Option<&'a Env> {
    let last = name.rsplit(['-', '_', '/', '.']).next().filter(|l| l.len() < name.len())?.to_lowercase();
    envs.iter().find(|e| e.name == last || NAMES.iter().any(|(id, _, names)| *id == e.id && names.contains(&last.as_str())))
}

/// Com que comparar uma branch: o ambiente dela ou, sem ele no nome, a principal. Devolve nome e referência.
pub fn base_of(branch: &str, envs: &[Env]) -> Option<(String, String)> {
    let env = env_by_suffix(branch, envs).or_else(|| envs.iter().find(|e| e.id == "main")).or(envs.last())?;
    Some((env.name.clone(), env.reference.clone()))
}

/// Histórico em memória: cada commit é um número, com os números dos pais.
struct History {
    index: HashMap<String, usize>,
    parents: Vec<Vec<usize>>,
}

impl History {
    fn read(repo: &Path) -> Result<Self, String> {
        let text = run_cmd(
            platform::background("git").arg("-C").arg(repo).args(["rev-list", "--parents", MAX_COMMITS, "--branches", "--remotes=origin"]),
        )?;
        let mut h = History { index: HashMap::new(), parents: Vec::new() };
        for line in text.lines() {
            let mut ids = line.split(' ').map(|hash| h.id(hash)).collect::<Vec<_>>().into_iter();
            if let Some(commit) = ids.next() {
                h.parents[commit] = ids.collect();
            }
        }
        Ok(h)
    }

    fn id(&mut self, hash: &str) -> usize {
        if let Some(i) = self.index.get(hash) {
            return *i;
        }
        self.parents.push(Vec::new());
        self.index.insert(hash.to_string(), self.parents.len() - 1);
        self.parents.len() - 1
    }

    /// Marca tudo o que `tip` alcança.
    fn reach(&self, tip: usize) -> Vec<bool> {
        let mut seen = vec![false; self.parents.len()];
        let mut stack = vec![tip];
        while let Some(c) = stack.pop() {
            if !std::mem::replace(&mut seen[c], true) {
                stack.extend(&self.parents[c]);
            }
        }
        seen
    }

    /// Quantos commits `tip` tem e `base` não.
    fn own(&self, tip: usize, base: &[bool]) -> usize {
        let mut seen = HashSet::new();
        let mut stack = vec![tip];
        while let Some(c) = stack.pop() {
            if !base[c] && seen.insert(c) {
                stack.extend(&self.parents[c]);
            }
        }
        seen.len()
    }

    /// Os commits da linha principal de `tip` (sempre o primeiro pai).
    fn line(&self, tip: usize) -> HashSet<usize> {
        let mut seen = HashSet::new();
        let mut at = Some(tip);
        while let Some(c) = at.filter(|c| seen.insert(*c)) {
            at = self.parents[c].first().copied();
        }
        seen
    }
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Child {
    name: String,
    date: String,
    author: String,
    subject: String,
    /// Commits que ainda não estão no ambiente.
    ahead: usize,
    /// "aberta" tem commits próprios; "juntada" já entrou no ambiente; "igual" nunca teve commit próprio.
    state: &'static str,
    local: bool,
    remote: bool,
    pr: Option<u32>,
}

#[derive(Serialize)]
pub struct Tree {
    date: String,
    author: String,
    subject: String,
    /// Todas as filhas, mesmo as que passaram do limite.
    total: usize,
    children: Vec<Child>,
}

struct Reader {
    refs: Vec<Ref>,
    envs: Vec<Env>,
    history: History,
    /// O que cada ambiente alcança, na ordem de `envs`.
    reach: Vec<Vec<bool>>,
}

impl Reader {
    fn new(repo: &Path) -> Result<Self, String> {
        let refs = refs(repo)?;
        let envs = envs_from(&refs);
        let history = History::read(repo)?;
        let reach = envs.iter().map(|e| Self::tip(&refs, &history, e).map(|t| history.reach(t)).unwrap_or_default()).collect();
        Ok(Reader { refs, envs, history, reach })
    }

    fn head<'a>(refs: &'a [Ref], env: &Env) -> Option<&'a Ref> {
        let remote = env.reference.starts_with("refs/remotes/");
        refs.iter().find(|r| r.name == env.name && r.local != remote)
    }

    fn tip(refs: &[Ref], history: &History, env: &Env) -> Option<usize> {
        history.index.get(&Self::head(refs, env)?.hash).copied()
    }

    /// Ambiente de uma branch: o do nome ou, sem ele, aquele de que ela está mais perto.
    fn env_of(&self, name: &str, hash: &str) -> Option<usize> {
        if let Some(e) = env_by_suffix(name, &self.envs) {
            return self.envs.iter().position(|x| x == e);
        }
        let tip = *self.history.index.get(hash)?;
        // Empate fica com o último da lista: a main antes da release, e a release antes da dev.
        (0..self.envs.len()).filter(|i| !self.reach[*i].is_empty()).rev().min_by_key(|i| self.history.own(tip, &self.reach[*i]))
    }

    fn tree(&self, env: usize, prs: &HashMap<String, u32>) -> Option<Tree> {
        let head = Self::head(&self.refs, &self.envs[env])?;
        let line = self.history.line(*self.history.index.get(&head.hash)?);
        // A mesma branch aqui e no servidor é uma só; vale a ponta mais nova, que vem primeiro.
        let mut seen: HashMap<&str, usize> = HashMap::new();
        let mut children: Vec<Child> = Vec::new();
        for r in &self.refs {
            if self.envs.iter().any(|e| e.name == r.name) {
                continue;
            }
            if let Some(i) = seen.get(r.name.as_str()) {
                if *i < children.len() {
                    children[*i].local |= r.local;
                    children[*i].remote |= !r.local;
                }
                continue;
            }
            if self.env_of(&r.name, &r.hash) != Some(env) {
                seen.insert(&r.name, usize::MAX);
                continue;
            }
            let Some(tip) = self.history.index.get(&r.hash) else { continue };
            seen.insert(&r.name, children.len());
            let ahead = self.history.own(*tip, &self.reach[env]);
            children.push(Child {
                name: r.name.clone(),
                date: r.date.clone(),
                author: r.author.clone(),
                subject: r.subject.clone(),
                ahead,
                state: if ahead > 0 { "aberta" } else if line.contains(tip) { "igual" } else { "juntada" },
                local: r.local,
                remote: !r.local,
                pr: prs.get(&r.hash).copied(),
            });
        }
        let total = children.len();
        children.truncate(MAX_CHILDREN);
        Some(Tree { date: head.date.clone(), author: head.author.clone(), subject: head.subject.clone(), total, children })
    }
}

/// Ambiente de cada branch pedida (nome e commit), para agrupar as worktrees.
pub fn envs_of(repo: &Path, items: &[(String, String)]) -> Vec<Option<String>> {
    let Ok(reader) = Reader::new(repo) else { return vec![None; items.len()] };
    items
        .iter()
        .map(|(name, hash)| {
            let own = reader.envs.iter().position(|e| e.name == *name);
            own.or_else(|| reader.env_of(name, hash)).map(|i| reader.envs[i].id.clone())
        })
        .collect()
}

/// Ambientes que o repositório tem.
#[tauri::command(async)]
pub fn git_envs(state: State<AppState>) -> Result<Vec<Env>, String> {
    Ok(envs_from(&refs(&repo_of(&state)?)?))
}

/// Um ambiente e as branches filhas dele.
#[tauri::command(async)]
pub fn git_env_tree(env: String, state: State<AppState>) -> Result<Tree, String> {
    let repo = repo_of(&state)?;
    let reader = Reader::new(&repo)?;
    let i = reader.envs.iter().position(|e| e.id == env).ok_or("Este repositório não tem esse ambiente")?;
    reader.tree(i, &pr::numbers_by_tip(&repo)).ok_or_else(|| "Não consegui ler a branch do ambiente".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn sufixo_diz_o_ambiente() {
        let env = |id: &str, name: &str| Env { id: id.into(), label: String::new(), name: name.into(), reference: String::new() };
        let envs = [env("dev", "develop"), env("release", "release"), env("main", "main")];
        let id = |n: &str| env_by_suffix(n, &envs).map(|e| e.id.as_str());
        assert_eq!(id("feat/x-card-14062-ch-542115-promocao-main"), Some("main"));
        assert_eq!(id("feat/x-card-1-dev"), Some("dev"));
        assert_eq!(id("fix/x_RELEASE"), Some("release"));
        assert_eq!(id("promo-main-20261221"), None);
        assert_eq!(id("main"), None);
        assert_eq!(base_of("feat/x-release", &envs).unwrap().0, "release");
        assert_eq!(base_of("qualquer", &envs).unwrap().0, "main");
    }

    #[test]
    fn projeto_com_quatro_ambientes() {
        let refs: Vec<Ref> = ["main", "homologacao", "release", "stage", "wiki"]
            .map(|n| Ref { name: n.into(), local: false, hash: n.into(), date: String::new(), author: String::new(), subject: String::new() })
            .into();
        let envs = envs_from(&refs);
        assert_eq!(envs.iter().map(|e| e.id.as_str()).collect::<Vec<_>>(), ["stage", "homolog", "release", "main"]);
        assert_eq!(env_by_suffix("feat/x-homologacao", &envs).unwrap().id, "homolog");
        assert_eq!(env_by_suffix("feat/x-hml", &envs).unwrap().id, "homolog");
    }

    #[test]
    fn filhas_de_cada_ambiente_com_a_main_do_servidor() {
        let dir = std::env::temp_dir().join(format!("icarus-amb-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let g = |args: &[&str]| {
            let id = ["-c", "user.name=t", "-c", "user.email=t@e.invalid", "-c", "commit.gpgsign=false"];
            run_cmd(platform::background("git").arg("-C").arg(&dir).args(id).args(args)).unwrap()
        };
        let mut n = 0;
        let mut commit = |msg: &str| {
            n += 1;
            fs::write(dir.join(format!("f{n}")), msg).unwrap();
            g(&["add", "."]);
            g(&["commit", "-q", "-m", msg]);
        };
        g(&["init", "-q", "-b", "main"]);
        commit("inicial");
        g(&["branch", "dev"]);
        g(&["branch", "release"]);
        g(&["checkout", "-q", "dev"]);
        commit("só na dev");
        // Sem ambiente no nome, saída da dev.
        g(&["checkout", "-q", "-b", "solta"]);
        commit("solta 1");
        g(&["checkout", "-q", "-b", "feat/a-main", "main"]);
        commit("a1");
        commit("a2");
        g(&["checkout", "-q", "-b", "feat/b-main", "main"]);
        commit("b1");
        g(&["branch", "parada-main", "main"]);
        // A main do servidor já recebeu o PR da "a"; a local ficou para trás.
        g(&["checkout", "-q", "--detach", "main"]);
        g(&["merge", "-q", "--no-ff", "-m", "Merged PR 7: a", "feat/a-main"]);
        g(&["update-ref", "refs/remotes/origin/main", "HEAD"]);
        g(&["update-ref", "refs/remotes/origin/feat/a-main", "feat/a-main"]);

        let reader = Reader::new(&dir).unwrap();
        assert_eq!(reader.envs.iter().map(|e| e.reference.as_str()).collect::<Vec<_>>(), ["refs/heads/dev", "refs/heads/release", "refs/remotes/origin/main"]);
        let tree = reader.tree(2, &pr::numbers_by_tip(&dir)).unwrap();
        assert_eq!(tree.subject, "Merged PR 7: a");
        let find = |n: &str| tree.children.iter().find(|c| c.name == n).unwrap();
        let a = find("feat/a-main");
        assert_eq!((a.state, a.ahead, a.local, a.remote, a.pr), ("juntada", 0, true, true, Some(7)));
        assert_eq!((find("feat/b-main").state, find("feat/b-main").ahead), ("aberta", 1));
        assert_eq!(find("parada-main").state, "igual");
        assert_eq!(tree.total, 3);
        assert_eq!(reader.tree(0, &HashMap::new()).unwrap().children.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(), ["solta"]);

        // As contas feitas aqui batem com as do git em todas as branches.
        for (i, env) in reader.envs.iter().enumerate() {
            for r in &reader.refs {
                let real = g(&["rev-list", "--count", &format!("{}..{}", env.reference, r.hash)]);
                assert_eq!(real.trim(), reader.history.own(reader.history.index[&r.hash], &reader.reach[i]).to_string(), "{} {}", env.id, r.name);
            }
        }
        let _ = fs::remove_dir_all(&dir);
    }
}
