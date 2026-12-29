//! Quadros: desenhos e automações, um arquivo `quadros/<id>.json` por quadro na pasta do usuário.
//! O que há dentro e como uma automação roda ficam em src/quadros; aqui é só o disco.

use crate::{janelas::contar, safe_token, status_dir};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::WebviewWindow;

const PASTA: &str = "quadros";
const EXCLUIDOS: &str = "quadros-excluidos";

#[derive(Serialize)]
pub struct Quadro {
    id: String,
    texto: String,
}

fn arquivo(base: &Path, pasta: &str, id: &str) -> Result<PathBuf, String> {
    if !safe_token(id, 64) || id.starts_with('.') {
        return Err("Quadro inválido".into());
    }
    Ok(base.join(pasta).join(format!("{id}.json")))
}

fn listar(base: &Path) -> Vec<Quadro> {
    fs::read_dir(base.join(PASTA))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let id = e.file_name().to_str()?.strip_suffix(".json")?.to_string();
            let texto = fs::read_to_string(arquivo(base, PASTA, &id).ok()?).ok()?;
            Some(Quadro { id, texto })
        })
        .collect()
}

/// Grava num arquivo temporário e troca, para nunca deixar um quadro pela metade.
fn salvar(base: &Path, id: &str, texto: &str) -> Result<(), String> {
    let destino = arquivo(base, PASTA, id)?;
    fs::create_dir_all(base.join(PASTA)).map_err(|e| e.to_string())?;
    let tmp = destino.with_extension("tmp");
    fs::write(&tmp, texto).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &destino).map_err(|e| e.to_string())
}

fn mover(base: &Path, id: &str, de: &str, para: &str) -> Result<(), String> {
    let (de, destino) = (arquivo(base, de, id)?, arquivo(base, para, id)?);
    fs::create_dir_all(base.join(para)).map_err(|e| e.to_string())?;
    fs::rename(de, destino).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn quadros_list() -> Result<Vec<Quadro>, String> {
    Ok(listar(&status_dir()?))
}

#[tauri::command]
pub fn quadro_save(id: String, text: String, window: WebviewWindow) -> Result<(), String> {
    salvar(&status_dir()?, &id, &text)?;
    contar(&window, "quadros");
    Ok(())
}

/// Sai da lista, mas o arquivo fica guardado: dá para desfazer.
#[tauri::command]
pub fn quadro_trash(id: String, window: WebviewWindow) -> Result<(), String> {
    mover(&status_dir()?, &id, PASTA, EXCLUIDOS)?;
    contar(&window, "quadros");
    Ok(())
}

#[tauri::command]
pub fn quadro_restore(id: String, window: WebviewWindow) -> Result<(), String> {
    mover(&status_dir()?, &id, EXCLUIDOS, PASTA)?;
    contar(&window, "quadros");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guarda_exclui_e_traz_de_volta() {
        let base = std::env::temp_dir().join(format!("ignis-quadros-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        assert!(listar(&base).is_empty());
        salvar(&base, "q1", "{\"nome\":\"ação\"}").unwrap();
        salvar(&base, "q1", "{\"nome\":\"ação 2\"}").unwrap();
        assert_eq!(listar(&base).iter().map(|q| (q.id.as_str(), q.texto.as_str())).collect::<Vec<_>>(), [("q1", "{\"nome\":\"ação 2\"}")]);
        mover(&base, "q1", PASTA, EXCLUIDOS).unwrap();
        assert!(listar(&base).is_empty());
        mover(&base, "q1", EXCLUIDOS, PASTA).unwrap();
        assert_eq!(listar(&base).len(), 1);
        for ruim in ["", "../x", "a/b", ".x"] {
            assert!(salvar(&base, ruim, "{}").is_err(), "{ruim}");
        }
        let _ = fs::remove_dir_all(&base);
    }
}
