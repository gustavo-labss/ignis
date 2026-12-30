//! Várias contas do Claude no IGNIS.
//!
//! Quem troca de conta é o usuário, com um clique; o IGNIS nunca troca sozinho. A conta escolhida
//! vale para os bots e para os terminais do Claude abertos daí em diante; um terminal já aberto
//! continua na conta em que abriu.
//!
//! O que fica no disco é deste computador: `<dados>/contas-claude/contas.json` com a conta em uso,
//! a conta fixada em cada bot e a lista de contas, e uma pasta por conta ao lado. Nada disso vai
//! para a nuvem nem para a troca de conta do IGNIS (ver `sincronia/dados.rs`): levaria login.

mod entrar;
mod pasta;

pub use pasta::Ambiente;

use crate::{platform, status_dir};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

/// A conta de sempre, a que está em `~/.claude`. Não pode ser removida.
pub const PRINCIPAL: &str = "principal";
/// Pasta das contas, dentro da pasta de dados. O nome `contas/` já é da troca de conta do IGNIS.
const PASTA: &str = "contas-claude";
/// Para onde vai a pasta de uma conta removida: nada do usuário é apagado.
const EXCLUIDAS: &str = "contas-claude-excluidas";
const ARQUIVO: &str = "contas.json";
/// Avisa todas as janelas de qualquer mudança nas contas.
const EVENTO: &str = "contas-claude";

/// Uma conta, como fica gravada.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Conta {
    pub id: String,
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub plano: String,
    /// Organização do login: com o mesmo email, é ela que diz se a conta é a mesma.
    #[serde(default)]
    pub org: String,
}

/// O arquivo `contas.json`.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Registro {
    /// Conta usada nos próximos pedidos.
    pub em_uso: String,
    /// Conta fixada em cada bot. Sem entrada, o bot usa a que estiver em uso.
    pub bots: BTreeMap<String, String>,
    pub contas: Vec<Conta>,
}

/// Uma conta como a tela a mostra.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ContaNaTela {
    pub id: String,
    pub email: String,
    pub plano: String,
    /// `None` enquanto o login ainda não foi conferido nesta sessão.
    pub conectada: Option<bool>,
}

/// O que a tela recebe a cada mudança.
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Estado {
    pub em_uso: String,
    pub contas: Vec<ContaNaTela>,
    pub bots: BTreeMap<String, String>,
}

/// Uma gravação por vez: duas janelas podem mexer nas contas ao mesmo tempo.
static TRAVA: Mutex<()> = Mutex::new(());
/// Quem estava conectada na última conferência desta sessão. Não vai para o disco.
static CONECTADAS: Mutex<BTreeMap<String, bool>> = Mutex::new(BTreeMap::new());

/// Id de conta: o mesmo que os scripts de consumo aceitam em `IGNIS_CONTA` (ver usage.rs).
pub fn id_valido(id: &str) -> bool {
    !id.is_empty() && id.len() <= 40 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

fn base() -> Result<PathBuf, String> {
    Ok(status_dir()?.join(PASTA))
}

/// A pasta de uma conta. `None` na principal, que usa a pasta de sempre do Claude Code.
pub fn pasta_da_conta(base: &Path, id: &str) -> Result<Option<PathBuf>, String> {
    if id == PRINCIPAL {
        return Ok(None);
    }
    if !id_valido(id) {
        return Err("Conta inválida".into());
    }
    Ok(Some(base.join(id)))
}

// ---------- O arquivo ----------

/// O arquivo atual não dá para entender: guarda uma cópia ao lado antes de refazê-lo.
fn guardar_ilegivel(arquivo: &Path) {
    let agora = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis());
    let _ = fs::copy(arquivo, arquivo.with_extension(format!("ilegivel-{agora}")));
}

/// A principal sempre existe e vem primeiro; o que aponta para conta que sumiu volta para ela.
fn arrumar(r: &mut Registro) {
    r.contas.retain(|c| id_valido(&c.id));
    r.contas.dedup_by(|a, b| a.id == b.id);
    match r.contas.iter().position(|c| c.id == PRINCIPAL) {
        Some(i) => r.contas[..=i].rotate_right(1),
        None => r.contas.insert(0, Conta { id: PRINCIPAL.into(), ..Conta::default() }),
    }
    let existe: Vec<String> = r.contas.iter().map(|c| c.id.clone()).collect();
    if !existe.contains(&r.em_uso) {
        r.em_uso = PRINCIPAL.into();
    }
    r.bots.retain(|_, conta| existe.contains(conta));
}

fn ler(base: &Path) -> Registro {
    let arquivo = base.join(ARQUIVO);
    let texto = fs::read_to_string(&arquivo).unwrap_or_default();
    let mut r = if texto.trim().is_empty() {
        Registro::default()
    } else {
        serde_json::from_str(&texto).unwrap_or_else(|_| {
            guardar_ilegivel(&arquivo);
            Registro::default()
        })
    };
    arrumar(&mut r);
    r
}

/// Grava em arquivo temporário e troca: nem falta de disco nem queda de energia perdem o que havia.
fn gravar(base: &Path, r: &Registro) -> Result<(), String> {
    fs::create_dir_all(base).map_err(|e| format!("Não consegui criar {}: {e}", platform::shown(base)))?;
    let (arquivo, tmp) = (base.join(ARQUIVO), base.join(format!("{ARQUIVO}.tmp")));
    let texto = serde_json::to_string_pretty(r).map_err(|e| e.to_string())?;
    fs::write(&tmp, texto).map_err(|e| format!("Não consegui gravar as contas: {e}"))?;
    fs::rename(&tmp, &arquivo).map_err(|e| format!("Não consegui gravar as contas: {e}"))
}

/// Lê, muda e grava com a trava segurada; devolve o estado novo.
fn mudar<T>(f: impl FnOnce(&Path, &mut Registro) -> Result<T, String>) -> Result<(T, Estado), String> {
    let _trava = TRAVA.lock().unwrap_or_else(|e| e.into_inner());
    let base = base()?;
    let mut r = ler(&base);
    let saida = f(&base, &mut r)?;
    arrumar(&mut r);
    gravar(&base, &r)?;
    Ok((saida, estado(&r)))
}

fn agora() -> Registro {
    let _trava = TRAVA.lock().unwrap_or_else(|e| e.into_inner());
    base().map(|b| ler(&b)).unwrap_or_default()
}

fn estado(r: &Registro) -> Estado {
    let conhecidas = CONECTADAS.lock().unwrap_or_else(|e| e.into_inner());
    Estado {
        em_uso: r.em_uso.clone(),
        bots: r.bots.clone(),
        contas: r
            .contas
            .iter()
            .map(|c| ContaNaTela { id: c.id.clone(), email: c.email.clone(), plano: c.plano.clone(), conectada: conhecidas.get(&c.id).copied() })
            .collect(),
    }
}

fn avisar(app: &AppHandle, estado: &Estado) {
    let _ = app.emit(EVENTO, estado);
}

// ---------- Qual conta vale ----------

/// A conta em uso agora.
pub fn em_uso() -> String {
    agora().em_uso
}

/// Todas as contas cadastradas, a principal primeiro.
pub fn ids() -> Vec<String> {
    agora().contas.into_iter().map(|c| c.id).collect()
}

/// A conta com que um bot roda: a fixada nele ou a que estiver em uso.
pub fn do_bot(bot: &str) -> String {
    let r = agora();
    r.bots.get(bot).cloned().unwrap_or(r.em_uso)
}

/// Deixa a pasta da conta pronta e devolve o ambiente do Claude Code.
/// Na principal nunca há o que preparar, então ela nunca falha.
pub fn ambiente(id: &str) -> Result<Ambiente, String> {
    let pasta = pasta_da_conta(&base()?, id)?;
    if let Some(pasta) = &pasta {
        pasta::preparar(pasta, &pasta::claude_home()?)?;
    }
    Ok(pasta::ambiente_da_conta(id, pasta.as_deref()))
}

/// O ambiente da conta de um bot.
pub fn ambiente_do_bot(bot: &str) -> Result<Ambiente, String> {
    ambiente(&do_bot(bot))
}

impl Ambiente {
    /// Põe o processo na conta.
    pub fn aplicar(&self, cmd: &mut std::process::Command) {
        for (chave, valor) in &self.por {
            cmd.env(chave, valor);
        }
        for chave in &self.tirar {
            cmd.env_remove(chave);
        }
    }

    /// O mesmo, no terminal com PTY.
    pub fn aplicar_no_terminal(&self, cmd: &mut portable_pty::CommandBuilder) {
        for (chave, valor) in &self.por {
            cmd.env(chave, valor);
        }
        for chave in &self.tirar {
            cmd.env_remove(chave);
        }
    }
}

// ---------- Conferir o login ----------

/// "max_20x" vira "Max 20x".
fn plano_bonito(bruto: &str) -> String {
    bruto
        .split(['_', '-', ' '])
        .filter(|p| !p.is_empty())
        .map(|p| {
            let mut c = p.chars();
            match c.next() {
                Some(primeira) => primeira.to_uppercase().collect::<String>() + c.as_str(),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

/// O que `claude auth status --json` conta sobre uma conta.
fn do_json_do_status(json: &str) -> Option<(bool, String, String, String)> {
    let v: serde_json::Value = serde_json::from_str(json.trim()).ok()?;
    let texto = |chave: &str| v.get(chave).and_then(serde_json::Value::as_str).unwrap_or_default().to_string();
    let plano = [texto("subscriptionType"), texto("planTier")].into_iter().find(|p| !p.is_empty()).unwrap_or_default();
    Some((v.get("loggedIn")?.as_bool().unwrap_or(false), texto("email"), plano_bonito(&plano), texto("orgId")))
}

/// Pergunta ao Claude Code quem está conectado nessa conta. `None` quando nem deu para perguntar.
fn conferir_uma(id: &str) -> Option<(bool, String, String, String)> {
    let ambiente = ambiente(id).ok()?;
    let linha = platform::claude_command();
    let mut cmd = platform::background(&linha[0]);
    cmd.args(&linha[1..]).args(["auth", "status", "--json"]);
    ambiente.aplicar(&mut cmd);
    // Sem login ele sai com código 1, mas o JSON vem assim mesmo: o que vale é a saída.
    let saida = cmd.output().ok()?;
    do_json_do_status(&String::from_utf8_lossy(&saida.stdout))
}

/// Confere todas as contas ao mesmo tempo e guarda o que mudou.
fn conferir_todas(r: &mut Registro) {
    let ids: Vec<String> = r.contas.iter().map(|c| c.id.clone()).collect();
    let achados: Vec<(String, Option<(bool, String, String, String)>)> = std::thread::scope(|escopo| {
        let tarefas: Vec<_> = ids.iter().map(|id| escopo.spawn(move || (id.clone(), conferir_uma(id)))).collect();
        tarefas.into_iter().filter_map(|t| t.join().ok()).collect()
    });
    let mut conhecidas = CONECTADAS.lock().unwrap_or_else(|e| e.into_inner());
    for (id, achado) in achados {
        let Some((conectada, email, plano, org)) = achado else { continue };
        conhecidas.insert(id.clone(), conectada);
        let Some(conta) = r.contas.iter_mut().find(|c| c.id == id) else { continue };
        if conectada {
            (conta.email, conta.plano, conta.org) = (email, plano, org);
        }
    }
}

// ---------- Comandos ----------

#[tauri::command(async)]
pub fn contas_claude_listar(conferir: bool, app: AppHandle) -> Result<Estado, String> {
    if !conferir {
        return Ok(estado(&agora()));
    }
    let (_, estado) = mudar(|_, r| {
        conferir_todas(r);
        Ok(())
    })?;
    avisar(&app, &estado);
    Ok(estado)
}

#[tauri::command(async)]
pub fn contas_claude_usar(id: String, app: AppHandle) -> Result<Estado, String> {
    let (_, estado) = mudar(|_, r| {
        if !r.contas.iter().any(|c| c.id == id) {
            return Err("Essa conta não existe mais.".into());
        }
        r.em_uso = id;
        Ok(())
    })?;
    avisar(&app, &estado);
    Ok(estado)
}

#[tauri::command(async)]
pub fn contas_claude_do_bot(bot: String, conta: Option<String>, app: AppHandle) -> Result<Estado, String> {
    let (_, estado) = mudar(|_, r| {
        match conta.filter(|c| !c.is_empty()) {
            None => {
                r.bots.remove(&bot);
            }
            Some(conta) => {
                if !r.contas.iter().any(|c| c.id == conta) {
                    return Err("Essa conta não existe mais.".into());
                }
                r.bots.insert(bot.clone(), conta);
            }
        }
        Ok(())
    })?;
    avisar(&app, &estado);
    Ok(estado)
}

/// Id livre para uma conta nova. Uma pasta que sobrou de uma tentativa cancelada é reaproveitada.
fn proximo_id(base: &Path, r: &Registro) -> String {
    let ocupado = |id: &str| r.contas.iter().any(|c| c.id == id);
    for n in 2..1000 {
        let id = format!("c{n}");
        if !ocupado(&id) {
            return id;
        }
    }
    let _ = base;
    format!("c{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs()))
}

/// Esta conta é a mesma de outra que já está cadastrada?
fn mesma_de_outra(r: &Registro, id: &str, email: &str, org: &str) -> Option<String> {
    if email.is_empty() {
        return None;
    }
    r.contas
        .iter()
        .find(|c| c.id != id && c.email.eq_ignore_ascii_case(email) && c.org == org)
        .map(|c| c.email.clone())
}

#[tauri::command(async)]
pub fn contas_claude_entrar(id: Option<String>, email: Option<String>, app: AppHandle) -> Result<ContaNaTela, String> {
    let email = email.map(|e| e.trim().to_string()).filter(|e| !e.is_empty());
    if let Some(e) = &email {
        if e.len() > 254 || !e.contains('@') || e.contains(char::is_whitespace) {
            return Err("Esse endereço de e-mail não parece certo.".into());
        }
    }
    // Conta nova: escolhe o id e já deixa a pasta pronta, sem cadastrar nada ainda.
    let (id, nova) = match id.filter(|i| !i.is_empty()) {
        Some(id) => {
            if !agora().contas.iter().any(|c| c.id == id) {
                return Err("Essa conta não existe mais.".into());
            }
            (id, false)
        }
        None => {
            let base = base()?;
            (proximo_id(&base, &agora()), true)
        }
    };
    let ambiente = ambiente(&id)?;
    entrar::entrar(&app, &ambiente, email.as_deref())?;

    let Some((conectada, email, plano, org)) = conferir_uma(&id) else {
        return Err("O login terminou, mas não consegui conferir a conta. Tente conferir de novo na lista.".into());
    };
    if !conectada {
        return Err("O login terminou sem conectar a conta. Tente de novo.".into());
    }
    let (conta, estado) = mudar(|_, r| {
        if let Some(outra) = mesma_de_outra(r, &id, &email, &org) {
            // A pasta fica para a próxima tentativa: sem cadastro, ela é reaproveitada.
            return Err(format!("O navegador entrou na mesma conta que o IGNIS já tem ({outra}). Saia dela no navegador, entre na outra assinatura e tente de novo."));
        }
        let conta = Conta { id: id.clone(), email, plano, org };
        match r.contas.iter_mut().find(|c| c.id == id) {
            Some(antiga) => *antiga = conta.clone(),
            None => r.contas.push(conta.clone()),
        }
        Ok(conta)
    })?;
    CONECTADAS.lock().unwrap_or_else(|e| e.into_inner()).insert(conta.id.clone(), true);
    let estado = Estado { contas: estado.contas.clone(), ..estado };
    avisar(&app, &estado);
    let _ = nova;
    Ok(ContaNaTela { id: conta.id, email: conta.email, plano: conta.plano, conectada: Some(true) })
}

#[tauri::command]
pub fn contas_claude_codigo(codigo: String) -> Result<(), String> {
    entrar::codigo(&codigo)
}

#[tauri::command]
pub fn contas_claude_cancelar() {
    entrar::cancelar();
}

#[tauri::command(async)]
pub fn contas_claude_remover(id: String, app: AppHandle) -> Result<Estado, String> {
    if id == PRINCIPAL {
        return Err("A conta principal é a do Claude Code deste computador: ela não sai daqui.".into());
    }
    if crate::bot::rodando() {
        return Err("Há bot trabalhando agora. Espere ele terminar, ou pare, antes de remover uma conta.".into());
    }
    // Sair da conta antes de guardar a pasta: o login do Mac fica no Chaveiro, fora dela.
    if let Ok(ambiente) = ambiente(&id) {
        let linha = platform::claude_command();
        let mut cmd = platform::background(&linha[0]);
        cmd.args(&linha[1..]).args(["auth", "logout"]);
        ambiente.aplicar(&mut cmd);
        let _ = cmd.output();
    }
    let (_, estado) = mudar(|base, r| {
        if !r.contas.iter().any(|c| c.id == id) {
            return Err("Essa conta não existe mais.".into());
        }
        if let Some(pasta) = pasta_da_conta(base, &id)? {
            if pasta.is_dir() {
                let quando = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
                let guardada = base.with_file_name(EXCLUIDAS).join(format!("{id}-{quando}"));
                fs::create_dir_all(guardada.parent().unwrap_or(base)).map_err(|e| e.to_string())?;
                fs::rename(&pasta, &guardada).map_err(|e| format!("Não consegui tirar a pasta da conta: {e}. Feche os terminais abertos nela e tente de novo."))?;
            }
        }
        r.contas.retain(|c| c.id != id);
        Ok(())
    })?;
    CONECTADAS.lock().unwrap_or_else(|e| e.into_inner()).remove(&id);
    avisar(&app, &estado);
    Ok(estado)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rascunho(nome: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ignis-registro-{nome}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn conta(id: &str, email: &str) -> Conta {
        Conta { id: id.into(), email: email.into(), plano: "Pro".into(), org: "org-1".into() }
    }

    #[test]
    fn a_principal_existe_sempre_e_vem_na_frente() {
        let mut r = Registro { em_uso: "c9".into(), bots: BTreeMap::new(), contas: vec![conta("c2", "a@b.c")] };
        arrumar(&mut r);
        assert_eq!(r.contas.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), [PRINCIPAL, "c2"]);
        // Em uso numa conta que não existe: volta para a principal.
        assert_eq!(r.em_uso, PRINCIPAL);

        // Já na lista, mas fora de ordem: sobe para a frente sem perder o que tem.
        let mut r = Registro { em_uso: "c2".into(), bots: BTreeMap::new(), contas: vec![conta("c2", "a@b.c"), conta(PRINCIPAL, "p@b.c")] };
        arrumar(&mut r);
        assert_eq!(r.contas.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), [PRINCIPAL, "c2"]);
        assert_eq!((r.em_uso.as_str(), r.contas[0].email.as_str()), ("c2", "p@b.c"));
    }

    #[test]
    fn id_estranho_nao_entra_e_bot_de_conta_que_sumiu_volta_para_a_em_uso() {
        let mut r = Registro {
            em_uso: PRINCIPAL.into(),
            bots: BTreeMap::from([("b1".into(), "c2".into()), ("b2".into(), "sumiu".into())]),
            contas: vec![conta("c2", "a@b.c"), conta("../fora", "x@b.c"), conta("com.ponto", "y@b.c")],
        };
        arrumar(&mut r);
        assert_eq!(r.contas.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), [PRINCIPAL, "c2"]);
        assert_eq!(r.bots.keys().collect::<Vec<_>>(), ["b1"]);
    }

    #[test]
    fn o_arquivo_ilegivel_e_guardado_antes_de_ser_refeito() {
        let base = rascunho("ilegivel");
        fs::write(base.join(ARQUIVO), "{isto não é json").unwrap();
        let r = ler(&base);
        assert_eq!(r.em_uso, PRINCIPAL);
        gravar(&base, &r).unwrap();
        let copias: Vec<_> = fs::read_dir(&base).unwrap().flatten().filter(|e| e.file_name().to_string_lossy().contains(".ilegivel-")).collect();
        assert_eq!(copias.len(), 1);
        assert_eq!(fs::read_to_string(copias[0].path()).unwrap(), "{isto não é json");
        // E o que foi gravado é lido de volta inteiro.
        let mut r = ler(&base);
        r.contas.push(conta("c2", "a@b.c"));
        r.em_uso = "c2".into();
        r.bots.insert("b1".into(), "c2".into());
        gravar(&base, &r).unwrap();
        let lido = ler(&base);
        assert_eq!((lido.em_uso.as_str(), lido.contas.len(), lido.bots["b1"].as_str()), ("c2", 2, "c2"));
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn a_pasta_da_conta_nao_sai_do_lugar_dela() {
        let base = Path::new("/dados/contas-claude");
        assert_eq!(pasta_da_conta(base, PRINCIPAL).unwrap(), None);
        assert_eq!(pasta_da_conta(base, "c2").unwrap(), Some(base.join("c2")));
        for ruim in ["..", ".", "a/b", "a\\b", "com.ponto", "com_sublinhado", "", "c2 "] {
            assert!(pasta_da_conta(base, ruim).is_err(), "{ruim}");
        }
    }

    #[test]
    fn so_o_mesmo_email_na_mesma_organizacao_conta_como_repetido() {
        let r = Registro { em_uso: PRINCIPAL.into(), bots: BTreeMap::new(), contas: vec![conta(PRINCIPAL, "eu@exemplo.com")] };
        assert_eq!(mesma_de_outra(&r, "c2", "eu@exemplo.com", "org-1"), Some("eu@exemplo.com".into()));
        assert_eq!(mesma_de_outra(&r, "c2", "EU@exemplo.com", "org-1"), Some("eu@exemplo.com".into()));
        // Mesmo email noutra organização é outra assinatura.
        assert_eq!(mesma_de_outra(&r, "c2", "eu@exemplo.com", "org-2"), None);
        assert_eq!(mesma_de_outra(&r, "c2", "outra@exemplo.com", "org-1"), None);
        // Entrar de novo na mesma conta não é repetir.
        assert_eq!(mesma_de_outra(&r, PRINCIPAL, "eu@exemplo.com", "org-1"), None);
    }

    #[test]
    fn o_id_novo_nao_pisa_numa_conta_que_ja_existe() {
        let base = Path::new("/dados/contas-claude");
        let r = Registro { em_uso: PRINCIPAL.into(), bots: BTreeMap::new(), contas: vec![conta(PRINCIPAL, ""), conta("c2", "a@b.c")] };
        assert_eq!(proximo_id(base, &r), "c3");
        assert!(id_valido(&proximo_id(base, &Registro::default())));
    }

    #[test]
    fn le_o_status_do_claude_code() {
        let json = r#"{"loggedIn":true,"email":"pessoa@exemplo.com","orgId":"org-1","subscriptionType":"max_20x","planTier":"max"}"#;
        assert_eq!(do_json_do_status(json), Some((true, "pessoa@exemplo.com".into(), "Max 20x".into(), "org-1".into())));
        // Sem login o JSON vem assim mesmo, e é só isso que importa.
        assert_eq!(do_json_do_status(r#"{"loggedIn":false}"#), Some((false, String::new(), String::new(), String::new())));
        assert_eq!(do_json_do_status("não é json"), None);
        assert_eq!(plano_bonito("pro"), "Pro");
        assert_eq!(plano_bonito(""), "");
    }
}
