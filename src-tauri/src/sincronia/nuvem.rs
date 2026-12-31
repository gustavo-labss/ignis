//! A nuvem: contas (email e senha) no Firebase Authentication e os arquivos no Cloud Firestore, pelas APIs HTTP deles.
//! Cada pessoa só enxerga `contas/<id dela>`, por regra do servidor (ver docs/nuvem.md).
//! Usa o `curl` que já vem no Windows e no Mac. Senha e token vão pela entrada padrão, nunca na linha de comando.

use super::juntar::Arquivos;
use crate::{platform, status_dir};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::io::Write;
use std::process::Stdio;

/// Erros que a interface trata de um jeito próprio.
pub const SEM_REDE: &str = "SEM_REDE";
pub const ENTRAR: &str = "ENTRAR";
pub const MUDOU: &str = "MUDOU";

const FORMATO: i64 = 1;
/// Limite de um pedido ao Firestore é 10 MB; com folga para o que o JSON acrescenta.
const LOTE: usize = 6_000_000;

// ---------- Configuração ----------

/// Identificam o projeto no Firebase. Não são segredo: quem protege os dados são as regras do servidor.
#[derive(Deserialize, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Projeto {
    api_key: String,
    project_id: String,
}

impl Projeto {
    fn valido(&self) -> bool {
        let ok = |s: &str| !s.is_empty() && s.len() < 100 && s.chars().all(|c| c.is_ascii_alphanumeric() || "-_".contains(c));
        ok(&self.api_key) && ok(&self.project_id)
    }
}

/// O que veio na compilação.
pub fn embutido() -> Option<Projeto> {
    serde_json::from_str::<Projeto>(include_str!("nuvem.json")).ok().filter(Projeto::valido)
}

pub fn projeto() -> Option<Projeto> {
    let do_usuario = || serde_json::from_str::<Projeto>(&std::fs::read_to_string(status_dir().ok()?.join("nuvem.json")).ok()?).ok();
    embutido().or_else(do_usuario).filter(Projeto::valido)
}

/// Lê o trecho que o Firebase mostra ao criar o app (JavaScript ou JSON).
pub fn ler_projeto(texto: &str) -> Option<Projeto> {
    let campo = |nome: &str| {
        let resto = texto[texto.find(nome)? + nome.len()..].trim_start_matches(['"', '\'', ' ', ':']);
        Some(resto.chars().take_while(|c| c.is_ascii_alphanumeric() || "-_".contains(*c)).collect::<String>())
    };
    Some(Projeto { api_key: campo("apiKey")?, project_id: campo("projectId")? }).filter(Projeto::valido)
}

/// Endereço de cada serviço. No desenvolvimento, `IGNIS_NUVEM` aponta para os simuladores.
fn endereco(servico: &str) -> String {
    #[cfg(debug_assertions)]
    if let Some((contas, dados)) = std::env::var("IGNIS_NUVEM").ok().as_deref().and_then(|v| v.split_once(',')) {
        let base = if servico.starts_with("firestore") { dados } else { contas };
        return format!("{base}/{servico}");
    }
    format!("https://{servico}")
}

// ---------- HTTP ----------

fn aspas(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for c in s.chars() {
        match c {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

fn curl(config: &str) -> Result<std::process::Output, String> {
    let mut filho = platform::background("curl")
        .args(["-q", "-sS", "--connect-timeout", "10", "--max-time", "90", "-K", "-"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Não consegui usar o curl: {e}"))?;
    // Um curl que recusa a configuração fecha a entrada antes do fim: o motivo está no código de saída.
    let _ = filho.stdin.take().ok_or("curl sem entrada")?.write_all(config.as_bytes());
    filho.wait_with_output().map_err(|e| e.to_string())
}

fn pedir(url: &str, token: Option<&str>, corpo: Option<&Value>) -> Result<(u16, Value), String> {
    let mut config = format!("url = {}\nheader = \"Content-Type: application/json\"\nheader = \"X-Firebase-Locale: pt-BR\"\nwrite-out = \"\\n%{{http_code}}\"\n", aspas(url));
    if let Some(t) = token {
        config += &format!("header = {}\n", aspas(&format!("Authorization: Bearer {t}")));
    }
    let mut temporario = None;
    if let Some(c) = corpo {
        let texto = c.to_string();
        if texto.len() < 8_000 {
            config += &format!("data-binary = {}\n", aspas(&texto));
        } else {
            // Só anotações passam desse tamanho; senha e token nunca vão para um arquivo.
            let dir = status_dir()?.join("sincronia");
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            super::so_do_dono(&dir, 0o700);
            let arquivo = dir.join(format!("envio-{}.tmp", std::process::id()));
            std::fs::write(&arquivo, texto).map_err(|e| e.to_string())?;
            // O que vai subir passa por aqui: só o dono lê.
            super::so_do_dono(&arquivo, 0o600);
            config += &format!("data-binary = {}\n", aspas(&format!("@{}", platform::shown(&arquivo))));
            temporario = Some(arquivo);
        }
    }
    // Rede de empresa costuma bloquear a consulta de certificados revogados: tenta, mas não trava por isso.
    // Um curl antigo não conhece a opção e recusa a configuração inteira (código 2): aí vai sem ela.
    let mut saida = curl(&if cfg!(windows) { format!("{config}ssl-revoke-best-effort\n") } else { config.clone() });
    if cfg!(windows) && saida.as_ref().is_ok_and(|s| s.status.code() == Some(2)) {
        saida = curl(&config);
    }
    if let Some(a) = temporario {
        let _ = std::fs::remove_file(a);
    }
    let saida = saida?;
    if !saida.status.success() {
        // 5, 6, 7, 28, 35, 52, 56: não achou o servidor, não conectou ou a conexão caiu.
        return Err(match saida.status.code() {
            Some(5 | 6 | 7 | 28 | 35 | 52 | 56) => SEM_REDE.into(),
            _ => format!("Falha de rede: {}", String::from_utf8_lossy(&saida.stderr).trim()),
        });
    }
    let texto = String::from_utf8_lossy(&saida.stdout);
    let (corpo, codigo) = texto.rsplit_once('\n').ok_or("Resposta vazia do servidor")?;
    Ok((codigo.trim().parse().unwrap_or(0), serde_json::from_str(corpo).unwrap_or(Value::Null)))
}

/// Mensagem do erro do servidor. Algumas respostas vêm dentro de uma lista.
fn erro(resposta: &Value) -> (&str, &str) {
    let e = if resposta.is_array() { &resposta[0]["error"] } else { &resposta["error"] };
    (e["status"].as_str().unwrap_or_default(), e["message"].as_str().unwrap_or_default())
}

// ---------- Contas ----------

pub struct Sessao {
    pub id: String,
    pub email: String,
    pub token: String,
    /// Troca por um token novo quando o atual vence. É o que fica no cofre.
    pub renovar: String,
}

fn em_palavras(codigo: &str) -> String {
    let codigo_curto = codigo.split([' ', ':']).next().unwrap_or_default();
    match codigo_curto {
        "EMAIL_EXISTS" => "Já existe uma conta com esse email. Entre com ela ou use \"Esqueci a senha\".",
        "EMAIL_NOT_FOUND" | "INVALID_PASSWORD" | "INVALID_LOGIN_CREDENTIALS" => "Email ou senha incorretos.",
        "INVALID_EMAIL" | "MISSING_EMAIL" => "Esse email não é válido.",
        "WEAK_PASSWORD" | "PASSWORD_DOES_NOT_MEET_REQUIREMENTS" => "Senha fraca. Use pelo menos 8 caracteres, com letras e números.",
        "USER_DISABLED" => "Essa conta foi desativada.",
        "TOO_MANY_ATTEMPTS_TRY_LATER" => "Muitas tentativas seguidas. Espere alguns minutos e tente de novo.",
        "OPERATION_NOT_ALLOWED" | "CONFIGURATION_NOT_FOUND" | "ADMIN_ONLY_OPERATION" => "O login por email e senha não está ligado no Firebase deste IGNIS.",
        "API" | "API_KEY_INVALID" => "A configuração da nuvem não é válida.",
        _ => return format!("O servidor recusou: {codigo}"),
    }
    .into()
}

fn contas(acao: &str, corpo: Value) -> Result<Value, String> {
    let p = projeto().ok_or("Este IGNIS ainda não tem a nuvem configurada.")?;
    let (codigo, r) = pedir(&format!("{}/v1/accounts:{acao}?key={}", endereco("identitytoolkit.googleapis.com"), p.api_key), None, Some(&corpo))?;
    if codigo == 200 { Ok(r) } else { Err(em_palavras(erro(&r).1)) }
}

fn texto(v: &Value, campo: &str) -> Result<String, String> {
    v[campo].as_str().map(String::from).ok_or_else(|| "Resposta inesperada do servidor".to_string())
}

fn sessao(r: &Value) -> Result<Sessao, String> {
    Ok(Sessao { id: texto(r, "localId")?, email: texto(r, "email")?, token: texto(r, "idToken")?, renovar: texto(r, "refreshToken")? })
}

pub fn criar(email: &str, senha: &str) -> Result<Sessao, String> {
    let s = sessao(&contas("signUp", json!({ "email": email, "password": senha, "returnSecureToken": true }))?)?;
    pedir_confirmacao(&s.token)?;
    Ok(s)
}

pub fn entrar(email: &str, senha: &str) -> Result<Sessao, String> {
    sessao(&contas("signInWithPassword", json!({ "email": email, "password": senha, "returnSecureToken": true }))?)
}

pub fn pedir_confirmacao(token: &str) -> Result<(), String> {
    contas("sendOobCode", json!({ "requestType": "VERIFY_EMAIL", "idToken": token })).map(|_| ())
}

/// Não diz se o email existe: quem não é dono dele não fica sabendo.
pub fn redefinir_senha(email: &str) -> Result<(), String> {
    let r = contas("sendOobCode", json!({ "requestType": "PASSWORD_RESET", "email": email }));
    if r.as_ref().is_err_and(|e| *e == em_palavras("EMAIL_NOT_FOUND")) { Ok(()) } else { r.map(|_| ()) }
}

pub fn confirmado(token: &str) -> Result<bool, String> {
    Ok(contas("lookup", json!({ "idToken": token }))?["users"][0]["emailVerified"].as_bool().unwrap_or(false))
}

pub fn excluir_conta(token: &str) -> Result<(), String> {
    contas("delete", json!({ "idToken": token })).map(|_| ())
}

/// Token novo, com o tempo que ele vale em segundos e o que passa a renovar.
pub fn renovar(renovar: &str) -> Result<(String, u64, String), String> {
    let p = projeto().ok_or(ENTRAR)?;
    let url = format!("{}/v1/token?key={}", endereco("securetoken.googleapis.com"), p.api_key);
    let (codigo, r) = pedir(&url, None, Some(&json!({ "grant_type": "refresh_token", "refresh_token": renovar })))?;
    if codigo != 200 {
        // Senha trocada, conta excluída ou desativada: só entrando de novo.
        return Err(if (400..500).contains(&codigo) { ENTRAR.into() } else { format!("O servidor respondeu {codigo}") });
    }
    let vale = r["expires_in"].as_str().and_then(|s| s.parse().ok()).unwrap_or(3600);
    Ok((texto(&r, "id_token")?, vale, texto(&r, "refresh_token")?))
}

// ---------- Arquivos ----------

/// O que há na nuvem: nome do arquivo e a marca do conteúdo.
pub type Indice = BTreeMap<String, String>;

#[derive(Default, Clone)]
pub struct Raiz {
    pub indice: Indice,
    /// Versão da raiz. Gravar só vale se ela ainda for esta: é o que impede um computador de passar por cima do outro.
    versao: Option<String>,
}

impl Raiz {
    /// Falso quando a conta não tem nada na nuvem: é nova, ou alguém apagou tudo de lá.
    pub fn existe(&self) -> bool {
        self.versao.is_some()
    }
}

/// Marca do conteúdo, para saber o que mudou sem baixar.
pub fn marca(t: &str) -> String {
    let h = t.bytes().fold(0xcbf2_9ce4_8422_2325_u64, |h, b| (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3));
    format!("{h:016x}{:x}", t.len())
}

struct Banco {
    url: String,
    raiz: String,
    token: String,
}

impl Banco {
    fn novo(conta: &str, token: &str) -> Result<Self, String> {
        let p = projeto().ok_or("Este IGNIS ainda não tem a nuvem configurada.")?;
        let banco = format!("projects/{}/databases/(default)/documents", p.project_id);
        Ok(Banco { url: format!("{}/v1/{banco}", endereco("firestore.googleapis.com")), raiz: format!("{banco}/contas/{conta}"), token: token.into() })
    }
    fn conta(&self) -> &str {
        self.raiz.rsplit('/').next().unwrap_or_default()
    }
    fn arquivo(&self, nome: &str) -> String {
        format!("{}/arquivos/{}", self.raiz, nome.replace('/', "|"))
    }
    fn pedir(&self, resto: &str, corpo: Option<&Value>) -> Result<(u16, Value), String> {
        let (codigo, r) = pedir(&format!("{}{resto}", self.url), Some(&self.token), corpo)?;
        match (codigo, erro(&r)) {
            (200 | 404, _) => Ok((codigo, r)),
            (401, _) => Err(ENTRAR.into()),
            (403, _) => Err("A nuvem não deu acesso a esta conta. Confirme o e-mail da conta pelo link que ela recebeu e entre de novo; se já confirmou, a conta não está liberada para guardar dados na nuvem.".into()),
            (409, _) | (_, ("FAILED_PRECONDITION" | "ABORTED" | "ALREADY_EXISTS", _)) => Err(MUDOU.into()),
            (429, _) => Err("A nuvem chegou ao limite de uso de hoje. Tento de novo mais tarde.".into()),
            (_, (_, m)) => Err(format!("A nuvem respondeu {codigo}: {m}")),
        }
    }
    fn gravar(&self, escritas: &[Value]) -> Result<Value, String> {
        match self.pedir(":commit", Some(&json!({ "writes": escritas })))? {
            (200, r) => Ok(r),
            _ => Err("O banco de dados do Firebase ainda não foi criado.".into()),
        }
    }
}

pub fn raiz(conta: &str, token: &str) -> Result<Raiz, String> {
    let b = Banco::novo(conta, token)?;
    let (codigo, r) = b.pedir(&format!("/contas/{conta}"), None)?;
    if codigo == 404 {
        return Ok(Raiz::default());
    }
    let campos = &r["fields"];
    let formato: i64 = campos["formato"]["integerValue"].as_str().and_then(|s| s.parse().ok()).unwrap_or(FORMATO);
    if formato > FORMATO {
        return Err("Sua conta foi usada numa versão mais nova do IGNIS. Atualize este para sincronizar.".into());
    }
    let indice = campos["indice"]["stringValue"].as_str().and_then(|s| serde_json::from_str(s).ok()).ok_or("O índice da sua conta está quebrado na nuvem.")?;
    Ok(Raiz { indice, versao: r["updateTime"].as_str().map(String::from) })
}

/// Baixa os arquivos pedidos. Se algum não for o que o índice dizia, alguém gravou agora: `MUDOU`.
pub fn baixar(conta: &str, token: &str, raiz: &Raiz, nomes: &[&String]) -> Result<Arquivos, String> {
    let b = Banco::novo(conta, token)?;
    let mut out = Arquivos::new();
    for lote in nomes.chunks(100) {
        let docs: Vec<String> = lote.iter().map(|n| b.arquivo(n)).collect();
        let (_, r) = b.pedir(":batchGet", Some(&json!({ "documents": docs })))?;
        for item in r.as_array().into_iter().flatten() {
            let campos = &item["found"]["fields"];
            if let (Some(nome), Some(t)) = (campos["nome"]["stringValue"].as_str(), campos["texto"]["stringValue"].as_str()) {
                out.insert(nome.into(), t.into());
            }
        }
    }
    if nomes.iter().any(|n| out.get(*n).map(|t| marca(t)).as_ref() != raiz.indice.get(*n)) {
        return Err(MUDOU.into());
    }
    Ok(out)
}

/// Grava o que mudou de `de` para `para`. A versão anterior de cada arquivo fica junto dele, e o apagado também:
/// nada some de vez da nuvem numa sincronização.
pub fn enviar(conta: &str, token: &str, raiz: &Raiz, de: &Arquivos, para: &Arquivos, computador: &str) -> Result<Raiz, String> {
    let b = Banco::novo(conta, token)?;
    let agora = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis()).to_string();
    let mudou: Vec<&String> = de.keys().chain(para.keys().filter(|k| !de.contains_key(*k))).filter(|k| de.get(*k) != para.get(*k)).collect();
    let mut atual = raiz.clone();
    let mut fila = mudou.into_iter().peekable();
    while fila.peek().is_some() {
        let (mut escritas, mut tamanho) = (Vec::new(), 0);
        while let Some(nome) = fila.next_if(|n| escritas.is_empty() || (tamanho + para.get(*n).map_or(0, String::len) + de.get(*n).map_or(0, String::len) < LOTE && escritas.len() < 300)) {
            let (novo, velho) = (para.get(nome), de.get(nome));
            let mut campos = json!({ "nome": { "stringValue": nome }, "texto": { "stringValue": novo.map_or("", String::as_str) }, "apagado": { "booleanValue": novo.is_none() }, "em": { "integerValue": agora }, "de": { "stringValue": computador } });
            if let Some(v) = velho.filter(|v| v.len() + novo.map_or(0, String::len) < 950_000) {
                campos["anterior"] = json!({ "stringValue": v });
            }
            tamanho += novo.map_or(0, String::len) + velho.map_or(0, String::len);
            escritas.push(json!({ "update": { "name": b.arquivo(nome), "fields": campos } }));
            match novo {
                Some(t) => atual.indice.insert(nome.clone(), marca(t)),
                None => atual.indice.remove(nome),
            };
        }
        let indice = serde_json::to_string(&atual.indice).map_err(|e| e.to_string())?;
        let condicao = match &atual.versao {
            Some(v) => json!({ "updateTime": v }),
            None => json!({ "exists": false }),
        };
        escritas.push(json!({
            "update": { "name": b.raiz, "fields": { "indice": { "stringValue": indice }, "formato": { "integerValue": FORMATO.to_string() }, "em": { "integerValue": agora }, "de": { "stringValue": computador } } },
            "currentDocument": condicao,
        }));
        let r = b.gravar(&escritas)?;
        // A raiz é a última escrita do lote; tudo no lote entra junto ou nada entra.
        atual.versao = r["writeResults"].as_array().and_then(|l| l.last()).and_then(|w| w["updateTime"].as_str()).or(r["commitTime"].as_str()).map(String::from);
    }
    Ok(atual)
}

/// Apaga de vez tudo o que a conta tem na nuvem.
pub fn apagar_tudo(conta: &str, token: &str) -> Result<(), String> {
    let b = Banco::novo(conta, token)?;
    // O índice sai primeiro: se parar no meio, os computadores veem a nuvem vazia e enviam tudo de novo,
    // em vez de um índice que aponta para arquivos que não existem mais.
    b.gravar(&[json!({ "delete": b.raiz })])?;
    loop {
        let (_, r) = b.pedir(&format!("/contas/{}/arquivos?pageSize=300&mask.fieldPaths=nome", b.conta()), None)?;
        let docs: Vec<Value> = r["documents"].as_array().into_iter().flatten().filter_map(|d| Some(json!({ "delete": d["name"].as_str()? }))).collect();
        if docs.is_empty() {
            break;
        }
        b.gravar(&docs)?;
    }
    b.gravar(&[json!({ "delete": b.raiz })]).map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_a_configuracao_colada_do_firebase() {
        let js = "const firebaseConfig = {\n  apiKey: \"AIzaSy_a-1\",\n  authDomain: \"x.firebaseapp.com\",\n  projectId: \"ignis-1\",\n};";
        let p = ler_projeto(js).unwrap();
        assert_eq!((p.api_key.as_str(), p.project_id.as_str()), ("AIzaSy_a-1", "ignis-1"));
        assert_eq!(ler_projeto(r#"{"apiKey":"k","projectId":"p"}"#).unwrap().project_id, "p");
        for ruim in ["", "apiKey: \"\", projectId: \"p\"", "apiKey: \"k\""] {
            assert!(ler_projeto(ruim).is_none(), "{ruim}");
        }
    }

    #[test]
    fn texto_nao_escapa_da_configuracao_do_curl() {
        assert_eq!(aspas("a\"b\\c\nurl = \"x\""), r#""a\"b\\c\nurl = \"x\"""#);
    }

    #[test]
    fn marca_muda_com_o_conteudo() {
        assert_eq!(marca("ação"), marca("ação"));
        assert_ne!(marca("a"), marca("b"));
        assert_ne!(marca(""), marca("\0"));
    }

    #[test]
    fn erros_em_portugues() {
        assert!(em_palavras("WEAK_PASSWORD : Password should be at least 6 characters").contains("Senha fraca"));
        assert_eq!(em_palavras("INVALID_LOGIN_CREDENTIALS"), "Email ou senha incorretos.");
        assert_eq!(erro(&json!([{ "error": { "status": "ABORTED", "message": "x" } }])), ("ABORTED", "x"));
    }
}
