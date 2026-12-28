//! Nomes declarados no projeto (classes, funções, tipos), para o autocompletar do editor.

use crate::perfis::{self, Profile};
use crate::{is_ignored, root_of, texto, AppState};
use std::collections::BTreeSet;
use std::fs;
use std::path::Path;
use tauri::State;

const MAX_FILES: usize = 8000;
const MAX_FILE_BYTES: u64 = 512 * 1024;
const MAX_NAMES: usize = 20000;

/// Nomes declarados num texto. Não é um compilador: olha só a palavra seguinte à declaração.
fn declared(text: &str, words: &[String], out: &mut BTreeSet<String>) {
    let mut after = false;
    for word in text.split(|c: char| !(c.is_alphanumeric() || c == '_' || c == '$')).filter(|w| !w.is_empty()) {
        let keyword = words.iter().any(|w| w == word);
        if after && !keyword && word.len() > 2 && !word.starts_with(|c: char| c.is_numeric()) {
            out.insert(word.to_string());
        }
        after = keyword;
    }
}

fn walk(root: &Path, dir: &Path, profile: &Profile, left: &mut usize, out: &mut BTreeSet<String>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for e in entries.flatten() {
        if *left == 0 || out.len() >= MAX_NAMES {
            return;
        }
        let path = e.path();
        let Ok(kind) = e.file_type() else { continue };
        if e.file_name().to_string_lossy().starts_with('.') || is_ignored(root, &path) {
            continue;
        }
        if kind.is_dir() {
            walk(root, &path, profile, left, out);
        } else if path.extension().and_then(|x| x.to_str()).is_some_and(|x| profile.extensoes.iter().any(|e| e == x)) {
            *left -= 1;
            if e.metadata().is_ok_and(|m| m.len() <= MAX_FILE_BYTES) {
                if let Some((text, _)) = fs::read(&path).ok().and_then(|b| texto::decode(&b)) {
                    declared(&text, &profile.declara, out);
                }
            }
        }
    }
}

/// Nomes declarados nos arquivos da mesma linguagem de `ext`.
#[tauri::command(async)]
pub fn project_symbols(ext: String, state: State<AppState>) -> Result<Vec<String>, String> {
    let root = root_of(&state)?;
    let profiles = perfis::all();
    let Some(profile) = profiles.iter().find(|p| p.extensoes.contains(&ext)) else { return Ok(Vec::new()) };
    let mut out = BTreeSet::new();
    walk(&root, &root, profile, &mut { MAX_FILES }, &mut out);
    Ok(out.into_iter().collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn acha_os_nomes_declarados() {
        let mut out = BTreeSet::new();
        declared("public class ContaService : IConta { } export const useConta = 1; enum Tipo2 {} var classe = x; class 9a", &["class", "const", "enum"].map(String::from), &mut out);
        assert_eq!(out.into_iter().collect::<Vec<_>>(), ["ContaService", "Tipo2", "useConta"]);
    }
}
