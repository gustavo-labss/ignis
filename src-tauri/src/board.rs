//! Kanban e daily: arquivos de texto em `.icarus/`, dentro do projeto.
//! Por serem arquivos comuns, vão junto com o git de um computador para o outro.

use crate::AppState;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::State;

const DIR: &str = ".icarus";

fn is_date(s: &str) -> bool {
    s.len() == 10
        && s.bytes()
            .enumerate()
            .all(|(i, b)| if i == 4 || i == 7 { b == b'-' } else { b.is_ascii_digit() })
}

/// Só aceita `kanban.json` e `daily/AAAA-MM-DD.md`.
fn board_file(root: &Path, name: &str) -> Result<PathBuf, String> {
    let base = root.join(DIR);
    if name == "kanban.json" {
        return Ok(base.join(name));
    }
    match name.strip_prefix("daily/").and_then(|n| n.strip_suffix(".md")) {
        Some(date) if is_date(date) => Ok(base.join("daily").join(format!("{date}.md"))),
        _ => Err("Nome de anotação inválido".into()),
    }
}

/// A gravação pendente de um projeto pode chegar logo após a troca de pasta,
/// por isso a interface diz de qual projeto está falando.
fn known_root(state: &AppState, root: &str) -> Result<PathBuf, String> {
    let root = PathBuf::from(root);
    if state.opened.lock().map_err(|e| e.to_string())?.contains(&root) {
        Ok(root)
    } else {
        Err("Esta pasta não está aberta".into())
    }
}

fn read(root: &Path, name: &str) -> Result<Option<String>, String> {
    match fs::read_to_string(board_file(root, name)?) {
        Ok(text) => Ok(Some(text)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

/// Grava num arquivo temporário e troca, para nunca deixar um arquivo pela metade.
fn write(root: &Path, name: &str, content: &str) -> Result<(), String> {
    let file = board_file(root, name)?;
    let dir = file.parent().ok_or("Caminho inválido")?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let real_root = root.canonicalize().map_err(|e| e.to_string())?;
    if !dir.canonicalize().map_err(|e| e.to_string())?.starts_with(real_root) {
        return Err("Caminho fora da pasta aberta".into());
    }
    let tmp = file.with_extension("tmp");
    fs::write(&tmp, content).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &file).map_err(|e| e.to_string())
}

fn dates(root: &Path) -> Vec<String> {
    let mut list: Vec<String> = fs::read_dir(root.join(DIR).join("daily"))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| Some(e.file_name().to_str()?.strip_suffix(".md")?.to_string()))
        .filter(|d| is_date(d))
        .collect();
    list.sort_by(|a, b| b.cmp(a));
    list
}

#[tauri::command]
pub fn board_read(root: String, name: String, state: State<AppState>) -> Result<Option<String>, String> {
    read(&known_root(&state, &root)?, &name)
}

#[tauri::command]
pub fn board_write(root: String, name: String, content: String, state: State<AppState>) -> Result<(), String> {
    write(&known_root(&state, &root)?, &name, &content)
}

/// Dias com anotação, do mais novo para o mais antigo.
#[tauri::command]
pub fn daily_dates(root: String, state: State<AppState>) -> Result<Vec<String>, String> {
    Ok(dates(&known_root(&state, &root)?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recusa_nomes_fora_do_padrao() {
        let root = Path::new("/projeto");
        for bad in ["", "outro.json", "../kanban.json", "daily/../../x.md", "daily/2026-1-1.md", "daily/2026-12-28.txt"] {
            assert!(board_file(root, bad).is_err(), "{bad}");
        }
        assert!(board_file(root, "daily/2026-12-28.md").is_ok());
    }

    #[test]
    fn grava_substitui_le_e_lista() {
        let dir = std::env::temp_dir().join(format!("icarus-board-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        assert_eq!(read(&dir, "kanban.json").unwrap(), None);
        write(&dir, "kanban.json", "1").unwrap();
        write(&dir, "kanban.json", "2").unwrap();
        assert_eq!(read(&dir, "kanban.json").unwrap().as_deref(), Some("2"));
        write(&dir, "daily/2026-12-27.md", "a").unwrap();
        write(&dir, "daily/2026-12-28.md", "b").unwrap();
        assert_eq!(dates(&dir), ["2026-12-28", "2026-12-27"]);
        let _ = fs::remove_dir_all(&dir);
    }
}
