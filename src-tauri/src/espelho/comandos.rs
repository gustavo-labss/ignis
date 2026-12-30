//! O que a tela chama. Formato em LEIA-ME.md.

use super::{restaurar::Restauro, Relatorio};
use crate::status_dir;
use std::collections::BTreeMap;
use std::path::PathBuf;

#[tauri::command(async)]
pub fn espelho_exportar(pasta: Option<String>, preferencias: Option<BTreeMap<String, String>>) -> Result<Relatorio, String> {
    let base = status_dir()?;
    let destino = match pasta.filter(|p| !p.is_empty()) {
        Some(p) => PathBuf::from(p),
        None => super::pasta_da_conta(&base)?,
    };
    super::exportar(&base, &destino, preferencias.as_ref())
}

#[tauri::command(async)]
pub fn espelho_liberar(arquivo: String, marca: String) -> Result<(), String> {
    super::liberar(&status_dir()?, &arquivo, &marca)
}

#[tauri::command(async)]
pub fn espelho_restaurar(pasta: String) -> Result<Restauro, String> {
    super::restaurar(&PathBuf::from(pasta), &status_dir()?)
}
