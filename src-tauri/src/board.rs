//! Kanban, daily e anotações: arquivos de texto na pasta do usuário, iguais em qualquer projeto.
//! Nunca ficam dentro de um repositório, então não vão junto num commit.

use crate::{janelas::contar, platform, root_of, safe_token, status_dir, AppState};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use tauri::{Manager, State, WebviewWindow};

/// Pasta usada até a versão 0.1, dentro de cada projeto. Hoje só é lida, para trazer o que havia nela.
/// O nome continua `.icarus` de propósito: ela está nos projetos das pessoas e só o nome antigo a encontra.
const OLD_DIR: &str = ".icarus";
/// Projetos cujo conteúdo antigo já foi trazido, um caminho por linha.
const IMPORTED: &str = "importados.txt";

pub(crate) fn is_date(s: &str) -> bool {
    s.len() == 10
        && s.bytes()
            .enumerate()
            .all(|(i, b)| if i == 4 || i == 7 { b == b'-' } else { b.is_ascii_digit() })
}

/// Marcas dos cartões do Kanban, ao lado dele. Ficam fora de `kanban.json` de propósito: ver src/duvidas.ts.
pub(crate) const MARCAS: &str = "kanban-marcas.json";

/// Só aceita `kanban.json`, `kanban-marcas.json` e `daily/AAAA-MM-DD.md`.
fn board_file(base: &Path, name: &str) -> Result<PathBuf, String> {
    if name == "kanban.json" || name == MARCAS {
        return Ok(base.join(name));
    }
    match name.strip_prefix("daily/").and_then(|n| n.strip_suffix(".md")) {
        Some(date) if is_date(date) => Ok(base.join("daily").join(format!("{date}.md"))),
        _ => Err("Nome de anotação inválido".into()),
    }
}

fn read(base: &Path, name: &str) -> Result<Option<String>, String> {
    match fs::read_to_string(board_file(base, name)?) {
        Ok(text) => Ok(Some(text)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

/// Grava num arquivo temporário e troca, para nunca deixar um arquivo pela metade.
fn write(base: &Path, name: &str, content: &str) -> Result<(), String> {
    let file = board_file(base, name)?;
    fs::create_dir_all(file.parent().ok_or("Caminho inválido")?).map_err(|e| e.to_string())?;
    replace_file(&file, content)
}

fn replace_file(file: &Path, content: &str) -> Result<(), String> {
    let tmp = file.with_extension("tmp");
    fs::write(&tmp, content).map_err(|e| e.to_string())?;
    fs::rename(&tmp, file).map_err(|e| e.to_string())
}

// ---------- Anotações pessoais ----------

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
pub fn note_save(id: String, text: String, window: WebviewWindow) -> Result<(), String> {
    save_note(&notes_dir()?, &id, &text)?;
    contar(&window, "notas");
    Ok(())
}

#[tauri::command]
pub fn note_archive(id: String, archived: bool, window: WebviewWindow) -> Result<(), String> {
    archive_note(&notes_dir()?, &id, archived)?;
    contar(&window, "notas");
    Ok(())
}

fn dates(base: &Path) -> Vec<String> {
    let mut list: Vec<String> = fs::read_dir(base.join("daily"))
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
pub fn board_read(name: String) -> Result<Option<String>, String> {
    read(&status_dir()?, &name)
}

#[tauri::command]
pub fn board_write(name: String, content: String, window: WebviewWindow) -> Result<(), String> {
    write(&status_dir()?, &name, &content)?;
    contar(&window, if name.ends_with(".json") { "kanban" } else { "notas" });
    Ok(())
}

/// Aviso no ícone do aplicativo: quantas dúvidas esperam resposta. Zero tira o aviso.
/// Com `subiu`, uma dúvida nova acabou de aparecer: a janela pisca se estiver atrás de outra.
/// Vale para a janela principal, mesmo quando quem conta é a janela solta do Kanban.
#[tauri::command]
pub fn duvidas_no_icone(quantas: u32, subiu: bool, window: WebviewWindow) {
    let principal = window.app_handle().get_webview_window("main");
    platform::marcar_icone(principal.as_ref().unwrap_or(&window), quantas, subiu);
}

/// Dias com anotação, do mais novo para o mais antigo.
#[tauri::command]
pub fn daily_dates() -> Result<Vec<String>, String> {
    Ok(dates(&status_dir()?))
}

/// Apaga a daily de um dia.
#[tauri::command]
pub fn daily_delete(date: String, window: WebviewWindow) -> Result<(), String> {
    fs::remove_file(board_file(&status_dir()?, &format!("daily/{date}.md"))?).map_err(|e| e.to_string())?;
    contar(&window, "notas");
    Ok(())
}

/// O que um projeto guardava dentro dele antes: nome do arquivo e conteúdo.
type Old = Vec<(String, String)>;

fn old_content(root: &Path, base: &Path) -> Result<Option<Old>, String> {
    let done = fs::read_to_string(base.join(IMPORTED)).unwrap_or_default();
    let old = root.join(OLD_DIR);
    if !old.is_dir() || done.lines().any(|l| l == platform::shown(root)) {
        return Ok(None);
    }
    let names = std::iter::once("kanban.json".to_string()).chain(dates(&old).into_iter().map(|d| format!("daily/{d}.md")));
    let mut out = Vec::new();
    for name in names {
        if let Some(text) = read(&old, &name)? {
            out.push((name, text));
        }
    }
    Ok(Some(out))
}

/// Conteúdo antigo da pasta aberta, se ainda não foi trazido. Os arquivos de lá não são mexidos.
#[tauri::command]
pub fn board_old(state: State<AppState>) -> Result<Option<Old>, String> {
    old_content(&root_of(&state)?, &status_dir()?)
}

/// Marca o conteúdo antigo como trazido: assim, o que for excluído depois não volta.
#[tauri::command]
pub fn board_old_done(state: State<AppState>) -> Result<(), String> {
    mark_done(&root_of(&state)?, &status_dir()?)
}

fn mark_done(root: &Path, base: &Path) -> Result<(), String> {
    fs::create_dir_all(base).map_err(|e| e.to_string())?;
    let file = base.join(IMPORTED);
    let done = fs::read_to_string(&file).unwrap_or_default();
    replace_file(&file, &format!("{done}{}\n", platform::shown(root)))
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
        assert!(board_file(root, MARCAS).is_ok());
    }

    #[test]
    fn anotacao_pessoal_salva_lista_e_apaga_quando_vazia() {
        let dir = std::env::temp_dir().join(format!("ignis-notas-{}", std::process::id()));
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
        let dir = std::env::temp_dir().join(format!("ignis-board-{}", std::process::id()));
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

    #[test]
    fn traz_o_conteudo_antigo_do_projeto_uma_vez() {
        let dir = std::env::temp_dir().join(format!("ignis-antigo-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let (project, base) = (dir.join("projeto"), dir.join("usuario"));
        fs::create_dir_all(&project).unwrap();
        assert_eq!(old_content(&project, &base).unwrap(), None);
        write(&project.join(OLD_DIR), "kanban.json", "k").unwrap();
        write(&project.join(OLD_DIR), "daily/2026-12-28.md", "d").unwrap();
        let expected = vec![("kanban.json".to_string(), "k".to_string()), ("daily/2026-12-28.md".into(), "d".into())];
        assert_eq!(old_content(&project, &base).unwrap(), Some(expected));
        mark_done(&project, &base).unwrap();
        assert_eq!(old_content(&project, &base).unwrap(), None);
        assert!(project.join(OLD_DIR).join("kanban.json").exists());
        let _ = fs::remove_dir_all(&dir);
    }
}
