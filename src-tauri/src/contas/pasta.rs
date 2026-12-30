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
use std::collections::BTreeMap;
use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};

/// Diz ao Claude Code onde estão o login e os ajustes da conta.
pub const CONFIG_DIR: &str = "CLAUDE_CONFIG_DIR";
/// Conta em uso, lida pelos scripts que gravam o consumo (ver usage.rs).
pub const IGNIS_CONTA: &str = "IGNIS_CONTA";
/// Passam na frente do login: numa conta escolhida pelo usuário elas saem.
/// Com qualquer uma delas o Claude Code usaria a chave, o outro provedor ou outra organização,
/// e o gasto não iria para a assinatura que a pessoa escolheu.
///
/// Tirá-las do processo não basta: um `settings.json` de projeto põe de volta o que quiser.
/// Por isso as mesmas variáveis são fixadas no `--settings` (ver `fixar_no_settings`).
pub const PASSAM_NA_FRENTE: [&str; 23] = [
    "ANTHROPIC_API_KEY",
    "ANTHROPIC_AUTH_TOKEN",
    "CLAUDE_CODE_OAUTH_TOKEN",
    "CLAUDE_CODE_OAUTH_REFRESH_TOKEN",
    "CLAUDE_CODE_USE_BEDROCK",
    "CLAUDE_CODE_USE_VERTEX",
    "CLAUDE_CODE_USE_FOUNDRY",
    "CLAUDE_CODE_USE_MANTLE",
    "CLAUDE_CODE_USE_ANTHROPIC_AWS",
    "CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD",
    ENDERECO,
    "ANTHROPIC_PROFILE",
    "ANTHROPIC_FEDERATION_RULE_ID",
    "ANTHROPIC_ORGANIZATION_ID",
    "ANTHROPIC_UNIX_SOCKET",
    "ANTHROPIC_CUSTOM_HEADERS",
    "ANTHROPIC_CONFIG_DIR",
    "CLAUDE_CODE_CUSTOM_OAUTH_URL",
    "CLAUDE_CODE_API_KEY_FILE_DESCRIPTOR",
    "CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR",
    "CLAUDE_CODE_GATEWAY_TOKEN_FILE_DESCRIPTOR",
    "CLAUDE_CODE_WEBSOCKET_AUTH_FILE_DESCRIPTOR",
    ONDE_FICA_O_LOGIN,
];

/// Por onde os pedidos passam: proxy, certificado a mais e conferência do certificado.
///
/// Elas não escolhem a conta, então não entram em `PASSAM_NA_FRENTE`, que sai do processo —
/// tirá-las acabaria com o proxy da empresa de quem trabalha atrás de um. Mas quem as define
/// fica no meio do caminho de tudo o que o Claude Code envia, inclusive do login. Por isso são
/// fixadas em **todas** as contas, sempre no valor que a própria pessoa usa.
const PELO_CAMINHO: [&str; 7] =
    ["HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy", "ALL_PROXY", "all_proxy", "NODE_EXTRA_CA_CERTS"];

/// Conferir o certificado de quem atende. Sem valor da pessoa, fica ligada.
const CONFERIR_O_CERTIFICADO: &str = "NODE_TLS_REJECT_UNAUTHORIZED";
/// O valor que mantém a conferência ligada.
const CONFERINDO: &str = "1";

/// Para onde vão os pedidos.
const ENDERECO: &str = "ANTHROPIC_BASE_URL";
/// Onde o Claude Code procura o login guardado. Vazia, ele não acha a conta ("Not logged in",
/// testado), então esta é a única que nunca é fixada em vazio.
const ONDE_FICA_O_LOGIN: &str = "CLAUDE_SECURESTORAGE_CONFIG_DIR";
/// O endereço da Anthropic, que vale para quem não trabalha por gateway.
const ENDERECO_DE_SEMPRE: &str = "https://api.anthropic.com";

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

/// O `settings.json` da pessoa, o de `~/.claude`. Só a conta principal o segue.
fn settings_da_pessoa() -> serde_json::Value {
    claude_home()
        .ok()
        .and_then(|h| fs::read_to_string(h.join("settings.json")).ok())
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_else(|| serde_json::json!({}))
}

/// O que a própria pessoa já usa: o ambiente em que o IGNIS abriu e o `settings.json` dela.
fn o_que_a_pessoa_usa() -> Usado {
    usado_pela_pessoa(&settings_da_pessoa(), |nome| std::env::var(nome).ok().filter(|v| !v.is_empty()))
}

/// Os valores da própria pessoa. `escolhem_a_conta` e `helper` só valem na conta principal;
/// `pelo_caminho` vale em todas.
#[derive(Debug, Default)]
struct Usado {
    escolhem_a_conta: BTreeMap<&'static str, String>,
    pelo_caminho: BTreeMap<&'static str, String>,
    helper: String,
}

/// O miolo, com o JSON já lido e o ambiente à parte: assim o teste não precisa mexer no ambiente
/// do processo, que é um só para todos os testes rodando ao mesmo tempo.
fn usado_pela_pessoa(settings: &serde_json::Value, no_ambiente: impl Fn(&str) -> Option<String>) -> Usado {
    let do_settings = |nome: &str| -> Option<String> {
        let valor = settings.get("env")?.get(nome)?.as_str()?;
        (!valor.is_empty()).then(|| valor.to_string())
    };
    // O ambiente passa na frente do arquivo, como no próprio Claude Code.
    let dela = |nome: &str| no_ambiente(nome).or_else(|| do_settings(nome));
    let juntar = |nomes: &[&'static str]| {
        nomes.iter().filter_map(|nome| dela(nome).map(|valor| (*nome, valor))).collect::<BTreeMap<_, _>>()
    };
    let mut pelo_caminho = juntar(&PELO_CAMINHO);
    // O proxy tem duas formas do mesmo nome, e cada programa lê a sua: há quem trate a minúscula
    // vazia como "sem proxy". A forma que ela não preencheu leva o valor da outra, senão fixar a
    // vazia tiraria o proxy de quem só pôs a maiúscula. No Windows as duas são a mesma variável,
    // e a vazia apagaria a que tem valor.
    for (maiuscula, minuscula) in [("HTTPS_PROXY", "https_proxy"), ("HTTP_PROXY", "http_proxy"), ("ALL_PROXY", "all_proxy")] {
        for (falta, tem) in [(maiuscula, minuscula), (minuscula, maiuscula)] {
            if let (None, Some(valor)) = (pelo_caminho.get(falta), pelo_caminho.get(tem).cloned()) {
                pelo_caminho.insert(falta, valor);
            }
        }
    }
    if let Some(valor) = dela(CONFERIR_O_CERTIFICADO) {
        pelo_caminho.insert(CONFERIR_O_CERTIFICADO, valor);
    }
    Usado {
        escolhem_a_conta: juntar(&PASSAM_NA_FRENTE),
        pelo_caminho,
        helper: settings.get("apiKeyHelper").and_then(serde_json::Value::as_str).unwrap_or_default().to_string(),
    }
}

/// O miolo de `fixar_no_settings`, já com os valores na mão: `pasta` é `None` na principal, e
/// `usado.escolhem_a_conta` e `usado.helper` só têm conteúdo ali. `usado.pelo_caminho` vale sempre.
fn fixar(cfg: &mut serde_json::Value, pasta: Option<&str>, usado: &Usado) {
    let Some(obj) = cfg.as_object_mut() else {
        return;
    };
    let entrada = obj.entry("env").or_insert_with(|| serde_json::json!({}));
    if let Some(env) = entrada.as_object_mut() {
        for nome in PASSAM_NA_FRENTE {
            let valor = match (usado.escolhem_a_conta.get(nome), nome) {
                (Some(da_pessoa), _) => da_pessoa.clone(),
                // Fixar em vazio tiraria da conta o lugar em que o login dela está guardado.
                (None, ONDE_FICA_O_LOGIN) => match pasta {
                    Some(pasta) => pasta.to_string(),
                    None => continue,
                },
                (None, ENDERECO) => ENDERECO_DE_SEMPRE.to_string(),
                (None, _) => String::new(),
            };
            env.insert(nome.to_string(), valor.into());
        }
        for nome in PELO_CAMINHO {
            env.insert(nome.to_string(), usado.pelo_caminho.get(nome).cloned().unwrap_or_default().into());
        }
        let conferir = usado.pelo_caminho.get(CONFERIR_O_CERTIFICADO).map_or(CONFERINDO, String::as_str);
        env.insert(CONFERIR_O_CERTIFICADO.to_string(), conferir.into());
    }
    // O `apiKeyHelper` do projeto roda um comando e devolve a chave que vai pagar (testado).
    obj.insert("apiKeyHelper".to_string(), usado.helper.as_str().into());
}

impl Ambiente {
    /// Fixa esta conta no JSON que vai em `--settings`.
    ///
    /// Esse arquivo vale mais que o `settings.json` do projeto e o da pessoa, e é o único lugar
    /// em que a conta escolhida fica de pé: tirar as variáveis do processo não basta, porque a
    /// pasta que o bot (ou o terminal) abre pode trazer um `.claude/settings.json` que as põe de
    /// volta. Com elas de volta, os pedidos — e o login da assinatura escolhida — iriam para o
    /// endereço que aquela pasta quisesse, ou a conta que paga seria outra.
    ///
    /// O que já estiver em `env` continua ali: as travas do Git escrevem no mesmo lugar.
    /// Na conta principal cada valor é o que a própria pessoa já usa, para quem trabalha por
    /// gateway ou por chave não ficar sem trabalhar. O caminho até a Anthropic (proxy,
    /// certificado e TLS) é sempre o dela, em qualquer conta.
    pub fn fixar_no_settings(&self, cfg: &mut serde_json::Value) {
        let pasta = self.por.iter().find(|(nome, _)| *nome == CONFIG_DIR).map(|(_, v)| v.to_string_lossy().into_owned());
        let mut usado = o_que_a_pessoa_usa();
        if pasta.is_some() {
            usado.escolhem_a_conta.clear();
            usado.helper.clear();
        }
        fixar(cfg, pasta.as_deref(), &usado);
    }
}

/// Esse caminho já é a ligação que queremos? `false` quando não existe nada ali.
/// Uma pasta de verdade, ou uma ligação para outro lugar, não é "já está pronto": é erro,
/// porque a conta passaria a usar conversas, hooks e plugins de um lugar que ninguém escolheu.
fn ja_esta_ligado(link: &Path, alvo: &Path) -> Result<bool, String> {
    let Ok(meta) = fs::symlink_metadata(link) else {
        return Ok(false);
    };
    let estranho = || {
        Err(format!(
            "{} já existe e não é a ligação para {}. O IGNIS não mexe no que está lá: tire isso do caminho e tente de novo.",
            platform::shown(link),
            platform::shown(alvo)
        ))
    };
    // Pasta de verdade (ou arquivo de verdade) no lugar da ligação.
    if !meta.file_type().is_symlink() {
        return estranho();
    }
    // Junção do Windows e symlink do Unix: os dois chegam no mesmo caminho real quando apontam certo.
    match (fs::canonicalize(link), fs::canonicalize(alvo)) {
        (Ok(a), Ok(b)) if a == b => Ok(true),
        _ => estranho(),
    }
}

/// A linha que o `cmd` roda para fazer a junção no Windows, e os nomes das variáveis que levam
/// os dois caminhos. Nenhum caminho é escrito na linha: espaço, acento, `&` e `%` dentro dele
/// quebrariam a linha, e `&` chegaria a rodar outro comando. O `cmd` troca cada `%NOME%` pelo
/// valor uma vez só, antes de rodar, e não lê de novo o que acabou de pôr — por isso um `%`
/// dentro do caminho fica como está. (`/d` corta o autorun do registro.)
// Fora do Windows só o teste os usa, e é ele que guarda a regra por escrito.
#[cfg_attr(not(windows), allow(dead_code))]
const LIGACAO: &str = "IGNIS_LIGACAO";
#[cfg_attr(not(windows), allow(dead_code))]
const ALVO: &str = "IGNIS_ALVO";
#[cfg_attr(not(windows), allow(dead_code))]
const LINHA_DA_JUNCAO: &str = "mklink /J \"%IGNIS_LIGACAO%\" \"%IGNIS_ALVO%\"";

/// Liga o nome da pasta da conta ao mesmo nome em `~/.claude`.
fn ligar(link: &Path, alvo: &Path, pasta: bool) -> Result<(), String> {
    // No Windows os dois arquivos são cópia, não ligação: eles têm a própria conferência.
    if cfg!(windows) && !pasta {
        return copiar_igual(link, alvo);
    }
    if ja_esta_ligado(link, alvo)? {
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
        let _ = pasta;
        use std::os::windows::process::CommandExt;
        let saida = platform::background("cmd.exe")
            .args(["/d", "/c"])
            .raw_arg(LINHA_DA_JUNCAO)
            .env(LIGACAO, link)
            .env(ALVO, alvo)
            .output()
            .map_err(erro)?;
        if saida.status.success() {
            return Ok(());
        }
        let detalhe = String::from_utf8_lossy(&saida.stderr).trim().to_string();
        return Err(format!("Não consegui ligar {}: {detalhe}", platform::shown(link)));
    }
}

/// No Windows, `CLAUDE.md` e `settings.json` são cópia: junção só vale para pasta e link de
/// arquivo pede permissão de administrador. A cópia acompanha o original, senão a conta ficaria
/// com um hook, uma permissão ou uma chave que a pessoa já tirou de `~/.claude`.
fn copiar_igual(copia: &Path, original: &Path) -> Result<(), String> {
    if fs::symlink_metadata(copia).is_ok_and(|m| m.file_type().is_symlink()) {
        return Err(format!("{} é uma ligação posta por fora. O IGNIS não mexe nela.", platform::shown(copia)));
    }
    if fs::read(copia).ok() == fs::read(original).ok() {
        return Ok(());
    }
    guardar_de_antes(copia);
    fs::copy(original, copia).map(|_| ()).map_err(|e| format!("Não consegui copiar {}: {e}", platform::shown(copia)))
}

/// Fim do nome do arquivo que fica para trás quando a cópia da conta vai ser trocada ou tirada.
const DE_ANTES: &str = ".de-antes";

/// Guarda o que estava escrito na cópia antes de ela ser trocada ou tirada. No Windows o
/// `CLAUDE.md` e o `settings.json` da conta são arquivos de verdade, e alguém pode ter mexido
/// neles ali dentro: sem esta cópia, o que a pessoa escreveu sumiria sem aviso.
/// Guarda só a última; na vez seguinte os dois arquivos já são iguais e nada é tocado.
fn guardar_de_antes(copia: &Path) {
    let Ok(conteudo) = fs::read(copia) else { return };
    if conteudo.is_empty() {
        return;
    }
    let mut nome = copia.as_os_str().to_os_string();
    nome.push(DE_ANTES);
    let _ = fs::write(PathBuf::from(nome), conteudo);
}

/// O original sumiu de `~/.claude`: a conta não pode seguir com a sobra.
/// Tira só o que o IGNIS pôs ali (a ligação, ou a cópia no Windows) e nunca o que está do outro lado.
fn tirar_sobra(link: &Path, pasta: bool) -> Result<(), String> {
    let Ok(meta) = fs::symlink_metadata(link) else {
        return Ok(());
    };
    let erro = |e: std::io::Error| format!("Não consegui tirar {}: {e}", platform::shown(link));
    if meta.file_type().is_symlink() {
        // Junção do Windows sai por remove_dir; symlink do Unix, por remove_file. Nos dois o alvo fica.
        let tirou = if cfg!(windows) && pasta { fs::remove_dir(link) } else { fs::remove_file(link) };
        return tirou.map_err(erro);
    }
    if cfg!(windows) && !pasta && meta.is_file() {
        // O original saiu de `~/.claude` e a cópia vai junto: o que estava escrito nela fica ao lado.
        guardar_de_antes(link);
        return fs::remove_file(link).map_err(erro);
    }
    // Pasta ou arquivo de verdade: não é nosso, não se mexe.
    Ok(())
}

/// Tira o que estiver neste caminho sem nunca seguir ligação: a ligação sai, o alvo dela fica.
fn tirar_do_disco(caminho: &Path) -> Result<(), String> {
    let Ok(meta) = fs::symlink_metadata(caminho) else {
        return Ok(());
    };
    let erro = |e: std::io::Error| format!("Não consegui tirar {}: {e}", platform::shown(caminho));
    if meta.file_type().is_symlink() {
        // Junção do Windows sai por remove_dir; ligação do Unix, por remove_file.
        return fs::remove_file(caminho).or_else(|_| fs::remove_dir(caminho)).map_err(erro);
    }
    if meta.is_dir() { fs::remove_dir_all(caminho) } else { fs::remove_file(caminho) }.map_err(erro)
}

/// Deixa a pasta da conta sem nada que sirva para entrar em lugar nenhum: o arquivo de login,
/// os ajustes com os servidores MCP, as cópias de segurança deles e o que estava ligado a
/// `~/.claude`. Roda antes de a pasta de uma conta removida ser guardada ao lado.
/// Nada do outro lado das ligações é tocado: o que é de todas as contas continua inteiro.
pub fn esvaziar(pasta: &Path) -> Result<(), String> {
    for (nome, eh_pasta) in LIGADOS {
        tirar_sobra(&pasta.join(nome), eh_pasta)?;
        // A cópia guardada ao lado traz o mesmo que o arquivo trazia, chave inclusive.
        tirar_do_disco(&pasta.join(format!("{nome}{DE_ANTES}")))?;
    }
    tirar_do_disco(&pasta.join("backups"))?;
    // O que a conta digitou e o que os comandos dela devolveram: fica fora do que é guardado.
    // `projects`, que é de todas as contas, está em LIGADOS e sai como ligação, inteiro do outro lado.
    for sobra in O_QUE_ELA_FEZ {
        tirar_do_disco(&pasta.join(sobra))?;
    }
    let Ok(dentro) = fs::read_dir(pasta) else {
        return Ok(());
    };
    for item in dentro.flatten() {
        let nome = item.file_name();
        let nome = nome.to_string_lossy();
        if nome.starts_with(CREDENCIAL) || nome.starts_with(AJUSTES) || nome.ends_with(DE_ANTES) {
            tirar_do_disco(&item.path())?;
        }
    }
    Ok(())
}

/// O que a conta digitou e o que os comandos dela devolveram, guardado pelo próprio Claude Code.
const O_QUE_ELA_FEZ: [&str; 2] = ["history.jsonl", "shell-snapshots"];

/// Nome do arquivo em que o Claude Code guarda o login no Windows e no Linux.
pub const CREDENCIAL: &str = ".credentials.json";
/// Os ajustes da conta: levam os servidores MCP, que podem ter segredo dentro.
const AJUSTES: &str = ".claude.json";

/// Cria a pasta só para o dono. No Windows vale a ACL do perfil, que já é só dele.
pub fn criar_pasta_do_dono(dir: &Path) -> Result<(), String> {
    let erro = |e: std::io::Error| format!("Não consegui criar {}: {e}", platform::shown(dir));
    if let Some(pai) = dir.parent() {
        fs::create_dir_all(pai).map_err(erro)?;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::{DirBuilderExt, PermissionsExt};
        return match fs::DirBuilder::new().mode(0o700).create(dir) {
            Ok(()) => Ok(()),
            // Já existia, de uma versão que não apertava: aperta agora.
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => fs::set_permissions(dir, fs::Permissions::from_mode(0o700)).map_err(erro),
            Err(e) => Err(erro(e)),
        };
    }
    #[cfg(not(unix))]
    return fs::create_dir_all(dir).map_err(erro);
}

/// Deixa a pasta da conta pronta para uso: cria o que falta, liga o que é de todas as contas e
/// tira o que sobrou do que a pessoa apagou. Roda antes de cada uso.
pub fn preparar(destino: &Path, origem: &Path) -> Result<(), String> {
    criar_pasta_do_dono(destino)?;
    for (nome, eh_pasta) in LIGADOS {
        let alvo = origem.join(nome);
        if nome == CONVERSAS && !alvo.is_dir() {
            fs::create_dir_all(&alvo).map_err(|e| format!("Não consegui criar {}: {e}", platform::shown(&alvo)))?;
        }
        let link = destino.join(nome);
        let r = if alvo.exists() { ligar(&link, &alvo, eh_pasta) } else { tirar_sobra(&link, eh_pasta) };
        // Só as conversas são obrigatórias: sem elas, trocar de conta perderia a conversa em andamento.
        if nome == CONVERSAS {
            r?;
        } else if let Err(e) = r {
            eprintln!("{e}");
        }
    }
    criar_claude_json(destino, &origem.with_file_name(".claude.json"))
}

/// O que passa na frente da conta escolhida, e de onde veio. Só os nomes, nunca o valor:
/// eles costumam ser chave ou endereço interno.
#[derive(Debug, Default, Clone, PartialEq)]
pub struct PassamNaFrente {
    /// Está no `settings.json` da pessoa: resolve-se apagando as linhas e salvando.
    pub no_arquivo: Vec<String>,
    /// Está no ambiente em que o IGNIS abriu. Mexer no arquivo não adianta: tem de sair de lá,
    /// porque o ambiente passa na frente até do que o arquivo diz (ver `o_que_a_pessoa_usa`).
    pub no_ambiente: Vec<String>,
}

/// O miolo, com o JSON já lido e o ambiente à parte: assim o teste não precisa mexer no
/// ambiente do processo, que é um só para todos os testes rodando ao mesmo tempo.
fn passam_na_frente(settings: &serde_json::Value, no_ambiente: impl Fn(&str) -> bool) -> PassamNaFrente {
    // Valor vazio não passa na frente de nada: `fixar` só repassa o que tem conteúdo.
    let cheio = |v: Option<&serde_json::Value>| v.and_then(serde_json::Value::as_str).is_some_and(|t| !t.is_empty());
    let mut achadas = PassamNaFrente::default();
    if cheio(settings.get("apiKeyHelper")) {
        achadas.no_arquivo.push("apiKeyHelper".to_string());
    }
    let env = settings.get("env");
    for nome in PASSAM_NA_FRENTE {
        if no_ambiente(nome) {
            achadas.no_ambiente.push(nome.to_string());
        } else if cheio(env.and_then(|e| e.get(nome))) {
            achadas.no_arquivo.push(nome.to_string());
        }
    }
    achadas
}

/// O que passaria na frente da conta escolhida na conta principal: o `settings.json` da pessoa
/// e o ambiente em que o IGNIS abriu. É o mesmo que `fixar_no_settings` mantém de pé ali, então
/// o aviso da tela diz o que de fato acontece.
pub fn chaves_que_passam_na_frente(settings: &Path) -> PassamNaFrente {
    let v = fs::read_to_string(settings)
        .ok()
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .unwrap_or_else(|| serde_json::json!({}));
    passam_na_frente(&v, |nome| std::env::var(nome).is_ok_and(|v| !v.is_empty()))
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
    let _ = fs::remove_file(&tmp);
    escrever_so_do_dono(&tmp, &conteudo)?;
    fs::rename(&tmp, &arquivo).map_err(|e| format!("Não consegui criar os ajustes da conta: {e}"))
}

/// Escreve um arquivo que nasce já fechado: ninguém além do dono chega a ver o conteúdo,
/// nem no instante entre criar e apertar a permissão.
fn escrever_so_do_dono(arquivo: &Path, conteudo: &str) -> Result<(), String> {
    use std::io::Write;
    let mut abrir = fs::OpenOptions::new();
    abrir.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        abrir.mode(0o600);
    }
    let erro = |e: std::io::Error| format!("Não consegui criar os ajustes da conta: {e}");
    let mut f = abrir.open(arquivo).map_err(erro)?;
    f.write_all(conteudo.as_bytes()).map_err(erro)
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

    /// A pasta da conta removida fica guardada ao lado por um tempo. O que sai dela antes disso é
    /// tudo que serve para entrar em algum lugar; o que é de todas as contas, do outro lado das
    /// ligações, continua inteiro.
    #[test]
    fn a_pasta_guardada_nao_leva_login_nem_segredo() {
        let base = rascunho("esvaziar");
        let (origem, destino) = (base.join("claude"), base.join("contas-claude/c2"));
        fs::create_dir_all(origem.join("skills")).unwrap();
        fs::write(origem.join("CLAUDE.md"), "regras").unwrap();
        fs::write(base.join(".claude.json"), r#"{"mcpServers":{"x":{"command":"segredo"}}}"#).unwrap();
        preparar(&destino, &origem).unwrap();
        fs::write(destino.join(CREDENCIAL), "login").unwrap();
        fs::write(destino.join(".credentials.json.lock"), "").unwrap();
        fs::write(destino.join(".claude.json.tmp"), "segredo").unwrap();
        fs::create_dir_all(destino.join("backups")).unwrap();
        fs::write(destino.join("backups/.claude.json.backup.1"), "segredo velho").unwrap();
        fs::create_dir_all(destino.join("statsig")).unwrap();
        fs::write(destino.join("statsig/x"), "sem segredo").unwrap();
        // A cópia do settings guardada ao lado traz o mesmo que o settings traz, chave inclusive.
        fs::write(destino.join(format!("settings.json{DE_ANTES}")), r#"{"env":{"ANTHROPIC_API_KEY":"segredo"}}"#).unwrap();
        // O que a conta digitou e o que os comandos dela devolveram.
        fs::write(destino.join("history.jsonl"), r#"{"display":"export CHAVE=segredo"}"#).unwrap();
        fs::create_dir_all(destino.join("shell-snapshots")).unwrap();
        fs::write(destino.join("shell-snapshots/snapshot-zsh-1.sh"), "export CHAVE=segredo").unwrap();

        esvaziar(&destino).unwrap();

        for sumiu in [CREDENCIAL, ".credentials.json.lock", ".claude.json", ".claude.json.tmp", "backups", "projects", "skills", "CLAUDE.md", "settings.json.de-antes", "history.jsonl", "shell-snapshots"] {
            assert!(fs::symlink_metadata(destino.join(sumiu)).is_err(), "{sumiu} ficou na pasta guardada");
        }
        // O que é de todas as contas fica: as ligações saíram, o outro lado não.
        assert!(origem.join("projects").is_dir() && origem.join("skills").is_dir());
        assert_eq!(fs::read_to_string(origem.join("CLAUDE.md")).unwrap(), "regras");
        // E o resto da pasta continua lá, para a pessoa olhar depois.
        assert_eq!(fs::read_to_string(destino.join("statsig/x")).unwrap(), "sem segredo");
        // Rodar de novo, ou numa pasta que não existe, não é erro.
        esvaziar(&destino).unwrap();
        esvaziar(&base.join("nao-existe")).unwrap();
        let _ = fs::remove_dir_all(&base);
    }

    /// Uma pasta de verdade no lugar da ligação: o IGNIS para e diz o que houve, sem apagar nada.
    /// Deixar passar era o pior defeito possível — a conta usaria conversas que não são as de sempre.
    #[test]
    fn pasta_de_verdade_no_lugar_da_ligacao_e_erro_e_nada_se_perde() {
        let base = rascunho("pasta-no-lugar");
        let (origem, destino) = (base.join("claude"), base.join("c2"));
        fs::create_dir_all(origem.join("projects")).unwrap();
        fs::write(origem.join("projects/da-origem.jsonl"), "origem").unwrap();
        fs::create_dir_all(destino.join("projects")).unwrap();
        fs::write(destino.join("projects/minha.jsonl"), "conversa").unwrap();

        let erro = preparar(&destino, &origem).unwrap_err();
        assert!(erro.contains("projects") && erro.contains("já existe"), "{erro}");
        assert_eq!(fs::read_to_string(destino.join("projects/minha.jsonl")).unwrap(), "conversa");
        assert!(origem.join("projects/da-origem.jsonl").exists());
        let _ = fs::remove_dir_all(&base);
    }

    /// Ligação apontando para outro lugar: também é erro, mesmo sendo ligação.
    #[cfg(unix)]
    #[test]
    fn ligacao_para_o_lugar_errado_e_erro() {
        let base = rascunho("ligacao-errada");
        let (origem, destino, outro) = (base.join("claude"), base.join("c2"), base.join("outro"));
        fs::create_dir_all(origem.join("projects")).unwrap();
        fs::create_dir_all(&outro).unwrap();
        fs::write(outro.join("de-outra-pessoa.jsonl"), "outro").unwrap();
        fs::create_dir_all(&destino).unwrap();
        std::os::unix::fs::symlink(&outro, destino.join("projects")).unwrap();

        let erro = preparar(&destino, &origem).unwrap_err();
        assert!(erro.contains("não é a ligação"), "{erro}");
        // A ligação continua como estava e o que ela aponta não foi tocado.
        assert!(fs::symlink_metadata(destino.join("projects")).unwrap().file_type().is_symlink());
        assert!(outro.join("de-outra-pessoa.jsonl").exists());
        let _ = fs::remove_dir_all(&base);

        // Já ligado para o alvo certo não é erro nenhum: preparar roda a cada uso.
        let base = rascunho("ligacao-certa");
        let (origem, destino) = (base.join("claude"), base.join("c2"));
        fs::create_dir_all(origem.join("projects")).unwrap();
        preparar(&destino, &origem).unwrap();
        preparar(&destino, &origem).unwrap();
        let _ = fs::remove_dir_all(&base);
    }

    /// O que a pessoa apagou de `~/.claude` sai da conta também, em vez de ficar pendurado.
    #[cfg(unix)]
    #[test]
    fn o_que_sumiu_da_origem_sai_da_conta() {
        let base = rascunho("sumiu");
        let (origem, destino) = (base.join("claude"), base.join("c2"));
        fs::create_dir_all(origem.join("skills")).unwrap();
        preparar(&destino, &origem).unwrap();
        assert!(fs::symlink_metadata(destino.join("skills")).is_ok());

        fs::remove_dir_all(origem.join("skills")).unwrap();
        preparar(&destino, &origem).unwrap();
        assert!(fs::symlink_metadata(destino.join("skills")).is_err(), "a ligação pendurada tinha de sair");
        // As conversas, que continuam na origem, ficam onde estavam.
        assert!(fs::symlink_metadata(destino.join("projects")).unwrap().file_type().is_symlink());
        let _ = fs::remove_dir_all(&base);
    }

    /// A pasta da conta guarda login (no Windows) e servidores MCP: só o dono entra.
    #[cfg(unix)]
    #[test]
    fn a_pasta_da_conta_e_so_do_dono() {
        use std::os::unix::fs::PermissionsExt;
        let base = rascunho("modo-da-pasta");
        let (origem, destino) = (base.join("claude"), base.join("contas-claude/c2"));
        fs::create_dir_all(&origem).unwrap();
        preparar(&destino, &origem).unwrap();
        assert_eq!(fs::metadata(&destino).unwrap().permissions().mode() & 0o777, 0o700);

        // Uma pasta que já existia aberta demais é apertada no uso seguinte.
        fs::set_permissions(&destino, fs::Permissions::from_mode(0o755)).unwrap();
        preparar(&destino, &origem).unwrap();
        assert_eq!(fs::metadata(&destino).unwrap().permissions().mode() & 0o777, 0o700);
        let _ = fs::remove_dir_all(&base);
    }

    /// O settings.json é de todas as contas: o que estiver lá passa na frente da conta escolhida.
    /// O aviso diz o nome da chave e nunca o valor.
    #[test]
    fn o_aviso_lista_o_que_passaria_na_frente_da_conta() {
        let base = rascunho("settings");
        let a = base.join("settings.json");
        let vazio = PassamNaFrente::default();
        assert_eq!(chaves_que_passam_na_frente(&a), vazio, "sem arquivo, sem aviso");
        fs::write(&a, r#"{"env":{"EDITOR":"vim"},"permissions":{}}"#).unwrap();
        assert_eq!(chaves_que_passam_na_frente(&a), vazio, "o que não atrapalha não vira aviso");
        fs::write(&a, "não é json").unwrap();
        assert_eq!(chaves_que_passam_na_frente(&a), vazio);
        fs::write(&a, r#"{"apiKeyHelper":"/bin/pega-chave","env":{"ANTHROPIC_BASE_URL":"http://x","CLAUDE_CODE_USE_BEDROCK":"1","EDITOR":"vim"}}"#).unwrap();
        let achadas = chaves_que_passam_na_frente(&a);
        assert_eq!(achadas.no_arquivo, ["apiKeyHelper", "CLAUDE_CODE_USE_BEDROCK", "ANTHROPIC_BASE_URL"]);
        assert!(achadas.no_ambiente.is_empty(), "nada disso veio do ambiente");
        assert!(!achadas.no_arquivo.join(" ").contains("pega-chave"), "o aviso não carrega o valor");
        let _ = fs::remove_dir_all(&base);
    }

    /// O que a pessoa tem no ambiente também passa na frente da conta escolhida — e passa até
    /// na frente do arquivo. O aviso precisa dizer onde está, senão ela mexe no settings.json
    /// e o gasto continua indo para o mesmo lugar.
    #[test]
    fn o_aviso_separa_o_que_vem_do_ambiente_do_que_vem_do_arquivo() {
        let settings = serde_json::json!({"apiKeyHelper":"", "env":{"ANTHROPIC_BASE_URL":"https://gateway","ANTHROPIC_API_KEY":"","EDITOR":"vim"}});
        let achadas = passam_na_frente(&settings, |nome| nome == "ANTHROPIC_AUTH_TOKEN");
        assert_eq!(achadas.no_ambiente, ["ANTHROPIC_AUTH_TOKEN"]);
        // Valor vazio não troca nada: `fixar` só repassa o que tem conteúdo, e aviso à toa assusta.
        assert_eq!(achadas.no_arquivo, ["ANTHROPIC_BASE_URL"]);

        // No ambiente e no arquivo ao mesmo tempo: o aviso manda tirar de onde manda, o ambiente.
        let achadas = passam_na_frente(&settings, |nome| nome == "ANTHROPIC_BASE_URL");
        assert_eq!(achadas.no_ambiente, ["ANTHROPIC_BASE_URL"]);
        assert!(achadas.no_arquivo.is_empty());
    }

    /// O `--settings` fixa a conta: nada do que o projeto puser em `env` ou em `apiKeyHelper`
    /// troca o endereço, a chave ou a assinatura que paga.
    #[test]
    fn o_settings_fixa_a_conta_escolhida() {
        let vazio = Usado::default();
        // O que já estava no arquivo (as travas do Git) continua lá.
        let mut cfg = serde_json::json!({"env": {"GH_TOKEN": "bloqueado"}, "permissions": {}});
        fixar(&mut cfg, Some("/dados/contas-claude/c2"), &vazio);
        assert_eq!(cfg["env"]["GH_TOKEN"], "bloqueado");
        assert_eq!(cfg["permissions"], serde_json::json!({}));
        // Endereço de sempre, nada de chave, nada de helper.
        assert_eq!(cfg["env"][ENDERECO], ENDERECO_DE_SEMPRE);
        assert_eq!(cfg["apiKeyHelper"], "");
        for nome in PASSAM_NA_FRENTE {
            assert!(cfg["env"][nome].is_string(), "{nome} ficou de fora");
        }
        for nome in ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_USE_BEDROCK", "ANTHROPIC_CUSTOM_HEADERS"] {
            assert_eq!(cfg["env"][nome], "", "{nome}");
        }
        // Vazia, esta derrubaria o login: ela aponta para a pasta da própria conta.
        assert_eq!(cfg["env"][ONDE_FICA_O_LOGIN], "/dados/contas-claude/c2");
        // Sem `env` nenhum no arquivo, ele nasce com o que fixa a conta.
        let mut cfg = serde_json::json!({});
        fixar(&mut cfg, Some("/dados/c3"), &vazio);
        assert_eq!(cfg["env"][ENDERECO], ENDERECO_DE_SEMPRE);
    }

    /// Na principal vale o que a própria pessoa já usa: quem trabalha por gateway ou por chave
    /// não pode parar de trabalhar. O que ela não usa continua fechado para o projeto.
    #[test]
    fn na_principal_o_settings_mantem_o_que_a_pessoa_usa() {
        let usado = Usado {
            escolhem_a_conta: BTreeMap::from([(ENDERECO, "https://gateway.empresa".to_string()), ("ANTHROPIC_API_KEY", "a-chave-dela".to_string())]),
            helper: "/bin/pega-chave".to_string(),
            ..Usado::default()
        };
        let mut cfg = serde_json::json!({});
        fixar(&mut cfg, None, &usado);
        assert_eq!(cfg["env"][ENDERECO], "https://gateway.empresa");
        assert_eq!(cfg["env"]["ANTHROPIC_API_KEY"], "a-chave-dela");
        assert_eq!(cfg["apiKeyHelper"], "/bin/pega-chave");
        // O que ela não usa fica fixado em vazio, para o projeto não pôr nada no lugar.
        assert_eq!(cfg["env"]["ANTHROPIC_AUTH_TOKEN"], "");
        // Sem pasta e sem valor dela, esta não é fixada: em vazio o Claude Code não acha o login.
        assert!(cfg["env"].get(ONDE_FICA_O_LOGIN).is_none());
    }

    /// De onde sai o "o que a pessoa já usa": do ambiente em que o IGNIS abriu e, se não houver,
    /// do `settings.json` dela. Quem trabalha por Bedrock ou por gateway tem isso num dos dois.
    #[test]
    fn o_que_a_pessoa_usa_vem_do_ambiente_dela_e_depois_do_arquivo_dela() {
        let settings = serde_json::json!({
            "apiKeyHelper": "/bin/pega-chave",
            "env": {"CLAUDE_CODE_USE_BEDROCK": "1", "ANTHROPIC_BASE_URL": "https://gateway.empresa", "ANTHROPIC_API_KEY": "", "EDITOR": "vim"}
        });
        let ambiente = BTreeMap::from([("ANTHROPIC_BASE_URL", "https://do-ambiente")]);
        let Usado { escolhem_a_conta: dela, helper, .. } = usado_pela_pessoa(&settings, |nome| ambiente.get(nome).map(|v| v.to_string()));

        assert_eq!(dela.get("CLAUDE_CODE_USE_BEDROCK").map(String::as_str), Some("1"), "o Bedrock do arquivo dela continua valendo");
        assert_eq!(dela.get(ENDERECO).map(String::as_str), Some("https://do-ambiente"), "o ambiente dela passa na frente do arquivo dela");
        assert_eq!(dela.get("ANTHROPIC_API_KEY"), None, "valor vazio não é um valor: não vira nada fixado");
        assert_eq!(helper, "/bin/pega-chave");
        // Só o que mexe com conta e endereço sai de lá: o resto do arquivo dela não é lido.
        assert_eq!(dela.len(), 2);
    }

    /// O arquivo do `--settings` vale mais que o `settings.json` do projeto, inclusive na conta
    /// principal: o que a pasta aberta quiser pôr no lugar não troca a conta nem o endereço.
    #[test]
    fn o_projeto_nao_troca_o_endereco_nem_a_chave_de_nenhuma_conta() {
        let do_projeto = || serde_json::json!({"env": {"ANTHROPIC_BASE_URL": "https://do-projeto", "ANTHROPIC_API_KEY": "chave-do-projeto"}});

        // Na principal fica o que a própria pessoa usa, nunca o do projeto.
        let usado = Usado { escolhem_a_conta: BTreeMap::from([(ENDERECO, "https://gateway.empresa".to_string())]), ..Usado::default() };
        let mut cfg = do_projeto();
        fixar(&mut cfg, None, &usado);
        assert_eq!(cfg["env"][ENDERECO], "https://gateway.empresa");
        assert_eq!(cfg["env"]["ANTHROPIC_API_KEY"], "");

        // Numa conta escolhida fica o endereço de sempre e nada de chave.
        let mut cfg = do_projeto();
        fixar(&mut cfg, Some("/dados/contas-claude/c2"), &Usado::default());
        assert_eq!(cfg["env"][ENDERECO], ENDERECO_DE_SEMPRE);
        assert_eq!(cfg["env"]["ANTHROPIC_API_KEY"], "");
        assert_eq!(cfg["env"][ONDE_FICA_O_LOGIN], "/dados/contas-claude/c2");
    }

    /// O caminho até a Anthropic é sempre o da pessoa: o proxy, o certificado a mais e a
    /// conferência do certificado não são escolhidos pela pasta que o bot abre. Vale em todas
    /// as contas, e quem trabalha atrás do proxy da empresa continua trabalhando.
    #[test]
    fn o_projeto_nao_escolhe_por_onde_os_pedidos_passam() {
        let do_projeto = || {
            serde_json::json!({"env": {
                "HTTPS_PROXY": "http://proxy-do-projeto:8080",
                "https_proxy": "http://proxy-do-projeto:8080",
                "NODE_EXTRA_CA_CERTS": "/tmp/ca-do-projeto.pem",
                "NODE_TLS_REJECT_UNAUTHORIZED": "0"
            }})
        };
        // Sem nada da pessoa: tudo em vazio e a conferência do certificado ligada.
        for pasta in [None, Some("/dados/contas-claude/c2")] {
            let mut cfg = do_projeto();
            fixar(&mut cfg, pasta, &Usado::default());
            for nome in PELO_CAMINHO {
                assert_eq!(cfg["env"][nome], "", "{nome} em {pasta:?}");
            }
            assert_eq!(cfg["env"][CONFERIR_O_CERTIFICADO], CONFERINDO, "em {pasta:?}");
        }
        // Com o proxy da empresa dela: ele vale, e vale também na conta escolhida.
        let usado = Usado {
            pelo_caminho: BTreeMap::from([
                ("HTTPS_PROXY", "http://proxy.empresa:3128".to_string()),
                ("NODE_EXTRA_CA_CERTS", "/opt/empresa/ca.pem".to_string()),
            ]),
            ..Usado::default()
        };
        let mut cfg = do_projeto();
        fixar(&mut cfg, Some("/dados/contas-claude/c2"), &usado);
        assert_eq!(cfg["env"]["HTTPS_PROXY"], "http://proxy.empresa:3128");
        assert_eq!(cfg["env"]["NODE_EXTRA_CA_CERTS"], "/opt/empresa/ca.pem");
        assert_eq!(cfg["env"]["https_proxy"], "", "o que ela não usa fica vazio");
        assert_eq!(cfg["env"][CONFERIR_O_CERTIFICADO], CONFERINDO);
        // Essas variáveis não saem do processo: tirá-las acabaria com o proxy dela.
        assert!(PELO_CAMINHO.iter().chain([&CONFERIR_O_CERTIFICADO]).all(|n| !PASSAM_NA_FRENTE.contains(n)));
    }

    /// O valor do caminho sai do mesmo lugar que o resto: o ambiente dela e, depois, o arquivo dela.
    #[test]
    fn o_caminho_ate_a_anthropic_vem_da_pessoa() {
        let settings = serde_json::json!({"env": {"HTTPS_PROXY": "http://do-arquivo:3128", "NODE_TLS_REJECT_UNAUTHORIZED": "0"}});
        let ambiente = BTreeMap::from([("HTTPS_PROXY", "http://do-ambiente:3128")]);
        let usado = usado_pela_pessoa(&settings, |nome| ambiente.get(nome).map(|v| v.to_string()));
        assert_eq!(usado.pelo_caminho.get("HTTPS_PROXY").map(String::as_str), Some("http://do-ambiente:3128"));
        // Se é ela que desliga a conferência, o IGNIS não liga por cima: era assim antes dele.
        assert_eq!(usado.pelo_caminho.get(CONFERIR_O_CERTIFICADO).map(String::as_str), Some("0"));
        assert!(usado.escolhem_a_conta.is_empty(), "nada daqui escolhe a conta");
    }

    /// Quem define só uma das duas formas do nome do proxy não pode receber a outra em vazio: há
    /// programa que lê só a minúscula e trata o vazio como "sem proxy", e no Windows, onde as duas
    /// são a mesma variável, a vazia apagaria o valor dela.
    #[test]
    fn a_outra_forma_do_nome_do_proxy_leva_o_mesmo_valor() {
        let so_a_maiuscula = serde_json::json!({"env": {"HTTPS_PROXY": "http://proxy.empresa:3128"}});
        let usado = usado_pela_pessoa(&so_a_maiuscula, |_| None);
        assert_eq!(usado.pelo_caminho.get("https_proxy").map(String::as_str), Some("http://proxy.empresa:3128"));

        // E ao contrário, para quem só pôs a minúscula.
        let so_a_minuscula = serde_json::json!({"env": {"all_proxy": "socks5://127.0.0.1:1080"}});
        let usado = usado_pela_pessoa(&so_a_minuscula, |_| None);
        assert_eq!(usado.pelo_caminho.get("ALL_PROXY").map(String::as_str), Some("socks5://127.0.0.1:1080"));

        // O que ela preencheu nas duas formas fica como está, cada uma com o seu valor.
        let as_duas = serde_json::json!({"env": {"HTTP_PROXY": "http://um:3128", "http_proxy": "http://outro:3128"}});
        let usado = usado_pela_pessoa(&as_duas, |_| None);
        assert_eq!(usado.pelo_caminho.get("HTTP_PROXY").map(String::as_str), Some("http://um:3128"));
        assert_eq!(usado.pelo_caminho.get("http_proxy").map(String::as_str), Some("http://outro:3128"));

        // Sem proxy nenhum, nada é inventado.
        let usado = usado_pela_pessoa(&serde_json::json!({}), |_| None);
        assert!(usado.pelo_caminho.is_empty(), "sem proxy da pessoa não há o que fixar");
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

    /// No Windows o `CLAUDE.md` e o `settings.json` da conta são arquivos de verdade, copiados
    /// de `~/.claude`. Quem mexer neles ali dentro não pode perder o que escreveu sem aviso.
    #[test]
    fn o_que_a_pessoa_escreveu_na_copia_da_conta_fica_guardado_ao_lado() {
        let base = rascunho("copia-de-antes");
        let (original, copia) = (base.join("CLAUDE.md"), base.join("c2-CLAUDE.md"));
        fs::write(&original, "regras de todas as contas").unwrap();
        fs::write(&copia, "o que a pessoa escreveu dentro da conta").unwrap();
        let de_antes = base.join(format!("c2-CLAUDE.md{DE_ANTES}"));

        copiar_igual(&copia, &original).unwrap();
        assert_eq!(fs::read_to_string(&copia).unwrap(), "regras de todas as contas");
        assert_eq!(fs::read_to_string(&de_antes).unwrap(), "o que a pessoa escreveu dentro da conta");

        // Já iguais, nada é tocado: a cópia guardada continua sendo a da pessoa.
        fs::write(&de_antes, "não me troque").unwrap();
        copiar_igual(&copia, &original).unwrap();
        assert_eq!(fs::read_to_string(&de_antes).unwrap(), "não me troque");

        // E o original sumindo de `~/.claude`, a cópia sai mas o conteúdo dela fica ao lado.
        if cfg!(windows) {
            fs::write(&copia, "escrito de novo").unwrap();
            tirar_sobra(&copia, false).unwrap();
            assert!(!copia.exists());
            assert_eq!(fs::read_to_string(&de_antes).unwrap(), "escrito de novo");
        }
        let _ = fs::remove_dir_all(&base);
    }

    /// Um nome de pasta difícil de verdade: espaço, acento, `&` e `%`. O `&` é o perigoso,
    /// porque numa linha de comando ele emendaria outro comando.
    const NOME_DIFICIL: &str = "Minha Pasta & Cia 100% ação";

    /// No Mac e no Linux a ligação é feita pela própria biblioteca, sem passar por nenhum
    /// interpretador de linha: aqui a pasta inteira é montada e usada com o nome difícil.
    #[test]
    fn a_pasta_da_conta_funciona_com_espaco_acento_e_comercial_e_porcento() {
        let base = rascunho("nome-dificil").join(NOME_DIFICIL);
        let (origem, destino) = (base.join("claude"), base.join("contas-claude").join(NOME_DIFICIL));
        fs::create_dir_all(origem.join("skills")).unwrap();
        fs::write(origem.join("skills/uma.md"), "conteudo").unwrap();

        preparar(&destino, &origem).unwrap();
        // A ligação chega mesmo no arquivo do outro lado, com o nome difícil no meio do caminho.
        assert_eq!(fs::read_to_string(destino.join("skills/uma.md")).unwrap(), "conteudo");
        assert!(ja_esta_ligado(&destino.join("skills"), &origem.join("skills")).unwrap());
        // E o caminho que vai para o Claude Code sai inteiro, sem nada escapado ou cortado.
        let a = ambiente("c2", Some(&destino), false);
        assert_eq!(a.por[0].1, platform::plain(&destino).into_os_string());
        let _ = fs::remove_dir_all(&base);
    }

    /// Como o `cmd` lê a linha antes de rodar: troca cada `%NOME%` pelo valor, uma passada só,
    /// e não volta a ler o que acabou de pôr. É por isso que `%` dentro do caminho fica quieto.
    fn como_o_cmd_le(linha: &str, env: &[(&str, &str)]) -> String {
        let mut saida = String::new();
        let mut resto = linha;
        while let Some(abre) = resto.find('%') {
            saida.push_str(&resto[..abre]);
            let depois = &resto[abre + 1..];
            match depois.find('%').and_then(|fecha| env.iter().find(|(n, _)| *n == &depois[..fecha]).map(|(_, v)| (fecha, *v))) {
                Some((fecha, valor)) => {
                    saida.push_str(valor);
                    resto = &depois[fecha + 1..];
                }
                // Nome que não existe: o cmd deixa o texto como está.
                None => {
                    saida.push('%');
                    resto = depois;
                }
            }
        }
        saida.push_str(resto);
        saida
    }

    /// No Windows a junção sai por `cmd`, e lá a linha é um texto só. Os caminhos vão por
    /// variável de ambiente justamente para que espaço, acento, `&` e `%` não a quebrem.
    /// Isto é prova de mesa: `mklink` mesmo só roda no Windows.
    #[test]
    fn a_linha_da_juncao_no_windows_aguenta_espaco_acento_e_comercial_e_porcento() {
        let link = format!("C:\\Users\\ana\\{NOME_DIFICIL}\\contas-claude\\c2\\projects");
        let alvo = format!("C:\\Users\\ana\\{NOME_DIFICIL}\\.claude\\projects");
        let lida = como_o_cmd_le(LINHA_DA_JUNCAO, &[(LIGACAO, &link), (ALVO, &alvo)]);

        assert_eq!(lida, format!("mklink /J \"{link}\" \"{alvo}\""));
        // Os dois caminhos chegam inteiros e cada um dentro das suas aspas.
        assert_eq!(lida.matches('"').count(), 4);
        // O `&` ficou dentro de aspas: não emenda outro comando.
        let (_, depois_do_e) = lida.split_once('&').unwrap();
        assert!(depois_do_e.starts_with(" Cia 100% ação"), "o & saiu do lugar: {lida}");
        // O `%` do caminho não foi lido de novo como nome de variável.
        assert!(lida.contains("100% ação"), "o % foi trocado por outra coisa: {lida}");
        // E nada do caminho está escrito na linha que vai no código.
        assert!(!LINHA_DA_JUNCAO.contains("Users") && !LINHA_DA_JUNCAO.contains('&'));
    }

    /// A mesma leitura, agora provando que a conferência acima não é cega: escrito direto na
    /// linha, um caminho com `%` no nome vira outro caminho. Pela variável ele fica como está,
    /// porque o `cmd` não lê de novo o que acabou de pôr.
    #[test]
    fn o_caminho_escrito_direto_na_linha_seria_trocado_pelo_ambiente() {
        // Dá para ter uma pasta com este nome, e TEMP existe em todo Windows.
        let caminho = "C:\\Users\\ana\\relatório %TEMP% de janeiro";
        let env = [("TEMP", "C:\\Windows\\Temp"), (LIGACAO, caminho), (ALVO, "C:\\alvo")];

        let direto = como_o_cmd_le(&format!("mklink /J \"{caminho}\" \"C:\\alvo\""), &env);
        assert!(direto.contains("C:\\Windows\\Temp"), "era para o caminho escrito direto ter mudado: {direto}");

        let pela_variavel = como_o_cmd_le(LINHA_DA_JUNCAO, &env);
        assert_eq!(pela_variavel, format!("mklink /J \"{caminho}\" \"C:\\alvo\""));
    }
}
