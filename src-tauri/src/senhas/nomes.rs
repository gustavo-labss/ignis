//! Que nome uma senha pode ter: o da variável de ambiente em que ela vai chegar.

/// Variáveis que o sistema, os programas de linha de comando ou o Claude Code já usam: uma senha com
/// esse nome mudaria o que é rodado.
const RESERVADOS: &[&str] = &[
    "PATH", "PATHEXT", "HOME", "USER", "USERNAME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "PROGRAMDATA", "PROGRAMFILES", "SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "COMSPEC", "TEMP", "TMP", "TMPDIR", "SHELL", "TERM", "PWD",
    "IFS", "ENV", "BASH_ENV", "PROMPT_COMMAND", "PSMODULEPATH", "NODE_OPTIONS", "NODE_PATH", "PYTHONPATH", "PYTHONSTARTUP", "PERL5OPT", "RUBYOPT", "JAVA_TOOL_OPTIONS", "GH_TOKEN", "GITHUB_TOKEN", "MCP_TIMEOUT",
];
const PREFIXOS: &[&str] = &["GIT_", "CLAUDE_", "ANTHROPIC_", "IGNIS_", "LD_", "DYLD_", "NPM_CONFIG_"];

pub fn conferir(nome: &str) -> Result<(), String> {
    let formato = nome.len() <= 64
        && nome.starts_with(|c: char| c.is_ascii_uppercase())
        && nome.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_');
    if !formato {
        return Err("Use no nome só letras maiúsculas sem acento, números e _, começando por letra (até 64).".into());
    }
    if RESERVADOS.contains(&nome) || PREFIXOS.iter().any(|p| nome.starts_with(p)) {
        return Err(format!("{nome} já é usado pelo sistema ou pelas ferramentas. Escolha outro nome."));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn so_nome_de_variavel_livre() {
        for bom in ["BANCO_SENHA", "API2", "X"] {
            assert!(conferir(bom).is_ok(), "{bom}");
        }
        for ruim in ["", "senha", "2FA", "_X", "COM ESPACO", "AÇÃO", "A-B", "A=B", "PATH", "GH_TOKEN", "GIT_X", "ANTHROPIC_API_KEY", "LD_PRELOAD", &"A".repeat(65)] {
            assert!(conferir(ruim).is_err(), "{ruim}");
        }
    }
}
