//! A pasta de cada conta do Claude Code e o ambiente com que ele é aberto.
//!
//! Cada conta que não é a principal tem uma pasta só dela, passada em `CLAUDE_CONFIG_DIR`.
//! No Mac o login fica no Chaveiro, separado pelo caminho da pasta; no Windows, num arquivo
//! dentro dela. Em qualquer um dos dois, **o caminho não pode mudar depois de criado**.
//!
//! O que vale para todas as contas (as conversas, as skills, os agentes, as regras) é ligado
//! à pasta de sempre, `~/.claude`: no Mac e no Linux por symlink, no Windows por junção
//! (pastas) e cópia (arquivos). `projects` é o que faz a mesma conversa continuar depois de
//! trocar de conta, então é o único em que falhar é erro.

use crate::platform;
use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};

/// Diz ao Claude Code onde estão o login e os ajustes da conta.
pub const CONFIG_DIR: &str = "CLAUDE_CONFIG_DIR";
/// Conta em uso, lida pelos scripts que gravam o consumo (ver usage.rs).
pub const IGNIS_CONTA: &str = "IGNIS_CONTA";
/// Passam na frente do login: numa conta escolhida pelo usuário elas saem.
pub const PASSAM_NA_FRENTE: [&str; 3] = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN"];

/// O que as contas compartilham com `~/.claude`, e se é pasta.
const LIGADOS: [(&str, bool); 10] = [
    ("projects", true),
    ("skills", true),
    ("agents", true),
    ("commands", true),
    ("plugins", true),
    ("hooks", true),
    ("output-styles", true),
    ("rules", true),
    ("CLAUDE.md", false),
    ("settings.json", false),
];

/// O primeiro da lista, que não pode falhar: sem ele a conversa não continua ao trocar de conta.
const CONVERSAS: &str = LIGADOS[0].0;

/// Variáveis a pôr e a tirar do Claude Code para ele rodar numa conta.
#[derive(Debug, Default, PartialEq)]
pub struct Ambiente {
    pub por: Vec<(&'static str, OsString)>,
    pub tirar: Vec<&'static str>,
}

/// A pasta de sempre do Claude Code, a da conta principal.
pub fn claude_home() -> Result<PathBuf, String> {
    Ok(platform::home_dir().ok_or("Pasta pessoal não encontrada")?.join(".claude"))
}

/// O IGNIS foi aberto de dentro de um terminal que já estava noutra conta?
/// Nesse caso a conta principal precisa tirar o `CLAUDE_CONFIG_DIR` herdado.
fn herdou_conta() -> bool {
    std::env::var_os(IGNIS_CONTA).is_some_and(|v| !v.is_empty())
}

/// O ambiente de uma conta. `pasta` é `None` na principal.
///
/// Na principal nada muda, a não ser que o próprio IGNIS tenha herdado a pasta de outra conta.
/// Numa conta escolhida, as variáveis que passam na frente do login saem: senão o Claude Code
/// usaria a chave de API em vez da assinatura escolhida.
pub fn ambiente(id: &str, pasta: Option<&Path>, herdou: bool) -> Ambiente {
    let Some(pasta) = pasta else {
        let tirar = if herdou { vec![CONFIG_DIR, IGNIS_CONTA] } else { Vec::new() };
        return Ambiente { por: Vec::new(), tirar };
    };
    Ambiente {
        por: vec![(CONFIG_DIR, platform::plain(pasta).into_os_string()), (IGNIS_CONTA, id.into())],
        tirar: PASSAM_NA_FRENTE.to_vec(),
    }
}

/// O mesmo, já com a pasta desta conta neste computador.
pub fn ambiente_da_conta(id: &str, pasta: Option<&Path>) -> Ambiente {
    ambiente(id, pasta, herdou_conta())
}

/// Liga o nome da pasta da conta ao mesmo nome em `~/.claude`. Já existindo, não mexe.
fn ligar(link: &Path, alvo: &Path, pasta: bool) -> Result<(), String> {
    if fs::symlink_metadata(link).is_ok() {
        return Ok(());
    }
    let erro = |e: std::io::Error| format!("Não consegui ligar {}: {e}", platform::shown(link));
    #[cfg(not(windows))]
    {
        let _ = pasta;
        return std::os::unix::fs::symlink(alvo, link).map_err(erro);
    }
    #[cfg(windows)]
    {
        // Junção (`mklink /J`) só vale para pasta, e link de arquivo pede permissão de administrador:
        // os dois arquivos (CLAUDE.md e settings.json) são copiados na criação da conta.
        if !pasta {
            return fs::copy(alvo, link).map(|_| ()).map_err(erro);
        }
        // Os caminhos vão por variável de ambiente: espaço e & num caminho quebrariam a linha do cmd.
        use std::os::windows::process::CommandExt;
        let saida = platform::background("cmd.exe")
            .args(["/d", "/c"])
            .raw_arg("mklink /J \"%IGNIS_LIGACAO%\" \"%IGNIS_ALVO%\"")
            .env("IGNIS_LIGACAO", link)
            .env("IGNIS_ALVO", alvo)
            .output()
            .map_err(erro)?;
        if saida.status.success() {
            return Ok(());
        }
        let detalhe = String::from_utf8_lossy(&saida.stderr).trim().to_string();
        return Err(format!("Não consegui ligar {}: {detalhe}", platform::shown(link)));
    }
}

/// Deixa a pasta da conta pronta para uso: cria o que falta e liga o que é de todas as contas.
/// Roda antes de cada uso, e só faz o que ainda não existe.
pub fn preparar(destino: &Path, origem: &Path) -> Result<(), String> {
    fs::create_dir_all(destino).map_err(|e| format!("Não consegui criar {}: {e}", platform::shown(destino)))?;
    for (nome, eh_pasta) in LIGADOS {
        let alvo = origem.join(nome);
        if nome == CONVERSAS && !alvo.is_dir() {
            fs::create_dir_all(&alvo).map_err(|e| format!("Não consegui criar {}: {e}", platform::shown(&alvo)))?;
        }
        if !alvo.exists() {
            continue;
        }
        let r = ligar(&destino.join(nome), &alvo, eh_pasta);
        // Só as conversas são obrigatórias: sem elas, trocar de conta perderia a conversa em andamento.
        if nome == CONVERSAS {
            r?;
        } else if let Err(e) = r {
            eprintln!("{e}");
        }
    }
    criar_claude_json(destino, &origem.with_file_name(".claude.json"))
}

/// O `.claude.json` da pasta nova, só na criação: diz que a apresentação já foi vista e leva os
/// servidores MCP que a pessoa configurou. Eles podem ter segredo dentro, então o arquivo nasce
/// só para o dono e o conteúdo nunca é escrito em mensagem nem em log.
fn criar_claude_json(destino: &Path, origem: &Path) -> Result<(), String> {
    let arquivo = destino.join(".claude.json");
    if arquivo.exists() {
        return Ok(());
    }
    let mcp = fs::read_to_string(origem)
        .ok()
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .and_then(|v| v.get("mcpServers").cloned())
        .unwrap_or_else(|| serde_json::json!({}));
    let conteudo = serde_json::json!({ "hasCompletedOnboarding": true, "mcpServers": mcp }).to_string();
    let tmp = destino.join(".claude.json.tmp");
    fs::write(&tmp, conteudo).map_err(|e| format!("Não consegui criar os ajustes da conta: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600)).map_err(|e| e.to_string())?;
    }
    fs::rename(&tmp, &arquivo).map_err(|e| format!("Não consegui criar os ajustes da conta: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rascunho(nome: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ignis-contas-{nome}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn a_principal_nao_mexe_em_nada_e_a_escolhida_tira_o_que_passa_na_frente() {
        assert_eq!(ambiente("principal", None, false), Ambiente::default());
        // O IGNIS aberto de dentro de um terminal de outra conta: a principal precisa se livrar dela.
        assert_eq!(ambiente("principal", None, true).tirar, [CONFIG_DIR, IGNIS_CONTA]);
        let pasta = std::env::temp_dir().join("c2");
        let a = ambiente("c2", Some(&pasta), false);
        assert_eq!(a.por[0].0, CONFIG_DIR);
        assert_eq!(a.por[0].1, platform::plain(&pasta).into_os_string());
        assert_eq!(a.por[1], (IGNIS_CONTA, OsString::from("c2")));
        assert_eq!(a.tirar, PASSAM_NA_FRENTE);
    }

    #[test]
    fn a_pasta_nova_compartilha_as_conversas_e_nasce_com_os_ajustes() {
        let base = rascunho("preparar");
        let (origem, destino) = (base.join("claude"), base.join("contas-claude/c2"));
        fs::create_dir_all(origem.join("skills")).unwrap();
        fs::write(origem.join("CLAUDE.md"), "regras").unwrap();
        fs::write(base.join(".claude.json"), r#"{"mcpServers":{"x":{"command":"segredo"}},"outra":1}"#).unwrap();

        preparar(&destino, &origem).unwrap();
        // A pasta das conversas é criada na origem quando falta: é o que liga as duas contas.
        assert!(origem.join("projects").is_dir());
        assert!(destino.join("projects").exists() && destino.join("skills").exists());
        assert_eq!(fs::read_to_string(destino.join("CLAUDE.md")).unwrap(), "regras");
        // O que não existe na origem não vira ligação quebrada.
        assert!(fs::symlink_metadata(destino.join("agents")).is_err());

        let ajustes: serde_json::Value = serde_json::from_str(&fs::read_to_string(destino.join(".claude.json")).unwrap()).unwrap();
        assert_eq!(ajustes["hasCompletedOnboarding"], true);
        assert_eq!(ajustes["mcpServers"]["x"]["command"], "segredo");
        assert!(ajustes.get("outra").is_none(), "só os servidores MCP vêm junto");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(destino.join(".claude.json")).unwrap().permissions().mode() & 0o777, 0o600);
        }

        // Preparar de novo não mexe no que já está lá.
        fs::write(destino.join(".claude.json"), "{\"meu\":1}").unwrap();
        preparar(&destino, &origem).unwrap();
        assert_eq!(fs::read_to_string(destino.join(".claude.json")).unwrap(), "{\"meu\":1}");
        let _ = fs::remove_dir_all(&base);
    }

    /// Sem `~/.claude.json` (instalação nova), a pasta ainda nasce pronta para usar.
    #[test]
    fn sem_ajustes_na_origem_a_conta_ainda_nasce() {
        let base = rascunho("sem-ajustes");
        let (origem, destino) = (base.join("claude"), base.join("c3"));
        fs::create_dir_all(&origem).unwrap();
        preparar(&destino, &origem).unwrap();
        let ajustes: serde_json::Value = serde_json::from_str(&fs::read_to_string(destino.join(".claude.json")).unwrap()).unwrap();
        assert_eq!((ajustes["hasCompletedOnboarding"].as_bool(), ajustes["mcpServers"].as_object().map(|m| m.len())), (Some(true), Some(0)));
        let _ = fs::remove_dir_all(&base);
    }
}
