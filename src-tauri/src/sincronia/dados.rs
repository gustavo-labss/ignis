//! O que é do usuário na pasta do IGNIS, no formato em que vai para a nuvem, e a volta.
//! Também guarda separado o que é de cada conta usada neste computador.

use super::ilegivel::quebrado;
use super::imagens;
use super::juntar::{campo, marcas_servem, montar_bot, partes_do_bot, titulo, Arquivos, ARQUIVADAS};
use crate::{arquivos_md::safe_name, board::is_date, board::MARCAS, bot::bot_dir, platform, safe_token, texto};
use serde::Serialize;
use std::collections::BTreeSet;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

/// Um documento da nuvem tem no máximo 1 MB.
const MAX_BYTES: u64 = 900_000;
/// Arquivos de um bot que valem em qualquer computador. O resto (sessão, navegador, permissões) é só deste.
const DO_BOT: [&str; 3] = ["bot.md", "memoria.md", "historico.json"];
/// Campo do bot que só vale neste computador, e o que diz aos outros de que projeto ele é.
const PASTA: &str = "pasta";
const ORIGEM: &str = "origem";
/// Quando o bot roda sozinho, e em qual computador (src/robos.ts).
const GATILHO: &str = "gatilho";
const COMPUTADOR: &str = "computador";
/// Um bot com horário que chegou sem dizer de qual computador é: aqui ele não dispara sozinho.
pub const OUTRO: &str = "outro";

fn este_computador() -> &'static str {
    static NOME: OnceLock<String> = OnceLock::new();
    NOME.get_or_init(platform::computador)
}

/// Bot com horário ou commit e sem computador marcado rodaria nos dois ao mesmo tempo.
fn sem_dono(campos: &[(String, String)]) -> bool {
    let valor = |k: &str| campos.iter().find(|(c, _)| c == k).map_or("", |(_, v)| v.as_str());
    !matches!(valor(GATILHO), "" | "manual") && valor(COMPUTADOR).is_empty()
}

fn marcar(campos: &mut Vec<(String, String)>, computador: &str) {
    match campos.iter_mut().find(|(k, _)| k == COMPUTADOR) {
        Some((_, v)) => *v = computador.to_string(),
        None => campos.push((COMPUTADOR.into(), computador.to_string())),
    }
}

#[derive(Default)]
pub struct Retrato {
    pub arquivos: Arquivos,
    /// Existem, mas não dá para levar (não são texto ou são grandes demais). Ficam como estão nos dois lados.
    pub de_fora: BTreeSet<String>,
    /// Um JSON que não dá para usar: este lado não conta. A última versão boa da conta volta para cá, e o
    /// arquivo quebrado fica guardado em `excluidos`. Sem isto, um quadro ilegível subiria por cima do bom.
    /// Não entra em `de_fora`: o de fora fica como está dos dois lados, e isso perde a mudança do outro
    /// computador depois que o arquivo daqui é consertado.
    pub quebrados: BTreeSet<String>,
}

/// É um dado que esta versão do IGNIS sabe juntar?
pub fn conhecido(nome: &str) -> bool {
    let md = |n: &str| n.strip_suffix(".md").map(str::to_string);
    if ["kanban.json", MARCAS, "perfis.json", ARQUIVADAS].contains(&nome) {
        return true;
    }
    match nome.split('/').collect::<Vec<_>>()[..] {
        ["daily", n] => md(n).is_some_and(|d| is_date(&d)),
        // `safe_name` também barra os nomes reservados do Windows (CON, NUL, COM1...): vindos da conta,
        // fariam a gravação falhar lá e parar a sincronização.
        ["notas", n] => md(n).is_some_and(|i| safe_token(&i, 64) && safe_name(&i)),
        ["skills", n] => md(n).is_some_and(|s| safe_name(&s)),
        ["quadros", n] => n.strip_suffix(".json").is_some_and(|i| safe_token(i, 64) && safe_name(i)),
        ["preferencias", n] => n.strip_suffix(".json").is_some_and(|p| safe_token(p, 40)),
        ["bots", id, n] => DO_BOT.contains(&n) && safe_name(id) && bot_dir(Path::new(""), id).is_ok(),
        _ => false,
    }
}

/// Onde o arquivo fica neste computador. A lista de arquivadas e as preferências não são arquivos daqui.
fn caminho(base: &Path, nome: &str) -> Option<PathBuf> {
    if !conhecido(nome) || nome == ARQUIVADAS || nome.starts_with("preferencias/") {
        return None;
    }
    let normal = base.join(nome);
    if let Some(id) = nome.strip_prefix("notas/") {
        let arquivada = base.join("notas/arquivadas").join(id);
        return Some(if arquivada.exists() { arquivada } else { normal });
    }
    Some(normal)
}

/// Erro de leitura interrompe tudo: um arquivo preso por outro programa não pode parecer apagado.
fn listar(dir: &Path) -> Result<Vec<String>, String> {
    let entradas = match fs::read_dir(dir) {
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
        r => r.map_err(|e| format!("{}: {e}", dir.display()))?,
    };
    let mut nomes = Vec::new();
    for e in entradas {
        if let Some(n) = e.map_err(|e| e.to_string())?.file_name().to_str() {
            nomes.push(n.to_string());
        }
    }
    Ok(nomes)
}

fn ler(caminho: &Path) -> Result<Option<Result<String, ()>>, String> {
    let erro = |e: std::io::Error| format!("{}: {e}", caminho.display());
    // Ligação simbólica: o que ela aponta pode estar fora da pasta de dados (uma chave, uma senha).
    // Conta como "ficou de fora": este lado não muda e nada sobe. Dizer que não existe faria a conta
    // apagar o arquivo. Pastas ligadas continuam valendo: aqui só o arquivo em si é conferido.
    if fs::symlink_metadata(caminho).is_ok_and(|m| m.file_type().is_symlink()) {
        return Ok(Some(Err(())));
    }
    let meta = match fs::metadata(caminho) {
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
        r => r.map_err(erro)?,
    };
    if !meta.is_file() {
        return Ok(None);
    }
    if meta.len() > MAX_BYTES {
        return Ok(Some(Err(())));
    }
    Ok(Some(texto::decode(&fs::read(caminho).map_err(erro)?).map(|t| t.0).ok_or(())))
}

fn com_formato(nome: &str) -> bool {
    nome.ends_with(".json") || nome.ends_with("/bot.md")
}

pub fn retrato(base: &Path) -> Result<Retrato, String> {
    let mut nomes: Vec<String> = vec!["kanban.json".into(), MARCAS.into(), "perfis.json".into()];
    for dir in ["daily", "notas", "skills", "quadros"] {
        nomes.extend(listar(&base.join(dir))?.into_iter().map(|n| format!("{dir}/{n}")));
    }
    let arquivadas: Vec<String> = listar(&base.join("notas/arquivadas"))?.into_iter().filter(|n| conhecido(&format!("notas/{n}"))).collect();
    nomes.extend(arquivadas.iter().map(|n| format!("notas/{n}")));
    for id in listar(&base.join("bots"))? {
        if base.join("bots").join(&id).join("bot.md").is_file() {
            nomes.extend(DO_BOT.iter().map(|f| format!("bots/{id}/{f}")));
        }
    }
    let mut out = Retrato::default();
    for nome in nomes {
        let Some(caminho) = caminho(base, &nome) else { continue };
        match ler(&caminho)? {
            Some(Ok(texto)) if nome != MARCAS && quebrado(&nome, &texto) => {
                out.quebrados.insert(nome);
            }
            Some(Ok(texto)) => {
                let texto = como_na_conta(base, &nome, &texto);
                out.arquivos.insert(nome, texto);
            }
            // O arquivo de marcas tem regra própria, a de `aplicar`: ele não entra em `de_fora`,
            // que deixaria a versão da nuvem virar a comum e apagar o que o outro computador marcou.
            Some(Err(())) if nome == MARCAS => {}
            // Bytes que não são texto num arquivo que tem formato: estragado, não "de fora".
            // `symlink_metadata`: uma ligação simbólica continua de fora, e nada dela é guardado nem trocado.
            Some(Err(())) if com_formato(&nome) && fs::symlink_metadata(&caminho).is_ok_and(|m| m.is_file() && m.len() <= MAX_BYTES) => {
                out.quebrados.insert(nome);
            }
            Some(Err(())) => {
                out.de_fora.insert(nome);
            }
            None => {}
        }
    }
    let ids: BTreeSet<&str> = arquivadas.iter().filter_map(|n| n.strip_suffix(".md")).collect();
    if !ids.is_empty() {
        out.arquivos.insert(ARQUIVADAS.into(), ids.iter().map(|i| format!("{i}\n")).collect());
    }
    Ok(out)
}

/// Um item que não dá para levar para a conta, como o usuário o conhece.
#[derive(Serialize, Debug, PartialEq)]
pub struct Fora {
    pub tipo: &'static str,
    pub nome: String,
    /// "grande" ou "ilegivel".
    pub motivo: &'static str,
}

/// Os arquivos que não deu para levar, com o nome que o usuário conhece e o porquê.
pub fn fora(base: &Path, de_fora: &BTreeSet<String>) -> Vec<Fora> {
    de_fora
        .iter()
        .filter_map(|n| {
            let arquivo = caminho(base, n)?;
            let motivo = if fs::metadata(&arquivo).is_ok_and(|m| m.len() > MAX_BYTES) { "grande" } else { "ilegivel" };
            Some(Fora { tipo: tipo_de(n), nome: como_e_chamado(base, n, &arquivo), motivo })
        })
        .collect()
}

/// As imagens que não couberam, pelo nome que aparece no cartão ou na conversa.
pub fn imagens_de_fora(imagens: &[String]) -> Vec<Fora> {
    let curto = |n: &String| n.rsplit('/').next().unwrap_or(n).to_string();
    imagens.iter().map(|n| Fora { tipo: "imagem", nome: curto(n), motivo: "grande" }).collect()
}

fn tipo_de(nome: &str) -> &'static str {
    match nome.split('/').collect::<Vec<_>>()[..] {
        ["notas", _] => "anotacao",
        ["daily", _] => "daily",
        ["skills", _] => "skill",
        ["quadros", _] => "quadro",
        ["bots", _, _] => "bot",
        ["kanban.json"] => "tarefa",
        _ => "tipos",
    }
}

fn como_e_chamado(base: &Path, nome: &str, arquivo: &Path) -> String {
    let curto = nome.rsplit('/').next().unwrap_or(nome);
    let curto = curto.rsplit_once('.').map_or(curto, |(a, _)| a).to_string();
    match nome.split('/').collect::<Vec<_>>()[..] {
        // Um arquivo grande demais não é lido inteiro só para achar o título.
        ["notas", _] => fs::read(arquivo).ok().map(|b| titulo(&String::from_utf8_lossy(&b[..b.len().min(400)])).chars().take(80).collect()).unwrap_or(curto),
        ["bots", id, parte] => {
            let bot = fs::read_to_string(base.join("bots").join(id).join("bot.md")).unwrap_or_default();
            let nome = campo(&bot, "nome").unwrap_or(id).to_string();
            let parte = match parte {
                "memoria.md" => " (memória)",
                "historico.json" => " (conversas)",
                _ => "",
            };
            format!("{nome}{parte}")
        }
        ["kanban.json"] => "Kanban".into(),
        ["perfis.json"] => "Tipos de projeto".into(),
        _ => curto,
    }
}

/// Um arquivo como os outros computadores o veem.
fn como_na_conta(base: &Path, nome: &str, texto: &str) -> String {
    if nome.ends_with("/bot.md") {
        return sem_pasta(texto);
    }
    imagens::portatil(base, nome, texto)
}

/// O arquivo como ele fica gravado aqui, com o que só vale neste computador.
fn como_aqui(base: &Path, nome: &str, texto: &str, atual: Option<&str>) -> String {
    if nome.ends_with("/bot.md") {
        return com_pasta(texto, atual);
    }
    imagens::local(base, nome, texto)
}

/// O bot como os outros computadores veem: sem a pasta daqui, mas com o nome do projeto dela.
fn sem_pasta(bot: &str) -> String {
    let (mut campos, funcao) = partes_do_bot(bot);
    if campos.is_empty() {
        return bot.to_string();
    }
    let pasta = campos.iter_mut().find(|(k, _)| k == PASTA).map(|(_, v)| std::mem::take(v)).unwrap_or_default();
    let nome = pasta.trim_end_matches(['/', '\\']).rsplit(['/', '\\']).next().unwrap_or("").to_string();
    match campos.iter_mut().find(|(k, _)| k == ORIGEM) {
        Some((_, v)) if v.is_empty() => *v = nome,
        Some(_) => {}
        None => campos.push((ORIGEM.into(), nome)),
    }
    // O horário é de quem o ligou: quem recebe o bot vê o nome deste computador e não dispara junto.
    if sem_dono(&campos) {
        marcar(&mut campos, este_computador());
    }
    montar_bot(&campos, &funcao)
}

/// Devolve ao bot que veio da nuvem a pasta que ele tem neste computador.
fn com_pasta(bot: &str, daqui: Option<&str>) -> String {
    let (mut campos, funcao) = partes_do_bot(bot);
    let pasta = daqui.map(partes_do_bot).and_then(|(c, _)| c.into_iter().find(|(k, _)| k == PASTA)).map(|(_, v)| v).unwrap_or_default();
    if let Some((_, v)) = campos.iter_mut().find(|(k, _)| k == PASTA) {
        *v = pasta;
    }
    // Bot novo aqui, vindo de uma versão do IGNIS que ainda não marcava o computador.
    if daqui.is_none() && sem_dono(&campos) {
        marcar(&mut campos, OUTRO);
    }
    montar_bot(&campos, &funcao)
}

fn trocar(arquivo: &Path, texto: &str) -> Result<(), String> {
    let erro = |e: std::io::Error| format!("{}: {e}", arquivo.display());
    fs::create_dir_all(arquivo.parent().ok_or("Caminho inválido")?).map_err(erro)?;
    let mut tmp = arquivo.as_os_str().to_owned();
    tmp.push(".tmp");
    fs::write(&tmp, texto).map_err(erro)?;
    fs::rename(&tmp, arquivo).map_err(erro)
}

/// O id de um bot, a partir de um nome de arquivo dele.
fn bot_de(nome: &str) -> Option<&str> {
    nome.strip_prefix("bots/").and_then(|r| r.split_once('/')).map(|(id, _)| id)
}

/// Bots que saem inteiros desta vez: estavam aqui e não sobrou nada deles.
fn bots_que_saem(antes: &Arquivos, depois: &Arquivos) -> BTreeSet<String> {
    let ficam: BTreeSet<&str> = depois.keys().filter_map(|n| bot_de(n)).collect();
    antes.keys().filter_map(|n| bot_de(n)).filter(|id| !ficam.contains(id)).map(String::from).collect()
}

/// Tira um bot que saiu no outro computador. Os três arquivos dele são conferidos antes, e a pasta sai de
/// uma vez: conferir um por um, com a pasta já movida, pararia a sincronização no meio, com `MUDOU`, e a
/// próxima passada gravaria por cima da memória nova do outro computador.
fn sair_bot(base: &Path, id: &str, antes: &Arquivos) -> Result<Vec<String>, String> {
    let pasta = format!("bots/{id}/");
    let mut nomes = Vec::new();
    for nome in antes.keys().filter(|n| n.starts_with(&pasta)) {
        let Some(arquivo) = caminho(base, nome) else { continue };
        let atual = ler(&arquivo)?.and_then(Result::ok);
        if atual.as_deref().map(|t| como_na_conta(base, nome, t)).as_ref() != antes.get(nome) {
            return Err(super::MUDOU.into());
        }
        nomes.push(nome.clone());
    }
    tirar_bot(base, id)?;
    Ok(nomes)
}

/// Grava neste computador o que mudou de `antes` para `depois`. Devolve o que mudou e os avisos ao usuário.
/// Se um arquivo já não é o de `antes` (alguém escreveu nesse meio-tempo), para com `MUDOU` e nada dele se perde.
pub fn aplicar(base: &Path, antes: &Arquivos, depois: &Arquivos) -> Result<(Vec<String>, Vec<String>), String> {
    let nomes: BTreeSet<&String> = antes.keys().chain(depois.keys()).filter(|n| antes.get(*n) != depois.get(*n)).collect();
    let saem = bots_que_saem(antes, depois);
    let (mut mudou, mut avisos) = (Vec::new(), Vec::new());
    for id in &saem {
        mudou.extend(sair_bot(base, id, antes)?);
    }
    for nome in &nomes {
        if bot_de(nome).is_some_and(|id| saem.contains(id)) {
            continue;
        }
        let Some(arquivo) = caminho(base, nome) else { continue };
        let lido = ler(&arquivo)?;
        let existe = lido.is_some();
        let ilegivel = matches!(lido, Some(Err(())));
        let atual = lido.and_then(Result::ok);
        // Um JSON que não abre não conta como o que estava aqui: ele fica guardado e a versão boa volta.
        // As marcas do quadro ficam fora disso: têm a regra delas, logo abaixo.
        let estragado = *nome != MARCAS && (ilegivel || atual.as_deref().is_some_and(|t| quebrado(nome, t)));
        let comparavel = atual.as_deref().filter(|_| !estragado).map(|t| como_na_conta(base, nome, t));
        if comparavel.as_ref() != antes.get(*nome) {
            return Err(super::MUDOU.into());
        }
        // Uma regra só para o arquivo de marcas que não dá para ler (ver `marcas_servem`): havendo
        // versão boa para pôr no lugar, ele vai antes para `excluidos` e o usuário fica sabendo onde;
        // sem ela, fica exatamente onde está, com o aviso da tela.
        if *nome == MARCAS && existe && !marcas_servem(atual.as_deref()) {
            match depois.get(*nome) {
                Some(_) => avisos.push(guardar_marcas_quebradas(base, &arquivo)?),
                None => continue,
            }
        }
        mudou.push((*nome).clone());
        match estragado.then_some(()) {
            Some(()) => guardar_quebrado(base, nome, &arquivo)?,
            // Tarefa que sai do Kanban: o quadro de antes fica guardado em `excluidos`.
            None if *nome == "kanban.json" => guardar_kanban(base, atual.as_deref(), depois.get(*nome))?,
            None => {}
        }
        match depois.get(*nome) {
            Some(texto) => trocar(&arquivo, &como_aqui(base, nome, texto, atual.as_deref()))?,
            None => tirar_arquivo(base, nome, &arquivo)?,
        }
    }
    if antes.get(ARQUIVADAS) != depois.get(ARQUIVADAS) {
        if arquivar(base, depois.get(ARQUIVADAS).map_or("", String::as_str))? {
            mudou.push(ARQUIVADAS.into());
        }
    }
    Ok((mudou, avisos))
}

/// Leva o arquivo de marcas que não dá para ler inteiro para `excluidos`, antes de a versão boa
/// entrar no lugar dele. Devolve o aviso que diz o que houve e onde ele ficou.
fn guardar_marcas_quebradas(base: &Path, arquivo: &Path) -> Result<String, String> {
    let agora = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis());
    let nome = format!("kanban-marcas-quebrado-{agora}.json");
    let destino = base.join(EXCLUIDOS).join(&nome);
    fs::create_dir_all(destino.parent().ok_or("Caminho inválido")?).map_err(|e| e.to_string())?;
    fs::copy(arquivo, &destino).map(|_| ()).map_err(|e| format!("Não consegui guardar o {MARCAS} que não deu para ler: {e}"))?;
    Ok(format!("Não consegui ler o {MARCAS} e pus no lugar dele a última versão boa. O arquivo de antes ficou em {EXCLUIDOS}/{nome}."))
}

/// O que foi excluído no outro computador sai daqui, mas fica guardado em `excluidos`.
fn tirar_arquivo(base: &Path, nome: &str, arquivo: &Path) -> Result<(), String> {
    let destino = vago(base.join(EXCLUIDOS).join(nome));
    fs::create_dir_all(destino.parent().ok_or("Caminho inválido")?).map_err(|e| e.to_string())?;
    fs::rename(arquivo, destino).map_err(|e| format!("Não consegui tirar {nome}, excluído no outro computador: {e}"))
}

/// Um JSON que não abriu fica guardado, com a hora no nome, antes de a última versão boa da conta voltar.
fn guardar_quebrado(base: &Path, nome: &str, arquivo: &Path) -> Result<(), String> {
    let destino = com_hora(base.join(EXCLUIDOS).join(nome));
    fs::create_dir_all(destino.parent().ok_or("Caminho inválido")?).map_err(|e| e.to_string())?;
    fs::copy(arquivo, &destino).map(|_| ()).map_err(|e| format!("Não consegui guardar {nome}: {e}"))
}

/// O texto que a conta trouxe ilegível fica guardado aqui, com a hora no nome, antes de a última versão
/// boa voltar para a nuvem: o que a pessoa escreveu no outro computador não some sem cópia.
pub fn guardar_da_conta(base: &Path, nome: &str, texto: &str) -> Result<(), String> {
    // O nome vem da conta: só os que esta versão conhece viram caminho aqui dentro.
    if caminho(base, nome).is_none() {
        return Ok(());
    }
    let destino = com_hora(base.join(EXCLUIDOS).join(nome));
    fs::create_dir_all(destino.parent().ok_or("Caminho inválido")?).map_err(|e| e.to_string())?;
    fs::write(&destino, texto).map_err(|e| format!("Não consegui guardar {nome}: {e}"))
}

/// O próprio caminho, se está livre; senão, com a hora no nome. O que foi guardado antes não se perde,
/// nem quando um item de mesmo nome é excluído uma segunda vez.
fn vago(caminho: PathBuf) -> PathBuf {
    if !caminho.exists() {
        return caminho;
    }
    com_hora(caminho)
}

/// O mesmo caminho com a hora no nome.
fn com_hora(caminho: PathBuf) -> PathBuf {
    let agora = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    let nome = caminho.file_stem().unwrap_or_default().to_string_lossy().into_owned();
    let tipo = caminho.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    caminho.with_file_name(format!("{nome}-{agora}{tipo}"))
}

/// Tarefas saindo do Kanban: como o quadro é um arquivo só, fica uma cópia dele antes da mudança.
fn guardar_kanban(base: &Path, antes: Option<&str>, depois: Option<&String>) -> Result<(), String> {
    let Some(antes) = antes else { return Ok(()) };
    let ficam: BTreeSet<String> = super::saidas::tarefas(depois).into_iter().map(|(id, _)| id).collect();
    let tinha = antes.to_string();
    if super::saidas::tarefas(Some(&tinha)).iter().all(|(id, _)| ficam.contains(id)) {
        return Ok(());
    }
    trocar(&vago(base.join(EXCLUIDOS).join("kanban.json")), antes)
}

/// Um bot excluído no outro computador vai para a pasta dos excluídos, com o navegador e o histórico dele.
fn tirar_bot(base: &Path, id: &str) -> Result<(), String> {
    let (de, para) = (base.join("bots").join(id), vago(base.join("bots-excluidos").join(id)));
    fs::create_dir_all(base.join("bots-excluidos")).map_err(|e| e.to_string())?;
    fs::rename(de, para).map_err(|e| format!("Não consegui tirar um bot excluído no outro computador: {e}"))
}

/// Deixa arquivadas exatamente as anotações da lista.
fn arquivar(base: &Path, lista: &str) -> Result<bool, String> {
    let querem: BTreeSet<String> = lista.lines().map(|l| format!("{l}.md")).filter(|n| conhecido(&format!("notas/{n}"))).collect();
    let (fora, dentro) = (base.join("notas"), base.join("notas/arquivadas"));
    let mut mudou = false;
    let mut mover = |de: &Path, para: &Path, nome: &String| -> Result<(), String> {
        if de.join(nome).is_file() {
            fs::create_dir_all(para).map_err(|e| e.to_string())?;
            fs::rename(de.join(nome), para.join(nome)).map_err(|e| e.to_string())?;
            mudou = true;
        }
        Ok(())
    };
    for nome in &querem {
        mover(&fora, &dentro, nome)?;
    }
    for nome in listar(&dentro)?.iter().filter(|n| conhecido(&format!("notas/{n}")) && !querem.contains(*n)) {
        mover(&dentro, &fora, nome)?;
    }
    Ok(mudou)
}

// ---------- O que é de cada conta ----------

const EXCLUIDOS: &str = "excluidos";
const DA_CONTA: [&str; 13] = [EXCLUIDOS, "kanban.json", MARCAS, "anexos-kanban", "daily", "notas", "skills", "quadros", "quadros-excluidos", "bots", "bots-excluidos", "perfis.json", "importados.txt"];
/// Pasta do que foi feito sem entrar em conta nenhuma.
pub const SEM_CONTA: &str = "sem-conta";

pub fn guardado(base: &Path, conta: &str) -> PathBuf {
    base.join("contas").join(conta)
}

/// Há algo do usuário na pasta em uso?
pub fn tem_dados(base: &Path) -> bool {
    retrato(base).is_ok_and(|r| !r.arquivos.is_empty())
}

/// Guarda o que está em uso como sendo de `de` e põe em uso o que é de `para`. Se algo falhar no meio, volta atrás.
pub fn trocar_conta(base: &Path, de: &str, para: &str) -> Result<(), String> {
    let mut passos: Vec<(PathBuf, PathBuf)> = Vec::new();
    for (origem, destino) in [(base.to_path_buf(), guardado(base, de)), (guardado(base, para), base.to_path_buf())] {
        passos.extend(DA_CONTA.iter().map(|n| (origem.join(n), destino.join(n))));
    }
    fs::create_dir_all(guardado(base, de)).map_err(|e| e.to_string())?;
    let mut feitos: Vec<(PathBuf, PathBuf)> = Vec::new();
    for (origem, destino) in passos {
        if !origem.exists() {
            continue;
        }
        let r = if destino.exists() { Err(format!("{} já existe", destino.display())) } else { fs::rename(&origem, &destino).map_err(|e| e.to_string()) };
        if let Err(e) = r {
            for (o, d) in feitos.iter().rev() {
                let _ = fs::rename(d, o);
            }
            return Err(format!("Não consegui trocar de conta: {e}. Feche os terminais e os navegadores dos bots e tente de novo"));
        }
        feitos.push((origem, destino));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pasta(nome: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("ignis-dados-{nome}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }
    fn poe(base: &Path, nome: &str, texto: &str) {
        trocar(&base.join(nome), texto).unwrap();
    }

    #[test]
    fn so_leva_o_que_e_do_usuario() {
        for bom in ["kanban.json", MARCAS, "daily/2026-12-28.md", "notas/a1.md", "skills/revisão de PR.md", "bots/x1/bot.md", "bots/x1/historico.json", "quadros/q1.json", "preferencias/tema.json"] {
            assert!(conhecido(bom), "{bom}");
        }
        // Nome reservado do Windows em qualquer um deles: a gravação falharia lá e pararia a sincronização.
        for ruim in [
            "",
            "../x.md",
            "notas/../../x.md",
            "notas/a/b.md",
            "bots/x/estado.json",
            "bots/../bot.md",
            "bots/x/navegador/Cookies",
            "bots/x/anexos/1-0-foto.png",
            "skills/con.md",
            "notas/CON.md",
            "notas/com1.md",
            "quadros/NUL.json",
            "quadros/lpt9.json",
            "bots/CON/bot.md",
            "bots/aux/historico.json",
            "claude-settings.json",
            "daily/x.md",
            "notas\\x.md",
            "quadros/q1.tmp",
            "quadros/a/b.json",
        ] {
            assert!(!conhecido(ruim), "{ruim}");
        }
    }

    /// As contas do Claude são deste computador e guardam login: nunca sobem para a nuvem
    /// nem acompanham a troca de conta do IGNIS.
    #[test]
    fn as_contas_do_claude_nao_saem_daqui() {
        for nome in ["contas-claude", "contas-claude/contas.json", "contas-claude/c2/.credentials.json", "contas-claude/c2/.claude.json", "contas-claude-excluidas/c2-1/.credentials.json"] {
            assert!(!conhecido(nome), "{nome}");
        }
        assert!(!DA_CONTA.iter().any(|n| n.contains("contas-claude")));

        let d = pasta("contas-claude");
        poe(&d, "notas/a.md", "A");
        poe(&d, "contas-claude/contas.json", "{\"emUso\":\"c2\"}");
        poe(&d, "contas-claude/c2/.credentials.json", "{\"token\":\"x\"}");
        let r = retrato(&d).unwrap();
        assert_eq!(r.arquivos.keys().collect::<Vec<_>>(), ["notas/a.md"]);
        assert!(r.de_fora.is_empty());
    }

    #[test]
    fn vai_e_volta_sem_a_pasta_deste_computador() {
        let d = pasta("ida");
        poe(&d, "notas/a.md", "A");
        poe(&d, "notas/arquivadas/b.md", "B");
        poe(&d, "skills/s.md", "S");
        poe(&d, "bots/x/bot.md", "---\nnome: CTO\npasta: C:/Users/g/projetos/siscad-v1\n---\n\nfaz\n");
        poe(&d, "bots/x/estado.json", "{}");
        // Imagem anexada a uma mensagem: fica só neste computador, e não entra na contagem abaixo.
        poe(&d, "bots/x/anexos/1-0-foto.png", "imagem");
        poe(&d, "bots/travas.git/pre-commit", "x");
        let r = retrato(&d).unwrap().arquivos;
        assert_eq!(r["bots/x/bot.md"], "---\nnome: CTO\npasta:\norigem: siscad-v1\n---\n\nfaz\n");
        assert_eq!((r[ARQUIVADAS].as_str(), r["notas/b.md"].as_str(), r.len()), ("b\n", "B", 5));

        let mut n = r.clone();
        n.insert("bots/x/bot.md".into(), r["bots/x/bot.md"].replace("CTO", "Chefe"));
        n.insert("bots/y/bot.md".into(), "---\nnome: Y\npasta:\norigem: outro\n---\n\ny\n".into());
        n.insert(ARQUIVADAS.into(), "a\n".into());
        n.remove("skills/s.md");
        assert!(!aplicar(&d, &r, &n).unwrap().0.is_empty());
        let bot = fs::read_to_string(d.join("bots/x/bot.md")).unwrap();
        assert!(bot.contains("nome: Chefe") && bot.contains("pasta: C:/Users/g/projetos/siscad-v1"), "{bot}");
        assert!(fs::read_to_string(d.join("bots/y/bot.md")).unwrap().contains("pasta:\n"));
        assert!(d.join("notas/arquivadas/a.md").is_file() && d.join("notas/b.md").is_file() && !d.join("skills/s.md").exists());
        assert_eq!(fs::read_to_string(d.join("excluidos/skills/s.md")).unwrap(), "S");
        assert_eq!(retrato(&d).unwrap().arquivos, n);

        // Excluído no outro computador: sai da lista, mas fica guardado.
        let mut m = n.clone();
        m.remove("bots/x/bot.md");
        aplicar(&d, &n, &m).unwrap();
        assert!(!d.join("bots/x").exists() && d.join("bots-excluidos/x/estado.json").is_file());
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn nao_passa_por_cima_do_que_mudou_no_meio() {
        let d = pasta("meio");
        poe(&d, "notas/a.md", "1");
        let r = retrato(&d).unwrap().arquivos;
        poe(&d, "notas/a.md", "2");
        let mut n = r.clone();
        n.insert("notas/a.md".into(), "3".into());
        assert_eq!(aplicar(&d, &r, &n), Err(super::super::MUDOU.to_string()));
        assert_eq!(fs::read_to_string(d.join("notas/a.md")).unwrap(), "2");
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn o_que_nao_e_texto_fica_de_fora_sem_parecer_apagado() {
        let d = pasta("binario");
        fs::create_dir_all(d.join("skills")).unwrap();
        fs::write(d.join("skills/x.md"), [0u8, 159, 146, 150, 0, 1]).unwrap();
        let r = retrato(&d).unwrap();
        assert!(r.arquivos.is_empty() && r.de_fora.contains("skills/x.md"));
        let _ = fs::remove_dir_all(&d);
    }

    /// Uma ligação simbólica com nome de anotação ou de quadro levaria para a conta um arquivo de fora
    /// da pasta de dados. Ela fica de fora: nada sobe, e o arquivo daqui continua onde está.
    #[cfg(unix)]
    #[test]
    fn ligacao_simbolica_fica_de_fora_e_nao_sobe() {
        let d = pasta("ligacao");
        let longe = pasta("ligacao-longe");
        fs::write(longe.join("segredo.txt"), "conteúdo de fora da pasta de dados").unwrap();
        poe(&d, "notas/1.md", "nota daqui");
        fs::create_dir_all(d.join("quadros")).unwrap();
        std::os::unix::fs::symlink(longe.join("segredo.txt"), d.join("notas/2.md")).unwrap();
        std::os::unix::fs::symlink(longe.join("segredo.txt"), d.join("quadros/q1.json")).unwrap();

        let r = retrato(&d).unwrap();
        assert_eq!(r.arquivos.keys().collect::<Vec<_>>(), ["notas/1.md"]);
        assert!(r.de_fora.contains("notas/2.md") && r.de_fora.contains("quadros/q1.json"), "{:?}", r.de_fora);
        assert!(!r.arquivos.values().any(|t| t.contains("de fora")), "o que a ligação aponta subiu");
        // Ficar de fora não é parecer apagado: o arquivo e a ligação continuam aqui.
        assert!(fs::symlink_metadata(d.join("notas/2.md")).unwrap().file_type().is_symlink());
        assert_eq!(fs::read_to_string(longe.join("segredo.txt")).unwrap(), "conteúdo de fora da pasta de dados");
        let _ = fs::remove_dir_all(&d);
        let _ = fs::remove_dir_all(&longe);
    }

    #[test]
    fn cada_conta_tem_o_seu() {
        let d = pasta("contas");
        poe(&d, "notas/a.md", "da ana");
        poe(&d, "usage.json", "do computador");
        trocar_conta(&d, "1", "2").unwrap();
        assert!(!tem_dados(&d) && d.join("usage.json").is_file());
        poe(&d, "notas/b.md", "do beto");
        trocar_conta(&d, "2", "1").unwrap();
        assert_eq!(retrato(&d).unwrap().arquivos.keys().collect::<Vec<_>>(), ["notas/a.md"]);
        // Não deu para mover tudo: volta como estava.
        poe(&guardado(&d, "1"), "notas/velha.md", "x");
        assert!(trocar_conta(&d, "1", "2").is_err());
        assert_eq!(retrato(&d).unwrap().arquivos.keys().collect::<Vec<_>>(), ["notas/a.md"]);
        let _ = fs::remove_dir_all(&d);
    }
}
