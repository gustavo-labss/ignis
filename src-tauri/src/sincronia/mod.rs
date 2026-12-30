//! Conta e sincronização: as mesmas anotações, tarefas, skills, bots e preferências em todos os computadores da pessoa.
//! Usar sem conta continua valendo; nesse caso nada sai deste computador.
//!
//! Uma sincronização tem três passos, chamados por src/sincronia.ts: buscar (rede), juntar (rápido, no disco) e enviar (rede).
//! Entre eles a interface grava o que falta e relê o que mudou.

mod cofre;
mod dados;
/// O espelho em `.md` tira a pasta do bot do mesmo jeito que a nuvem.
pub(crate) use dados::sem_pasta;
/// Ida e volta com a versão 0.7.0, que ainda se chama Icarus.
#[cfg(test)]
mod entre_versoes;
mod juntar;
mod nuvem;
/// As provas que a revisão do CTO pediu para o quadro e as marcas dele.
#[cfg(test)]
mod provas_cto_kanban;
/// As provas da segunda revisão do CTO.
#[cfg(test)]
mod provas_cto_kanban_2;
/// As provas da terceira revisão do CTO: falha no meio da troca do arquivo de marcas quebrado.
#[cfg(test)]
mod provas_cto_kanban_3;
/// As três sequências que travaram o segundo teste do QA.
#[cfg(test)]
mod provas_qa_kanban_2;

use crate::{bot, platform, status_dir};
use juntar::Arquivos;
use nuvem::{Raiz, Sessao, ENTRAR, MUDOU};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// Preferências da interface, que ficam no navegador do app: nome e JSON.
type Prefs = BTreeMap<String, String>;

/// A conta em uso neste computador.
#[derive(Serialize, Deserialize, Clone)]
struct Conta {
    id: String,
    email: String,
}

#[derive(Default)]
struct Memoria {
    /// Entrou, mas ainda falta confirmar o email ou escolher o que fazer com o que já está aqui.
    pendente: Option<Sessao>,
    token: Option<(String, String, Instant)>,
    /// O que veio da nuvem no `buscar`, e o que o `juntar` deixou para enviar.
    nuvem: Option<(Raiz, Arquivos)>,
    envio: Option<Arquivos>,
}
static MEMORIA: Mutex<Memoria> = Mutex::new(Memoria { pendente: None, token: None, nuvem: None, envio: None });

fn memoria() -> std::sync::MutexGuard<'static, Memoria> {
    MEMORIA.lock().unwrap_or_else(|e| e.into_inner())
}

fn conta(base: &Path) -> Option<Conta> {
    serde_json::from_str(&fs::read_to_string(base.join("conta.json")).ok()?).ok()
}

/// A conta em uso, para o espelho em `.md`: o id dela ou "sem conta".
pub(crate) fn conta_em_uso(base: &Path) -> Result<String, String> {
    match conta(base) {
        Some(c) => Ok(c.id),
        None if base.join("conta.json").exists() => Err("Não consegui ler qual é a conta em uso".into()),
        None => Ok(dados::SEM_CONTA.into()),
    }
}

fn guardar(arquivo: &Path, texto: &str) -> Result<(), String> {
    fs::create_dir_all(arquivo.parent().ok_or("Caminho inválido")?).map_err(|e| e.to_string())?;
    let tmp = arquivo.with_extension("tmp");
    fs::write(&tmp, texto).and_then(|()| fs::rename(&tmp, arquivo)).map_err(|e| format!("{}: {e}", arquivo.display()))
}

/// Token para falar com a nuvem, renovado quando está para vencer.
fn token(conta: &str) -> Result<String, String> {
    if let Some((_, t, _)) = memoria().token.as_ref().filter(|(c, _, ate)| c == conta && Instant::now() < *ate) {
        return Ok(t.clone());
    }
    let (t, vale, renovar) = nuvem::renovar(&cofre::ler(conta).ok_or(ENTRAR)?)?;
    cofre::guardar(conta, &renovar)?;
    memoria().token = Some((conta.into(), t.clone(), Instant::now() + Duration::from_secs(vale.saturating_sub(120))));
    Ok(t)
}

// ---------- Conta ----------

#[derive(Serialize)]
pub struct Estado {
    /// Há uma nuvem configurada neste IGNIS, e se ela veio com ele.
    nuvem: bool,
    embutida: bool,
    conta: Option<Conta>,
    computador: String,
}

#[tauri::command(async)]
pub fn conta_estado() -> Result<Estado, String> {
    Ok(Estado { nuvem: nuvem::projeto().is_some(), embutida: nuvem::embutido().is_some(), conta: conta(&status_dir()?), computador: platform::computador() })
}

/// Guarda a configuração do Firebase colada pelo usuário. Texto vazio tira.
#[tauri::command(async)]
pub fn conta_configurar(texto: String) -> Result<(), String> {
    let arquivo = status_dir()?.join("nuvem.json");
    if texto.trim().is_empty() {
        let _ = fs::remove_file(arquivo);
        return Ok(());
    }
    let p = nuvem::ler_projeto(&texto).ok_or("Não achei apiKey e projectId nesse texto.")?;
    guardar(&arquivo, &serde_json::to_string(&p).map_err(|e| e.to_string())?)
}

fn senha_serve(senha: &str) -> Result<(), String> {
    let ok = senha.chars().count() >= 8 && senha.chars().any(char::is_alphabetic) && senha.chars().any(|c| c.is_ascii_digit());
    if ok { Ok(()) } else { Err("Use pelo menos 8 caracteres, com letras e números.".into()) }
}

/// Cria a conta e manda o email de confirmação.
#[tauri::command(async)]
pub fn conta_criar(email: String, senha: String) -> Result<(), String> {
    senha_serve(&senha)?;
    let s = nuvem::criar(email.trim(), &senha)?;
    memoria().pendente = Some(s);
    Ok(())
}

/// Entra. Devolve se o email já foi confirmado.
#[tauri::command(async)]
pub fn conta_entrar(email: String, senha: String) -> Result<bool, String> {
    let s = nuvem::entrar(email.trim(), &senha)?;
    let ok = nuvem::confirmado(&s.token)?;
    memoria().pendente = Some(s);
    Ok(ok)
}

fn pendente() -> Result<String, String> {
    memoria().pendente.as_ref().map(|s| s.token.clone()).ok_or_else(|| "Entre de novo com seu email e senha.".into())
}

#[tauri::command(async)]
pub fn conta_reenviar() -> Result<(), String> {
    nuvem::pedir_confirmacao(&pendente()?)
}

#[tauri::command(async)]
pub fn conta_confirmada() -> Result<bool, String> {
    nuvem::confirmado(&pendente()?)
}

#[tauri::command(async)]
pub fn conta_senha(email: String) -> Result<(), String> {
    nuvem::redefinir_senha(email.trim())
}

#[derive(Serialize, Default)]
pub struct Troca {
    /// Há coisas feitas sem conta neste computador: é preciso escolher se vão para a conta.
    perguntar: bool,
    /// Preferências que passam a valer. Ausente: ficam as que estão.
    prefs: Option<Prefs>,
}

const PREFS: &str = "preferencias-guardadas.json";

/// Troca o que está em uso pelo que é de `para`, guardando o de agora como de `de`.
fn trocar(base: &Path, de: &str, para: &str, prefs: &Prefs) -> Result<Prefs, String> {
    dados::trocar_conta(base, de, para)?;
    guardar(&dados::guardado(base, de).join(PREFS), &serde_json::to_string(prefs).map_err(|e| e.to_string())?)?;
    Ok(fs::read_to_string(dados::guardado(base, para).join(PREFS)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default())
}

fn parado() -> Result<(), String> {
    if bot::rodando() { Err("Espere os bots terminarem antes de trocar de conta.".into()) } else { Ok(()) }
}

/// Passa a usar a conta em que se acabou de entrar. `levar` diz se o que foi feito sem conta vai para ela.
#[tauri::command(async)]
pub fn conta_usar(levar: Option<bool>, prefs: Prefs) -> Result<Troca, String> {
    let base = status_dir()?;
    parado()?;
    let (nova, renovar) = {
        let m = memoria();
        let s = m.pendente.as_ref().ok_or("Entre de novo com seu email e senha.")?;
        (Conta { id: s.id.clone(), email: s.email.clone() }, s.renovar.clone())
    };
    if !crate::safe_token(&nova.id, 128) {
        return Err("Resposta inesperada do servidor".into());
    }
    let atual = conta(&base);
    let conhecida = dados::guardado(&base, &nova.id).is_dir();
    let mut troca = Troca::default();
    match &atual {
        // Só entrou de novo na mesma conta.
        Some(c) if c.id == nova.id => {}
        Some(c) => troca.prefs = Some(trocar(&base, &c.id, &nova.id, &prefs)?),
        None if conhecida || levar == Some(false) => troca.prefs = Some(trocar(&base, dados::SEM_CONTA, &nova.id, &prefs)?),
        None if levar.is_none() && dados::tem_dados(&base) => return Ok(Troca { perguntar: true, prefs: None }),
        None => {}
    }
    cofre::guardar(&nova.id, &renovar)?;
    guardar(&base.join("conta.json"), &serde_json::to_string(&nova).map_err(|e| e.to_string())?)?;
    // O token da entrada pode ser de antes da confirmação do email: o próximo pedido busca um novo.
    *memoria() = Memoria::default();
    Ok(troca)
}

/// Sai da conta. O que é dela fica guardado neste computador e volta quando ela entrar de novo.
#[tauri::command(async)]
pub fn conta_sair(prefs: Prefs) -> Result<Prefs, String> {
    let base = status_dir()?;
    parado()?;
    let c = conta(&base).ok_or("Nenhuma conta em uso")?;
    let novas = trocar(&base, &c.id, dados::SEM_CONTA, &prefs)?;
    fs::remove_file(base.join("conta.json")).map_err(|e| e.to_string())?;
    let _ = cofre::apagar(&c.id);
    *memoria() = Memoria::default();
    Ok(novas)
}

/// Exclui a conta e tudo o que há dela na nuvem. O que está neste computador continua, como "sem conta".
#[tauri::command(async)]
pub fn conta_excluir(senha: String) -> Result<(), String> {
    let base = status_dir()?;
    let c = conta(&base).ok_or("Nenhuma conta em uso")?;
    // Pede a senha de novo: é irreversível, e o servidor só aceita excluir logo depois de entrar.
    let s = nuvem::entrar(&c.email, &senha)?;
    if s.id != c.id {
        return Err("Essa senha é de outra conta.".into());
    }
    nuvem::apagar_tudo(&c.id, &s.token)?;
    nuvem::excluir_conta(&s.token)?;
    let _ = cofre::apagar(&c.id);
    // Havia coisas de quando se usava sem conta: elas voltam, e as desta ficam guardadas ao lado.
    if fs::read_dir(dados::guardado(&base, dados::SEM_CONTA)).is_ok_and(|d| d.flatten().any(|e| e.file_name() != PREFS)) {
        dados::trocar_conta(&base, &format!("excluida-{}", c.id), dados::SEM_CONTA)?;
    }
    let _ = fs::remove_file(arquivo_base(&base, &c.id));
    fs::remove_file(base.join("conta.json")).map_err(|e| e.to_string())?;
    *memoria() = Memoria::default();
    Ok(())
}

// ---------- Sincronização ----------

/// A última versão que este computador e a nuvem tiveram em comum.
fn arquivo_base(base: &Path, conta: &str) -> PathBuf {
    base.join("sincronia").join(format!("{conta}.json"))
}

fn comum(base: &Path, conta: &str) -> Arquivos {
    fs::read_to_string(arquivo_base(base, conta)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn aqui(base: &Path, prefs: &Prefs) -> Result<dados::Retrato, String> {
    let mut r = dados::retrato(base)?;
    r.arquivos.extend(prefs.iter().map(|(k, v)| (format!("preferencias/{k}.json"), v.clone())).filter(|(k, _)| dados::conhecido(k)));
    Ok(r)
}

/// Mudou algo aqui desde a última sincronização?
#[tauri::command(async)]
pub fn sync_pendente(prefs: Prefs) -> Result<bool, String> {
    let base = status_dir()?;
    let Some(c) = conta(&base) else { return Ok(false) };
    let (r, comum) = (aqui(&base, &prefs)?, comum(&base, &c.id));
    let nomes: BTreeSet<&String> = r.arquivos.keys().chain(comum.keys()).filter(|n| !r.de_fora.contains(*n)).collect();
    Ok(nomes.into_iter().any(|n| r.arquivos.get(n) != comum.get(n)))
}

/// Primeiro passo: vê o que há na nuvem e baixa o que este computador não tem.
#[tauri::command(async)]
pub fn sync_buscar() -> Result<(), String> {
    let base = status_dir()?;
    let c = conta(&base).ok_or(ENTRAR)?;
    let t = token(&c.id)?;
    let raiz = nuvem::raiz(&c.id, &t)?;
    let comum = comum(&base, &c.id);
    // O que uma versão futura do IGNIS guardar fica no índice, sem ser mexido.
    let nomes: Vec<&String> = raiz.indice.keys().filter(|n| dados::conhecido(n)).collect();
    let igual = |n: &&&String| comum.get(**n).is_some_and(|t| Some(&nuvem::marca(t)) == raiz.indice.get(**n));
    let faltam: Vec<&String> = nomes.iter().filter(|n| !igual(n)).copied().collect();
    let mut la = if faltam.is_empty() { Arquivos::new() } else { nuvem::baixar(&c.id, &t, &raiz, &faltam)? };
    la.extend(nomes.iter().filter(igual).filter_map(|n| Some(((*n).clone(), comum.get(*n)?.clone()))));
    memoria().nuvem = Some((raiz, la));
    Ok(())
}

#[derive(Serialize)]
pub struct Resultado {
    /// Arquivos deste computador que mudaram: a interface precisa reler.
    mudou: Vec<String>,
    enviar: bool,
    /// Preferências que vieram diferentes.
    prefs: Prefs,
    avisos: Vec<String>,
}

/// Segundo passo: junta o que mudou nos dois lados e grava aqui. Rápido, sem rede.
#[tauri::command(async)]
pub fn sync_juntar(prefs: Prefs) -> Result<Resultado, String> {
    let base = status_dir()?;
    let c = conta(&base).ok_or(ENTRAR)?;
    let (raiz, mut la) = memoria().nuvem.clone().ok_or(MUDOU)?;
    let mut comum = comum_com(raiz.existe(), comum(&base, &c.id));
    let retrato = aqui(&base, &prefs)?;
    let daqui = retrato.arquivos;
    // O que não dá para ler aqui fica como está nos dois lados.
    let mut intocados = Arquivos::new();
    for n in &retrato.de_fora {
        comum.remove(n);
        if let Some(t) = la.remove(n) {
            intocados.insert(n.clone(), t);
        }
    }
    proteger(&mut comum, &daqui);
    let junto = juntar::juntar(&comum, &daqui, &la, &platform::computador());
    if junto.arquivos != daqui {
        copia_do_dia(&base, &daqui)?;
    }
    let (mudou, do_disco) = dados::aplicar(&base, &daqui, &junto.arquivos)?;
    let mut avisos = junto.avisos;
    avisos.extend(do_disco);
    let novas = |k: &String, v: &String| k.starts_with("preferencias/") && daqui.get(k) != Some(v);
    let prefs = junto.arquivos.iter().filter(|(k, v)| novas(k, v)).map(|(k, v)| (k["preferencias/".len()..].trim_end_matches(".json").to_string(), v.clone())).collect();
    let mut depois = junto.arquivos;
    depois.extend(intocados.clone());
    la.extend(intocados);
    let enviar = depois != la;
    let mut m = memoria();
    if let Some(n) = m.nuvem.as_mut() {
        n.1 = la;
    }
    m.envio = Some(depois);
    Ok(Resultado { mudou, enviar, prefs, avisos })
}

/// Terceiro passo: envia o que falta na nuvem. `MUDOU`: o outro computador gravou nesse meio-tempo, e é preciso recomeçar.
#[tauri::command(async)]
pub fn sync_enviar() -> Result<(), String> {
    let base = status_dir()?;
    let c = conta(&base).ok_or(ENTRAR)?;
    let (raiz, la, depois) = {
        let mut m = memoria();
        let (raiz, la) = m.nuvem.take().ok_or(MUDOU)?;
        (raiz, la, m.envio.take().ok_or(MUDOU)?)
    };
    if la != depois {
        nuvem::enviar(&c.id, &token(&c.id)?, &raiz, &la, &depois, &platform::computador())?;
    }
    guardar(&arquivo_base(&base, &c.id), &serde_json::to_string(&depois).map_err(|e| e.to_string())?)
}

/// Nuvem sem nada desta conta não quer dizer que o usuário apagou tudo no outro computador: pode ser uma exclusão de
/// conta que parou no meio. Sem a versão comum, o que está aqui fica e sobe de novo.
fn comum_com(nuvem_existe: bool, comum: Arquivos) -> Arquivos {
    if nuvem_existe { comum } else { Arquivos::new() }
}

/// Uma categoria inteira sumiu daqui (pasta apagada, disco com problema): em vez de apagar na nuvem, ela volta de lá.
/// O quadro e as marcas dele são um arquivo só cada um: basta esse arquivo sumir daqui para a regra valer.
fn proteger(comum: &mut Arquivos, daqui: &Arquivos) {
    comum.retain(|k, _| !k.starts_with("preferencias/") || daqui.contains_key(k));
    for tipo in ["daily/", "notas/", "skills/", "quadros/", "bots/", "kanban.json", crate::board::MARCAS] {
        let tinha = comum.keys().filter(|k| k.starts_with(tipo)).count();
        let minimo = if tipo.ends_with('/') { 3 } else { 1 };
        if tinha >= minimo && !daqui.keys().any(|k| k.starts_with(tipo)) {
            comum.retain(|k, _| !k.starts_with(tipo));
        }
    }
}

const COPIAS: usize = 15;

/// Uma cópia por dia do que havia aqui, antes da primeira mudança que vem de fora.
fn copia_do_dia(base: &Path, daqui: &Arquivos) -> Result<(), String> {
    let dir = base.join("copias");
    let hoje = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs() / 86_400);
    let arquivo = dir.join(format!("{}.json", data(hoje)));
    if arquivo.exists() || daqui.is_empty() {
        return Ok(());
    }
    guardar(&arquivo, &serde_json::to_string_pretty(daqui).map_err(|e| e.to_string())?)?;
    let mut velhas: Vec<PathBuf> = fs::read_dir(&dir).into_iter().flatten().flatten().map(|e| e.path()).collect();
    velhas.sort();
    for v in velhas.iter().rev().skip(COPIAS) {
        let _ = fs::remove_file(v);
    }
    Ok(())
}

/// AAAA-MM-DD a partir dos dias desde 1970.
fn data(dias: u64) -> String {
    let z = dias as i64 + 719_468;
    let era = z / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let (d, m) = (doy - (153 * mp + 2) / 5 + 1, if mp < 10 { mp + 3 } else { mp - 9 });
    format!("{:04}-{m:02}-{d:02}", yoe + era * 400 + i64::from(m <= 2))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn data_da_copia() {
        assert_eq!((data(0), data(20_815), data(19_782)), ("1970-01-01".into(), "2026-12-28".into(), "2024-02-29".into()));
    }

    #[test]
    fn senha_minima() {
        for ruim in ["", "abc123", "abcdefgh", "12345678"] {
            assert!(senha_serve(ruim).is_err(), "{ruim}");
        }
        assert!(senha_serve("senha com ação 1").is_ok());
    }

    #[test]
    fn nuvem_apagada_nao_apaga_o_que_esta_aqui() {
        let daqui: Arquivos = [("notas/1.md", "x"), ("kanban.json", "{}")].map(|(k, v)| (k.to_string(), v.to_string())).into();
        let nada = Arquivos::new();
        // Conta excluída pela metade: a nuvem sumiu, mas este computador ainda lembra da última sincronização.
        assert_eq!(juntar::juntar(&comum_com(false, daqui.clone()), &daqui, &nada, "pc").arquivos, daqui);
        // Com a nuvem no lugar, apagar no outro computador continua valendo.
        assert!(juntar::juntar(&comum_com(true, daqui.clone()), &daqui, &nada, "pc").arquivos.is_empty());
    }

    #[test]
    fn pasta_que_sumiu_nao_apaga_a_nuvem() {
        let a = |l: &[&str]| l.iter().map(|k| (k.to_string(), "x".to_string())).collect::<Arquivos>();
        let mut comum = a(&["notas/1.md", "notas/2.md", "notas/3.md", "skills/a.md"]);
        proteger(&mut comum, &a(&[]));
        assert_eq!(comum, a(&["skills/a.md"]));
        // Apagar parte, ou as poucas que havia, vale.
        let mut comum = a(&["notas/1.md", "notas/2.md", "notas/3.md"]);
        proteger(&mut comum, &a(&["notas/1.md"]));
        assert_eq!(comum.len(), 3);
    }
}
