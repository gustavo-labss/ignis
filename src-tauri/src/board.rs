//! Kanban e daily: arquivos de texto em `.icarus/`, dentro do projeto.
//! Por serem arquivos comuns, vão junto com o git de um computador para o outro.

use crate::{safe_token, status_dir, AppState};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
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
    replace_file(&file, content)
}

fn replace_file(file: &Path, content: &str) -> Result<(), String> {
    let tmp = file.with_extension("tmp");
    fs::write(&tmp, content).map_err(|e| e.to_string())?;
    fs::rename(&tmp, file).map_err(|e| e.to_string())
}

// ---------- Anotações pessoais ----------
// Ficam na pasta do usuário, fora de qualquer projeto, para nunca irem junto num commit.

#[derive(Serialize)]
pub struct Note {
    id: String,
    text: String,
    /// Última mudança, em milissegundos desde 1970.
    changed: u64,
    archived: bool,
}

/// Anotações arquivadas ficam numa subpasta, com o mesmo nome.
const ARCHIVE: &str = "arquivadas";

fn notes_in(dir: &Path, archived: bool) -> impl Iterator<Item = Note> {
    fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(move |e| {
            let id = e.file_name().to_str()?.strip_suffix(".md")?.to_string();
            let changed = e.metadata().ok()?.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64;
            Some(Note { text: fs::read_to_string(e.path()).ok()?, id, changed, archived })
        })
        .filter(|n| safe_token(&n.id, 64))
}

fn list_notes(dir: &Path) -> Vec<Note> {
    let mut notes: Vec<Note> = notes_in(dir, false).chain(notes_in(&dir.join(ARCHIVE), true)).collect();
    notes.sort_by_key(|n| std::cmp::Reverse(n.changed));
    notes
}

/// Arquivo da anotação, arquivada ou não. Uma nova fica fora do arquivo.
fn note_file(dir: &Path, id: &str) -> Result<PathBuf, String> {
    if !safe_token(id, 64) {
        return Err("Anotação inválida".into());
    }
    let name = format!("{id}.md");
    let archived = dir.join(ARCHIVE).join(&name);
    Ok(if archived.exists() { archived } else { dir.join(name) })
}

fn archive_note(dir: &Path, id: &str, archived: bool) -> Result<(), String> {
    let from = note_file(dir, id)?;
    let to = if archived { dir.join(ARCHIVE) } else { dir.to_path_buf() };
    fs::create_dir_all(&to).map_err(|e| e.to_string())?;
    fs::rename(&from, to.join(format!("{id}.md"))).map_err(|e| e.to_string())
}

/// Texto vazio apaga a anotação.
fn save_note(dir: &Path, id: &str, text: &str) -> Result<(), String> {
    let file = note_file(dir, id)?;
    if text.trim().is_empty() {
        return match fs::remove_file(file) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
            _ => Ok(()),
        };
    }
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    replace_file(&file, text)
}

fn notes_dir() -> Result<PathBuf, String> {
    Ok(status_dir()?.join("notas"))
}

/// Anotações pessoais, da mais recente para a mais antiga.
#[tauri::command]
pub fn notes_list() -> Result<Vec<Note>, String> {
    Ok(list_notes(&notes_dir()?))
}

#[tauri::command]
pub fn note_save(id: String, text: String) -> Result<(), String> {
    save_note(&notes_dir()?, &id, &text)
}

#[tauri::command]
pub fn note_archive(id: String, archived: bool) -> Result<(), String> {
    archive_note(&notes_dir()?, &id, archived)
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

/// Apaga a daily de um dia.
#[tauri::command]
pub fn daily_delete(root: String, date: String, state: State<AppState>) -> Result<(), String> {
    let file = board_file(&known_root(&state, &root)?, &format!("daily/{date}.md"))?;
    fs::remove_file(file).map_err(|e| e.to_string())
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
    fn anotacao_pessoal_salva_lista_e_apaga_quando_vazia() {
        let dir = std::env::temp_dir().join(format!("icarus-notas-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        assert!(list_notes(&dir).is_empty());
        save_note(&dir, "a1", "Ideia: ação").unwrap();
        assert_eq!(list_notes(&dir)[0].text, "Ideia: ação");
        assert!(save_note(&dir, "../fora", "x").is_err());
        // Arquivar guarda o texto; restaurar traz de volta; excluir vale também no arquivo.
        archive_note(&dir, "a1", true).unwrap();
        assert!(list_notes(&dir)[0].archived);
        archive_note(&dir, "a1", false).unwrap();
        assert!(!list_notes(&dir)[0].archived);
        assert_eq!(list_notes(&dir)[0].text, "Ideia: ação");
        archive_note(&dir, "a1", true).unwrap();
        save_note(&dir, "a1", " \n").unwrap();
        save_note(&dir, "a1", "").unwrap();
        assert!(list_notes(&dir).is_empty());
        let _ = fs::remove_dir_all(&dir);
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
