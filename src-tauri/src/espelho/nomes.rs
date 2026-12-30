//! Nome de arquivo ou pasta que serve no Windows e no Mac.

use crate::arquivos_md::safe_name;

/// Curto, para o caminho inteiro não passar do limite do Windows.
const MAXIMO: usize = 60;

pub fn limpo(nome: &str) -> String {
    let trocado: String = nome.chars().map(|c| if c.is_control() || "\\/:*?\"<>|".contains(c) { '-' } else { c }).collect();
    let junto = trocado.split_whitespace().collect::<Vec<_>>().join(" ");
    let aparar = |s: &str| s.trim_matches(['.', ' ']).to_string();
    let curto = aparar(&aparar(&junto).chars().take(MAXIMO).collect::<String>());
    match curto {
        c if c.is_empty() => "sem-nome".into(),
        c if !safe_name(&c) || c.eq_ignore_ascii_case(".git") => format!("_{c}"),
        c => c,
    }
}
