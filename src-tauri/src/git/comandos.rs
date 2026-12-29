//! O que a interface chama. Todos só leem, no repositório escolhido na tela.

use super::{historico, refs, resumo};
use crate::{repo_of, AppState};
use tauri::State;

#[tauri::command(async)]
pub fn git_resumo(state: State<AppState>) -> Result<resumo::Resumo, String> {
    resumo::ler(&repo_of(&state)?)
}

#[tauri::command(async)]
pub fn git_refs(state: State<AppState>) -> Result<refs::Refs, String> {
    refs::ler(&repo_of(&state)?)
}

#[tauri::command(async)]
pub fn git_historico(
    pular: Option<u32>,
    limite: Option<u32>,
    filtro: Option<Vec<String>>,
    state: State<AppState>,
) -> Result<historico::History, String> {
    historico::ler(&repo_of(&state)?, pular.unwrap_or(0), limite.unwrap_or(historico::PAGE), filtro.as_deref())
}
