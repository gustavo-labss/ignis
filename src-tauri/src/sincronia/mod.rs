//! Conta e sincronização: as mesmas anotações, tarefas, skills, bots e preferências em todos os computadores da pessoa.
//! Usar sem conta continua valendo; nesse caso nada sai deste computador.
//!
//! Uma sincronização tem três passos, chamados por src/sincronia.ts: buscar (rede), juntar (rápido, no disco) e enviar (rede).
//! Entre eles a interface grava o que falta e relê o que mudou.

mod cofre;
mod copias;
mod dados;
/// Ida e volta com a versão 0.7.0, que ainda se chama Icarus.
#[cfg(test)]
mod entre_versoes;
/// Dois computadores quando um arquivo não dá para ler ou está fora de formato.
#[cfg(test)]
mod estragado;
/// Ida e volta entre dois computadores, com imagens, sem tocar na nuvem de verdade.
#[cfg(test)]
mod ida_e_volta;
pub mod ilegivel;
mod imagens;
mod juntar;
mod nuvem;
mod passo;
mod saidas;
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
    /// O que veio da nuvem no `buscar`, e o que o `juntar` deixou para enviar. O id da conta vai junto:
    /// se ela trocar no meio do caminho, o passo seguinte recomeça em vez de misturar duas contas.
    nuvem: Option<(String, Raiz, Arquivos)>,
    envio: Option<(String, Arquivos, Arquivos)>,
    /// Avisos de uma junção que parou no meio depois de já ter mexido em arquivo daqui. Ficam esperando
    /// `sync_avisos`: o erro sozinho não conta o que foi feito antes da parada.
    avisos: Vec<String>,
}
static MEMORIA: Mutex<Memoria> = Mutex::new(Memoria { pendente: None, token: None, nuvem: None, envio: None, avisos: Vec::new() });

fn memoria() -> std::sync::MutexGuard<'static, Memoria> {
    MEMORIA.lock().unwrap_or_else(|e| e.into_inner())
}

fn conta(base: &Path) -> Option<Conta> {
    serde_json::from_str(&fs::read_to_string(base.join("conta.json")).ok()?).ok()
}

/// Deixa a pasta (0700) ou o arquivo (0600) só para o dono do computador: o que a sincronização guarda é o
/// conteúdo do usuário. No Windows a pasta do usuário já não é de outros.
pub(super) fn so_do_dono(caminho: &Path, modo: u32) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(caminho, fs::Permissions::from_mode(modo));
    }
    #[cfg(not(unix))]
    let _ = (caminho, modo);
}

fn guardar(arquivo: &Path, texto: &str) -> Result<(), String> {
    let pasta = arquivo.parent().ok_or("Caminho inválido")?;
    fs::create_dir_all(pasta).map_err(|e| e.to_string())?;
    so_do_dono(pasta, 0o700);
    let tmp = arquivo.with_extension("tmp");
    fs::write(&tmp, texto).map_err(|e| format!("{}: {e}", arquivo.display()))?;
    so_do_dono(&tmp, 0o600);
    fs::rename(&tmp, arquivo).map_err(|e| format!("{}: {e}", arquivo.display()))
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
/// `firmar` anota qual conta passa a valer e roda logo depois das pastas: fechar o app no meio não
/// pode deixar o nome de uma conta sobre a pasta de outra. Se ela falhar, as pastas voltam.
fn trocar(base: &Path, de: &str, para: &str, prefs: &Prefs, firmar: impl Fn() -> Result<(), String>) -> Result<Prefs, String> {
    dados::trocar_conta(base, de, para)?;
    if let Err(e) = firmar() {
        let _ = dados::trocar_conta(base, para, de);
        return Err(e);
    }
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
    bot::close_browsers();
    let (nova, renovar) = {
        let m = memoria();
        let s = m.pendente.as_ref().ok_or("Entre de novo com seu email e senha.")?;
        (Conta { id: s.id.clone(), email: s.email.clone() }, s.renovar.clone())
    };
    if !crate::safe_token(&nova.id, 128) {
        return Err("Resposta inesperada do servidor".into());
    }
    let troca = usar_com(&base, &nova, &renovar, levar, &prefs, cofre::guardar)?;
    if !troca.perguntar {
        // O token da entrada pode ser de antes da confirmação do email: o próximo pedido busca um novo.
        *memoria() = Memoria::default();
    }
    Ok(troca)
}

/// O que `conta_usar` faz no disco. `no_cofre` entra por parâmetro para o teste não tocar no cofre real.
fn usar_com(
    base: &Path,
    nova: &Conta,
    renovar: &str,
    levar: Option<bool>,
    prefs: &Prefs,
    no_cofre: impl Fn(&str, &str) -> Result<(), String>,
) -> Result<Troca, String> {
    let atual = conta(base);
    let conhecida = dados::guardado(base, &nova.id).is_dir();
    // Falta escolher se o que foi feito sem conta vai para ela: nada muda ainda, nem no cofre.
    if atual.is_none() && !conhecida && levar.is_none() && dados::tem_dados(base) {
        return Ok(Troca { perguntar: true, prefs: None });
    }
    // O cofre primeiro: recusado ou travado, as pastas ficam onde estão. Trocadas antes, a conta
    // anotada em conta.json ficaria usando a pasta da outra, e o que é de uma subiria para a outra.
    no_cofre(&nova.id, renovar)?;
    let texto = serde_json::to_string(nova).map_err(|e| e.to_string())?;
    let firmar = || guardar(&base.join("conta.json"), &texto);
    let mut troca = Troca::default();
    match &atual {
        // Só entrou de novo na mesma conta.
        Some(c) if c.id == nova.id => firmar()?,
        Some(c) => troca.prefs = Some(trocar(base, &c.id, &nova.id, prefs, &firmar)?),
        None if conhecida || levar == Some(false) => troca.prefs = Some(trocar(base, dados::SEM_CONTA, &nova.id, prefs, &firmar)?),
        None => firmar()?,
    }
    Ok(troca)
}

/// Sai da conta. O que é dela fica guardado neste computador e volta quando ela entrar de novo.
#[tauri::command(async)]
pub fn conta_sair(prefs: Prefs) -> Result<Prefs, String> {
    let base = status_dir()?;
    parado()?;
    bot::close_browsers();
    let c = conta(&base).ok_or("Nenhuma conta em uso")?;
    // Tirar o nome da conta vai junto com as pastas: se ficasse para depois e falhasse, os dados sem
    // conta ficariam em uso com o nome dela.
    let novas = trocar(&base, &c.id, dados::SEM_CONTA, &prefs, || fs::remove_file(base.join("conta.json")).map_err(|e| e.to_string()))?;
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
    let _ = fs::remove_file(arquivo_imagens(&base, &c.id));
    fs::remove_file(base.join("conta.json")).map_err(|e| e.to_string())?;
    *memoria() = Memoria::default();
    Ok(())
}

// ---------- Sincronização ----------

/// A última versão que este computador e a nuvem tiveram em comum.
fn arquivo_base(base: &Path, conta: &str) -> PathBuf {
    base.join("sincronia").join(format!("{conta}.json"))
}

/// As imagens que já estão inteiras na conta. Guardado aqui para saber o que falta enviar sem usar a rede.
fn arquivo_imagens(base: &Path, conta: &str) -> PathBuf {
    base.join("sincronia").join(format!("{conta}.imagens.json"))
}

fn imagens_na_conta(base: &Path, conta: &str) -> BTreeSet<String> {
    fs::read_to_string(arquivo_imagens(base, conta)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
}

fn anotar_imagens(base: &Path, conta: &str, indice: &nuvem::Indice) {
    let la: BTreeSet<String> = imagens::na_nuvem(indice).into_keys().collect();
    if let Ok(t) = serde_json::to_string(&la) {
        let _ = guardar(&arquivo_imagens(base, conta), &t);
    }
}

/// A conta de agora ainda é esta? Entre dois pedidos à nuvem a pessoa pode ter trocado, saído ou excluído a
/// conta: as pastas já são de outra, e nada mais pode ser gravado aqui nem enviado para lá. `MUDOU` faz a
/// sincronização recomeçar do zero, com a conta que estiver valendo.
fn mesma_conta(base: &Path, id: &str) -> Result<(), String> {
    if conta(base).map(|a| a.id).as_deref() == Some(id) {
        Ok(())
    } else {
        Err(MUDOU.to_string())
    }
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
    if nomes.into_iter().any(|n| r.arquivos.get(n) != comum.get(n)) {
        return Ok(true);
    }
    // Os textos podem estar iguais e ainda faltar uma imagem na conta.
    let ja = imagens_na_conta(&base, &c.id);
    Ok(!imagens::falta_subir(&base, &imagens::citadas(&r.arquivos), &ja).is_empty())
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
    // A conta pode ter saído enquanto a rede respondia: nada desta é gravado na pasta da seguinte.
    mesma_conta(&base, &c.id)?;
    anotar_imagens(&base, &c.id, &raiz.indice);
    memoria().nuvem = Some((c.id, raiz, la));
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
    /// Sairiam muitas coisas daqui: nada foi gravado até o usuário responder.
    tirar: Option<saidas::Pergunta>,
    /// O que existe aqui e não cabe na conta. Fica como está, mas o usuário precisa saber.
    fora: Vec<dados::Fora>,
}

/// Segundo passo: junta o que mudou nos dois lados e grava aqui. Rápido, sem rede.
#[tauri::command(async)]
pub fn sync_juntar(prefs: Prefs, resposta: Option<passo::Resposta>) -> Result<Resultado, String> {
    let base = status_dir()?;
    let c = conta(&base).ok_or(ENTRAR)?;
    // O que veio da nuvem é da conta de agora, ou a sincronização recomeça.
    let (raiz, la) = memoria().nuvem.clone().filter(|(id, _, _)| *id == c.id).map(|(_, r, l)| (r, l)).ok_or(MUDOU)?;
    let comum = comum_com(raiz.existe(), comum(&base, &c.id));
    let retrato = aqui(&base, &prefs)?;
    let mut fora = dados::fora(&base, &retrato.de_fora);
    let mut feitos = Vec::new();
    let p = match passo::juntar_no_disco(&base, &c.id, comum, retrato, la, resposta.as_ref(), &mut feitos) {
        Ok(p) => p,
        // Parou no meio com arquivo já trocado aqui: o que foi feito fica guardado para `sync_avisos`.
        Err(e) => {
            memoria().avisos.extend(feitos);
            return Err(e);
        }
    };
    if let Some(pergunta) = p.tirar {
        return Ok(Resultado { mudou: Vec::new(), enviar: false, prefs: Prefs::new(), avisos: Vec::new(), tirar: Some(pergunta), fora });
    }
    fora.extend(dados::imagens_de_fora(&imagens::grandes(&base, &imagens::citadas(&p.depois))));
    let faltam = imagens::falta_subir(&base, &imagens::citadas(&p.depois), &imagens_na_conta(&base, &c.id));
    let enviar = p.depois != p.la || !faltam.is_empty();
    let mut m = memoria();
    if let Some(n) = m.nuvem.as_mut().filter(|n| n.0 == c.id) {
        n.2 = p.la;
    }
    m.envio = Some((c.id.clone(), p.depois, p.comum));
    // O que ficou de uma junção que parou antes vai junto, se ninguém o pegou: o usuário ainda não soube dele.
    let mut avisos = std::mem::take(&mut m.avisos);
    avisos.extend(p.avisos);
    Ok(Resultado { mudou: p.mudou, enviar, prefs: p.prefs, avisos, tirar: None, fora })
}

/// O que a junção fez antes de parar no meio. Vazio quando ela não parou ou nada foi mexido aqui.
#[tauri::command(async)]
pub fn sync_avisos() -> Vec<String> {
    std::mem::take(&mut memoria().avisos)
}

/// Terceiro passo: envia o que falta na nuvem e traz as imagens que faltam aqui. Devolve os avisos do que
/// ficou pendente. `MUDOU`: o outro computador gravou nesse meio-tempo, e é preciso recomeçar.
#[tauri::command(async)]
pub fn sync_enviar() -> Result<Vec<String>, String> {
    let base = status_dir()?;
    let c = conta(&base).ok_or(ENTRAR)?;
    let (raiz, la, depois, comum) = {
        let mut m = memoria();
        let (id, raiz, la) = m.nuvem.take().ok_or(MUDOU)?;
        let (id_envio, depois, comum) = m.envio.take().ok_or(MUDOU)?;
        // Nada é enviado com o que foi buscado por outra conta.
        if id != c.id || id_envio != c.id {
            return Err(MUDOU.to_string());
        }
        (raiz, la, depois, comum)
    };
    let t = token(&c.id)?;
    let eu = platform::computador();
    // Os textos primeiro: é o que o usuário escreveu, e nenhuma imagem com problema os segura.
    let mut nova = if la == depois { raiz.clone() } else { nuvem::enviar(&c.id, &t, &raiz, &la, &depois, &eu)? };
    // A conta pode ter trocado enquanto a nuvem respondia: a versão comum e as imagens iriam para a pasta de outra.
    mesma_conta(&base, &c.id)?;
    // Só depois de a nuvem aceitar: um envio que parou no meio não pode dizer que já está tudo lá.
    guardar(&arquivo_base(&base, &c.id), &serde_json::to_string(&comum).map_err(|e| e.to_string())?)?;
    anotar_imagens(&base, &c.id, &nova.indice);

    // As imagens citadas lá, e as que sumiram daqui, chegam como arquivo. É aqui, e não no passo da busca,
    // porque com uma pergunta de pé este passo não acontece: até o usuário responder, nada é gravado.
    let do_texto = imagens::citadas(&depois);
    let mut citadas = do_texto.clone();
    citadas.extend(imagens::citadas(&dados::retrato(&base)?.arquivos));
    let mut avisos = imagens::trazer(&base, &citadas, &nova.indice, |p| nuvem::baixar(&c.id, &t, &raiz, p))?;

    // E as que faltam lá sobem uma de cada vez, sem todas na memória.
    let vazio = Arquivos::new();
    // A que está aqui e não deu nem para abrir não entra na lista: ela vira aviso, com o motivo certo.
    avisos.extend(imagens::nao_deu_para_ler(&base, &do_texto, imagens::na_nuvem(&nova.indice).keys()));
    let faltam = imagens::falta_subir(&base, &do_texto, imagens::na_nuvem(&nova.indice).keys());
    subir_imagens(&base, &c.id, faltam, &mut nova, &mut avisos, |r, pedacos| nuvem::enviar(&c.id, &t, r, &vazio, pedacos, &eu))?;
    // A imagem que o outro computador cita e nunca chegou à conta: sem isto, o cartão fica sem a imagem aqui
    // e o usuário não tem como saber por quê.
    avisos.extend(imagens::nao_chegaram(&base, &citadas, &nova.indice));
    Ok(avisos)
}

/// Um erro da nuvem que vale para a sincronização inteira, e não só para a imagem que estava subindo.
fn para_tudo(e: &str) -> bool {
    e == ENTRAR || e == MUDOU || e == nuvem::SEM_REDE || e.contains("limite de uso")
}

/// As imagens que faltam na conta sobem uma a uma. A que não puder ser lida aqui, e a que a nuvem recusar,
/// viram aviso com o nome do arquivo e as outras continuam subindo: uma imagem só não pode segurar o resto.
/// Sem internet, sessão vencida, limite da conta e "outro computador gravou" param o envio, como antes.
fn subir_imagens(
    base: &Path,
    conta: &str,
    nomes: Vec<String>,
    nova: &mut nuvem::Raiz,
    avisos: &mut Vec<String>,
    enviar: impl Fn(&nuvem::Raiz, &Arquivos) -> Result<nuvem::Raiz, String>,
) -> Result<(), String> {
    for nome in nomes {
        // Cada imagem é um pedido à nuvem, e a conta pode trocar entre um e outro.
        mesma_conta(base, conta)?;
        match imagens::pedacos(base, &nome) {
            Ok(None) => {}
            Ok(Some(pedacos)) => match enviar(nova, &pedacos) {
                Ok(r) => {
                    *nova = r;
                    anotar_imagens(base, conta, &nova.indice);
                }
                Err(e) if para_tudo(&e) => return Err(e),
                Err(e) => avisos.push(format!("A nuvem não aceitou a imagem {nome}: {e} Ela continua neste computador e vai de novo na próxima sincronização.")),
            },
            Err(e) => avisos.push(e),
        }
    }
    Ok(())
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
        let tinha = comum.keys().filter(|k| k.starts_with(tipo) && (tipo != "bots/" || k.ends_with("/bot.md"))).count();
        let minimo = if tipo.ends_with('/') { 3 } else { 1 };
        if tinha >= minimo && !daqui.keys().any(|k| k.starts_with(tipo)) {
            comum.retain(|k, _| !k.starts_with(tipo));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Uma pasta de dados só deste teste. O cofre, a nuvem e os dados de verdade não são tocados.
    fn pasta(nome: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("ignis-conta-{nome}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn poe(base: &Path, nome: &str, texto: &str) {
        guardar(&base.join(nome), texto).unwrap();
    }

    /// Conta "a" em uso, com uma anotação; conta "b" já conhecida, guardada ao lado.
    fn duas_contas(nome: &str) -> PathBuf {
        let d = pasta(nome);
        poe(&d, "conta.json", r#"{"id":"a","email":"a@exemplo.test"}"#);
        poe(&d, "notas/1.md", "do a");
        poe(&dados::guardado(&d, "b"), "notas/2.md", "do b");
        d
    }

    fn conta_b() -> Conta {
        Conta { id: "b".into(), email: "b@exemplo.test".into() }
    }

    #[test]
    fn cofre_que_recusa_na_troca_nao_move_as_pastas() {
        let d = duas_contas("cofre-recusa");
        let erro = usar_com(&d, &conta_b(), "renovar-b", None, &Prefs::new(), |_, _| Err("cofre travado".into())).err();
        assert_eq!(erro.as_deref(), Some("cofre travado"));
        assert_eq!(conta(&d).unwrap().id, "a", "a conta anotada mudou sem o cofre");
        assert_eq!(fs::read_to_string(d.join("notas/1.md")).unwrap(), "do a", "a pasta em uso trocou sem o cofre");
        assert!(!d.join("notas/2.md").exists(), "o que é de b entrou na pasta de a");
        assert_eq!(fs::read_to_string(dados::guardado(&d, "b").join("notas/2.md")).unwrap(), "do b");
        assert!(!dados::guardado(&d, "a").join("notas/1.md").exists());
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn com_o_cofre_a_troca_vai_ate_o_fim() {
        let d = duas_contas("cofre-aceita");
        let guardado = Mutex::new(Vec::new());
        usar_com(&d, &conta_b(), "renovar-b", None, &Prefs::new(), |c, s| {
            guardado.lock().unwrap().push((c.to_string(), s.to_string()));
            Ok(())
        })
        .unwrap();
        assert_eq!(*guardado.lock().unwrap(), vec![("b".to_string(), "renovar-b".to_string())]);
        assert_eq!(conta(&d).unwrap().id, "b");
        assert_eq!(fs::read_to_string(d.join("notas/2.md")).unwrap(), "do b");
        assert_eq!(fs::read_to_string(dados::guardado(&d, "a").join("notas/1.md")).unwrap(), "do a");
        assert!(!d.join("notas/1.md").exists());
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn so_perguntar_nao_mexe_em_nada_nem_no_cofre() {
        let d = pasta("perguntar");
        poe(&d, "notas/1.md", "sem conta");
        let troca = usar_com(&d, &conta_b(), "renovar-b", None, &Prefs::new(), |_, _| panic!("o cofre não entra em quem só pergunta")).unwrap();
        assert!(troca.perguntar);
        assert!(conta(&d).is_none());
        assert_eq!(fs::read_to_string(d.join("notas/1.md")).unwrap(), "sem conta");
        let _ = fs::remove_dir_all(&d);
    }

    /// Entre dois pedidos à nuvem a pessoa pode trocar de conta, sair ou excluí-la. Daí em diante o envio para,
    /// em vez de gravar a versão comum e as imagens de uma conta na pasta de outra.
    #[test]
    fn conta_que_troca_no_meio_do_envio_para_o_que_falta() {
        let d = duas_contas("troca-no-envio");
        assert!(mesma_conta(&d, "a").is_ok());
        // Trocou de conta no meio.
        poe(&d, "conta.json", r#"{"id":"b","email":"b@exemplo.test"}"#);
        assert_eq!(mesma_conta(&d, "a").err().as_deref(), Some(MUDOU));
        // Saiu da conta no meio.
        fs::remove_file(d.join("conta.json")).unwrap();
        assert_eq!(mesma_conta(&d, "a").err().as_deref(), Some(MUDOU));
        let _ = fs::remove_dir_all(&d);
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
