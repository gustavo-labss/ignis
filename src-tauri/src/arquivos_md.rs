//! Arquivos .md: as skills guardadas pelo Icarus e a troca (exportar e importar) com pastas do usuário.
//! O que cada coleção exporta e como recebe um arquivo fica em src/colecoes.ts; aqui é só o disco.

use crate::{platform, status_dir, texto};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;
const MAX_FILES: usize = 2000;

#[derive(Serialize, Deserialize, Debug, PartialEq, Clone)]
pub struct MdFile {
    /// Nome sem a extensão. Pode ter uma subpasta: "arquivadas/ideia".
    pub(crate) nome: String,
    pub(crate) texto: String,
}

/// Nome que funciona no Windows e no Mac e não sai da pasta.
pub(crate) fn safe_name(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = ["CON", "PRN", "AUX", "NUL"].contains(&stem.as_str())
        || (stem.len() == 4 && (stem.starts_with("COM") || stem.starts_with("LPT")) && stem.ends_with(|c: char| c.is_ascii_digit()));
    !name.is_empty()
        && name.chars().count() <= 100
        && !reserved
        && !name.starts_with(['.', ' '])
        && !name.ends_with(['.', ' '])
        && !name.chars().any(|c| c.is_control() || "\\/:*?\"<>|".contains(c))
}

fn md_path(dir: &Path, name: &str) -> Result<PathBuf, String> {
    if !safe_name(name) {
        return Err(format!("O nome \"{name}\" não serve para um arquivo. Não use \\ / : * ? \" < > | nem ponto no começo ou no fim"));
    }
    Ok(dir.join(format!("{name}.md")))
}

fn is_md(path: &Path) -> bool {
    path.extension().is_some_and(|x| x.eq_ignore_ascii_case("md"))
}

fn write_md(path: &Path, text: &str) -> Result<(), String> {
    fs::create_dir_all(path.parent().ok_or("Caminho inválido")?).map_err(|e| e.to_string())?;
    // Por um temporário, para nunca deixar um arquivo pela metade.
    let tmp = path.with_extension("md.tmp");
    fs::write(&tmp, text).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

// ---------- Skills ----------

fn skills_dir() -> Result<PathBuf, String> {
    Ok(status_dir()?.join("skills"))
}

pub(crate) fn list(dir: &Path) -> Vec<MdFile> {
    let mut out: Vec<MdFile> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| is_md(&e.path()))
        .filter_map(|e| Some(MdFile { nome: e.path().file_stem()?.to_str()?.to_string(), texto: texto::decode(&fs::read(e.path()).ok()?)?.0 }))
        .filter(|f| safe_name(&f.nome))
        .collect();
    out.sort_by_key(|f| f.nome.to_lowercase());
    out
}

fn rename(dir: &Path, from: &str, to: &str) -> Result<(), String> {
    let (old, new) = (md_path(dir, from)?, md_path(dir, to)?);
    // Trocar só maiúsculas aponta para o mesmo arquivo no Windows e no Mac.
    if new.exists() && from.to_lowercase() != to.to_lowercase() {
        return Err(format!("Já existe uma skill chamada \"{to}\""));
    }
    fs::rename(old, new).map_err(|e| e.to_string())
}

/// Pasta das skills e o que há nela.
#[tauri::command]
pub fn skills_list() -> Result<(String, Vec<MdFile>), String> {
    let dir = skills_dir()?;
    Ok((platform::shown(&dir), list(&dir)))
}

#[tauri::command]
pub fn skill_save(name: String, text: String) -> Result<(), String> {
    write_md(&md_path(&skills_dir()?, &name)?, &text)
}

#[tauri::command]
pub fn skill_rename(from: String, to: String) -> Result<(), String> {
    rename(&skills_dir()?, &from, &to)
}

#[tauri::command]
pub fn skill_delete(name: String) -> Result<(), String> {
    fs::remove_file(md_path(&skills_dir()?, &name)?).map_err(|e| e.to_string())
}

// ---------- Exportar e importar ----------

/// Grava os arquivos numa pasta nova dentro de `parent`: exportar nunca passa por cima de nada.
fn export_all(parent: &Path, name: &str, files: &[MdFile]) -> Result<PathBuf, String> {
    if !safe_name(name) {
        return Err("Nome de pasta inválido".into());
    }
    let dir = (1..1000)
        .map(|n| parent.join(if n == 1 { name.to_string() } else { format!("{name} ({n})") }))
        .find(|d| !d.exists())
        .ok_or("Não consegui criar a pasta")?;
    // Confere todos os nomes antes de gravar o primeiro.
    let mut paths = Vec::new();
    for f in files {
        paths.push(match f.nome.split_once('/') {
            Some((sub, rest)) if safe_name(sub) => md_path(&dir.join(sub), rest)?,
            _ => md_path(&dir, &f.nome)?,
        });
    }
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    for (path, f) in paths.iter().zip(files) {
        write_md(path, &f.texto)?;
    }
    Ok(dir)
}

#[tauri::command(async)]
pub fn md_export_all(folder: String, name: String, files: Vec<MdFile>) -> Result<String, String> {
    export_all(Path::new(&folder), &name, &files).map(|d| platform::shown(&d))
}

/// Grava um arquivo no caminho escolhido na janela de salvar (que já pergunta antes de substituir).
#[tauri::command(async)]
pub fn md_export_one(path: String, text: String) -> Result<String, String> {
    let mut path = PathBuf::from(path);
    if !is_md(&path) {
        path = PathBuf::from(format!("{}.md", path.display()));
        if path.exists() {
            return Err(format!("Já existe um arquivo {}", platform::shown(&path)));
        }
    }
    write_md(&path, &text)?;
    Ok(platform::shown(&path))
}

/// Lê os .md escolhidos. Uma pasta traz os dela e os das subpastas diretas.
fn collect(paths: &[PathBuf]) -> Vec<(PathBuf, String)> {
    let mut out = Vec::new();
    for p in paths {
        let base = p.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
        if p.is_file() {
            // No formato do Claude Code a skill é uma pasta com um SKILL.md: o nome é o da pasta.
            let parent = p.parent().and_then(|d| d.file_name()).and_then(|s| s.to_str());
            out.push((p.clone(), if base.eq_ignore_ascii_case("skill") { parent.unwrap_or(&base).to_string() } else { base }));
            continue;
        }
        let entries = |d: &Path| {
            let mut v: Vec<PathBuf> = fs::read_dir(d).into_iter().flatten().flatten().map(|e| e.path()).collect();
            v.sort();
            v
        };
        for e in entries(p) {
            let stem = e.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
            if e.is_file() {
                out.push((e.clone(), if stem.eq_ignore_ascii_case("skill") { base.clone() } else { stem }));
            } else if let Some(sub) = e.file_name().and_then(|s| s.to_str()).filter(|s| !s.starts_with('.')) {
                for f in entries(&e).into_iter().filter(|f| f.is_file()) {
                    let stem = f.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
                    let name = if stem.eq_ignore_ascii_case("skill") { sub.to_string() } else { format!("{sub}/{stem}") };
                    out.push((f, name));
                }
            }
        }
    }
    out.retain(|(p, _)| is_md(p));
    out
}

fn import(paths: &[PathBuf]) -> Result<Vec<MdFile>, String> {
    let found = collect(paths);
    if found.len() > MAX_FILES {
        return Err(format!("São {} arquivos .md, e o limite é {MAX_FILES}. Escolha uma pasta menor", found.len()));
    }
    found
        .into_iter()
        .map(|(path, nome)| {
            let shown = platform::shown(&path);
            if fs::metadata(&path).map_err(|e| format!("{shown}: {e}"))?.len() > MAX_FILE_BYTES {
                return Err(format!("{shown} é grande demais"));
            }
            let bytes = fs::read(&path).map_err(|e| format!("{shown}: {e}"))?;
            let (texto, _) = texto::decode(&bytes).ok_or_else(|| format!("{shown} não é de texto"))?;
            Ok(MdFile { nome, texto: texto.replace("\r\n", "\n") })
        })
        .collect()
}

#[tauri::command(async)]
pub fn md_import(paths: Vec<String>) -> Result<Vec<MdFile>, String> {
    import(&paths.iter().map(PathBuf::from).collect::<Vec<_>>())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("icarus-md-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }
    fn file(nome: &str, texto: &str) -> MdFile {
        MdFile { nome: nome.into(), texto: texto.into() }
    }

    #[test]
    fn nomes_que_quebrariam_no_windows_ou_sairiam_da_pasta() {
        for bad in ["", "..", "../x", "a/b", "a\\b", "a:b", "nul", "COM1", "con.txt", "fim.", "fim ", ".oculto", "a?"] {
            assert!(!safe_name(bad), "{bad}");
        }
        for good in ["revisão de PR", "criar-tela", "v1.2 ação (2)", "computador"] {
            assert!(safe_name(good), "{good}");
        }
    }

    #[test]
    fn exporta_e_importa_sem_perder_nada_nem_passar_por_cima() {
        let dir = temp("ida-e-volta");
        let files = [file("Ideia ação", "um\n"), file("arquivadas/velha", "dois")];
        let first = export_all(&dir, "Icarus notas", &files).unwrap();
        let second = export_all(&dir, "Icarus notas", &files).unwrap();
        assert_ne!(first, second);
        assert_eq!(import(&[first]).unwrap(), files);
        assert!(export_all(&dir, "x", &[file("ok", ""), file("../fora", "")]).is_err());
        assert!(!dir.join("x").exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn importa_skill_no_formato_do_claude_code() {
        let dir = temp("claude");
        fs::create_dir_all(dir.join("revisar")).unwrap();
        fs::write(dir.join("revisar/SKILL.md"), "\u{feff}a\r\nb").unwrap();
        fs::write(dir.join("foto.png"), [0u8, 1]).unwrap();
        assert_eq!(import(&[dir.clone()]).unwrap(), [file("revisar", "a\nb")]);
        assert_eq!(import(&[dir.join("revisar/SKILL.md")]).unwrap(), [file("revisar", "a\nb")]);
        assert_eq!(import(&[dir.join("revisar")]).unwrap(), [file("revisar", "a\nb")]);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn renomear_nao_passa_por_cima_de_outra() {
        let dir = temp("renomear");
        for n in ["a", "b"] {
            write_md(&md_path(&dir, n).unwrap(), n).unwrap();
        }
        assert!(rename(&dir, "a", "b").is_err());
        rename(&dir, "a", "c").unwrap();
        assert_eq!(list(&dir), [file("b", "b"), file("c", "a")]);
        let _ = fs::remove_dir_all(&dir);
    }
}
