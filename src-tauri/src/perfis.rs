//! Perfis de projeto: como reconhecer cada tipo, o que ignorar, onde buscar nomes e que comandos oferecer.
//! Os que vêm com o Icarus estão em `perfis.json`. Um arquivo com o mesmo formato em
//! `~/.config/minicode/perfis.json` acrescenta perfis ou substitui os de mesmo `id`.

use crate::{is_ignored, platform, root_of, status_dir, AppState};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::State;

/// Até onde procurar projetos dentro da pasta aberta, e quantos.
const DEPTH: usize = 5;
const MAX_PROJECTS: usize = 40;

#[derive(Deserialize, Clone, Debug)]
pub struct Profile {
    id: String,
    nome: String,
    /// Arquivos que identificam o projeto: nome exato ou "*.ext".
    marcadores: Vec<String>,
    /// Pastas geradas. Só valem ao lado de um marcador, porque nomes como "bin" são comuns.
    #[serde(default)]
    ignorar: Vec<String>,
    /// Extensões que compartilham nomes no autocompletar.
    #[serde(default)]
    pub extensoes: Vec<String>,
    /// Palavras que vêm antes de um nome declarado.
    #[serde(default)]
    pub declara: Vec<String>,
    #[serde(default)]
    comandos: Vec<TaskRule>,
    /// Ferramentas do projeto que apontam erros no código.
    #[serde(default)]
    pub verificar: Vec<Check>,
    /// Oferece também os scripts do package.json.
    #[serde(default)]
    scripts: bool,
}

/// Uma verificação de erros. Ver verificar.rs.
#[derive(Deserialize, Clone, Debug)]
pub struct Check {
    pub nome: String,
    pub extensoes: Vec<String>,
    /// Roda na pasta mais próxima que tem um destes arquivos…
    pub quando: Vec<String>,
    /// …e nenhum destes.
    #[serde(default)]
    pub exceto: Vec<String>,
    /// Programa e argumentos. {arquivo} é o arquivo salvo; {modulo:x} é node_modules/x, e sem ele não roda.
    pub comando: Vec<String>,
    /// Como ler a resposta: "msbuild", "eslint" ou "linha" (arquivo:linha:coluna: error: texto).
    pub formato: String,
}

#[derive(Deserialize, Clone, Debug)]
struct TaskRule {
    nome: String,
    comando: String,
    /// Só quando a pasta tem este arquivo.
    quando: Option<String>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Task {
    nome: String,
    comando: String,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Project {
    /// Caminho a partir da pasta aberta; vazio quando é ela mesma.
    pasta: String,
    path: String,
    perfil: String,
    comandos: Vec<Task>,
}

pub fn matches(pattern: &str, name: &str) -> bool {
    match pattern.strip_prefix('*') {
        Some(end) => name.to_lowercase().ends_with(&end.to_lowercase()),
        None => name == pattern,
    }
}

fn builtin() -> Vec<Profile> {
    serde_json::from_str(include_str!("perfis.json")).expect("perfis.json válido")
}

/// Os do Icarus com os do usuário por cima.
fn merge(mut base: Vec<Profile>, user: Vec<Profile>) -> Vec<Profile> {
    for p in user {
        match base.iter_mut().find(|b| b.id == p.id) {
            Some(b) => *b = p,
            None => base.push(p),
        }
    }
    base
}

type Known = HashMap<PathBuf, Vec<usize>>;

#[derive(Default)]
struct Cache {
    profiles: Option<Arc<Vec<Profile>>>,
    /// Perfis de cada pasta já vista: um build muda milhares de arquivos nas mesmas pastas.
    known: Known,
}

static CACHE: Mutex<Option<Cache>> = Mutex::new(None);

fn with_cache<R>(f: impl FnOnce(&Arc<Vec<Profile>>, &mut Known) -> R) -> R {
    let mut guard = CACHE.lock().unwrap_or_else(|e| e.into_inner());
    let cache = guard.get_or_insert_with(Cache::default);
    let profiles = cache.profiles.get_or_insert_with(|| {
        let user = status_dir().ok().and_then(|d| fs::read_to_string(d.join("perfis.json")).ok());
        // Um arquivo com erro não impede o uso: ficam os perfis do Icarus.
        Arc::new(merge(builtin(), user.and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()))
    });
    f(profiles, &mut cache.known)
}

pub fn all() -> Arc<Vec<Profile>> {
    with_cache(|p, _| p.clone())
}

/// Esquece o que foi lido: a próxima consulta vê os perfis e as pastas de novo.
pub fn reload() {
    *CACHE.lock().unwrap_or_else(|e| e.into_inner()) = None;
}

pub fn names_in(dir: &Path) -> Vec<String> {
    fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect()
}

fn profiles_of(profiles: &[Profile], names: &[String]) -> Vec<usize> {
    let has = |p: &Profile| p.marcadores.iter().any(|m| names.iter().any(|n| matches(m, n)));
    profiles.iter().enumerate().filter(|(_, p)| has(p)).map(|(i, _)| i).collect()
}

/// `name`, dentro de `dir`, é uma pasta gerada pelo tipo de projeto que `dir` é?
pub fn is_generated(dir: &Path, name: &str) -> bool {
    with_cache(|profiles, known| {
        // Quase tudo sai aqui, sem tocar no disco.
        if !profiles.iter().any(|p| p.ignorar.iter().any(|i| i.eq_ignore_ascii_case(name))) {
            return false;
        }
        let found = known.entry(dir.to_path_buf()).or_insert_with(|| profiles_of(profiles, &names_in(dir)));
        found.iter().any(|i| profiles[*i].ignorar.iter().any(|x| x.eq_ignore_ascii_case(name)))
    })
}

fn tasks(profile: &Profile, dir: &Path, names: &[String]) -> Vec<Task> {
    let has = |n: &str| names.iter().any(|x| matches(n, x));
    let manager = if has("pnpm-lock.yaml") {
        "pnpm"
    } else if has("yarn.lock") {
        "yarn"
    } else {
        "npm"
    };
    let mut out = Vec::new();
    if profile.scripts {
        let json = fs::read_to_string(dir.join("package.json")).ok().and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok());
        if let Some(scripts) = json.as_ref().and_then(|j| j["scripts"].as_object()) {
            out.extend(scripts.keys().map(|s| Task { nome: s.clone(), comando: format!("{manager} run {s}") }));
        }
    }
    out.extend(
        profile
            .comandos
            .iter()
            .filter(|c| c.quando.as_deref().is_none_or(&has))
            .map(|c| Task { nome: c.nome.clone(), comando: c.comando.replace("{gerenciador}", manager) }),
    );
    out
}

fn find(root: &Path, dir: &Path, depth: usize, profiles: &[Profile], out: &mut Vec<Project>) {
    if out.len() >= MAX_PROJECTS {
        return;
    }
    let names = names_in(dir);
    for i in profiles_of(profiles, &names) {
        let comandos = tasks(&profiles[i], dir, &names);
        if !comandos.is_empty() {
            let pasta = platform::shown(dir.strip_prefix(root).unwrap_or(dir));
            out.push(Project { pasta, path: platform::shown(dir), perfil: profiles[i].nome.clone(), comandos });
        }
    }
    if depth == 0 {
        return;
    }
    let mut dirs: Vec<PathBuf> = names.iter().filter(|n| !n.starts_with('.')).map(|n| dir.join(n)).filter(|p| p.is_dir()).collect();
    dirs.sort();
    for d in dirs {
        // Uma worktree repete os projetos do repositório dela.
        if !is_ignored(root, &d) && !d.join(".git").is_file() {
            find(root, &d, depth - 1, profiles, out);
        }
    }
}

/// Projetos dentro da pasta aberta e os comandos de cada um.
#[tauri::command(async)]
pub fn project_tasks(state: State<AppState>) -> Result<Vec<Project>, String> {
    let root = root_of(&state)?;
    let mut out = Vec::new();
    find(&root, &root, DEPTH, &all(), &mut out);
    Ok(out)
}

#[derive(Serialize)]
pub struct ProfileFiles {
    /// O arquivo do usuário, ou vazio se ainda não existe.
    usuario: String,
    /// Os perfis que vêm com o Icarus, para consulta.
    padrao: &'static str,
    caminho: String,
}

#[tauri::command]
pub fn profiles_read() -> Result<ProfileFiles, String> {
    let path = status_dir()?.join("perfis.json");
    let usuario = match fs::read_to_string(&path) {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
        Err(e) => return Err(e.to_string()),
    };
    Ok(ProfileFiles { usuario, padrao: include_str!("perfis.json"), caminho: platform::shown(&path) })
}

/// Grava os perfis do usuário, só se estiverem certos. Texto vazio apaga o arquivo.
#[tauri::command]
pub fn profiles_save(text: String) -> Result<(), String> {
    let path = status_dir()?.join("perfis.json");
    if text.trim().is_empty() {
        if path.exists() {
            fs::remove_file(&path).map_err(|e| e.to_string())?;
        }
    } else {
        check(&text)?;
        fs::create_dir_all(status_dir()?).map_err(|e| e.to_string())?;
        fs::write(&path, text).map_err(|e| e.to_string())?;
    }
    reload();
    Ok(())
}

fn check(text: &str) -> Result<(), String> {
    let list: Vec<Profile> = serde_json::from_str(text).map_err(|e| format!("Não salvei, há um erro no texto: {e}"))?;
    match list.iter().find(|p| p.id.trim().is_empty() || p.marcadores.is_empty()) {
        Some(p) => Err(format!("Não salvei: o tipo \"{}\" precisa de \"id\" e de pelo menos um item em \"marcadores\"", p.nome)),
        None => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn perfil_do_usuario_acrescenta_e_substitui() {
        let user = r#"[{"id":"node","nome":"Node do time","marcadores":["package.json"]},{"id":"go","nome":"Go","marcadores":["go.mod"]}]"#;
        let all = merge(builtin(), serde_json::from_str(user).unwrap());
        assert_eq!(all.iter().filter(|p| p.id == "node").map(|p| p.nome.as_str()).collect::<Vec<_>>(), ["Node do time"]);
        assert!(all.iter().any(|p| p.id == "go") && all.iter().any(|p| p.id == "dotnet"));
    }

    #[test]
    fn perfis_com_erro_nao_sao_gravados() {
        assert!(check("[{").is_err());
        assert!(check(r#"[{"id":"go","nome":"Go","marcadores":[]}]"#).is_err());
        assert!(check(r#"[{"id":"go","nome":"Go","marcadores":["go.mod"]}]"#).is_ok());
    }

    #[test]
    fn acha_projetos_dotnet_e_node_com_os_comandos() {
        let dir = std::env::temp_dir().join(format!("icarus-perfis-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        for p in ["src/api/obj", "web/node_modules/lib", "scripts/bin"] {
            fs::create_dir_all(dir.join(p)).unwrap();
        }
        fs::write(dir.join("App.slnx"), "").unwrap();
        fs::write(dir.join("src/api/Api.csproj"), "").unwrap();
        fs::write(dir.join("web/package.json"), r#"{"scripts":{"dev":"vite"}}"#).unwrap();
        fs::write(dir.join("web/pnpm-lock.yaml"), "").unwrap();
        fs::write(dir.join("web/node_modules/lib/package.json"), r#"{"scripts":{"x":"y"}}"#).unwrap();
        let mut out = Vec::new();
        find(&dir, &dir, DEPTH, &builtin(), &mut out);
        let list: Vec<String> =
            out.iter().map(|p| format!("{}|{}|{}", p.pasta, p.perfil, p.comandos.iter().map(|c| c.comando.as_str()).collect::<Vec<_>>().join(","))).collect();
        assert_eq!(list, [
            "|.NET|dotnet build,dotnet test",
            "src/api|.NET|dotnet watch run,dotnet build,dotnet test",
            "web|Node|pnpm run dev,pnpm install",
        ]);
        assert!(is_generated(&dir.join("src/api"), "obj"));
        assert!(!is_generated(&dir.join("scripts"), "bin"));
        let _ = fs::remove_dir_all(&dir);
    }
}
