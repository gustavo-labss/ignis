//! Junta o que mudou neste computador com o que mudou no outro, a partir da última versão comum (a base).
//! Só um lado mudou: vale ele. Os dois mudaram: depende do tipo do arquivo, e nada some sem aviso.
//! Aqui não se lê nem se grava dado do usuário; quem faz isso é `dados.rs`.

use crate::board::MARCAS;
use diffy::{ConflictStyle, MergeOptions};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, BTreeSet};

/// Nome do arquivo na nuvem (o caminho dele na pasta do IGNIS) e o conteúdo.
pub type Arquivos = BTreeMap<String, String>;

/// Ids das anotações arquivadas, um por linha.
pub const ARQUIVADAS: &str = "notas/arquivadas.txt";

pub struct Juntado {
    pub arquivos: Arquivos,
    /// O que o usuário precisa saber: onde ficaram as duas versões ou só uma.
    pub avisos: Vec<String>,
}

struct Tres<'a> {
    base: Option<&'a str>,
    aqui: &'a str,
    la: &'a str,
}

pub fn juntar(base: &Arquivos, aqui: &Arquivos, la: &Arquivos, computador: &str) -> Juntado {
    let mut out = Juntado { arquivos: Arquivos::new(), avisos: Vec::new() };
    let nomes: BTreeSet<&String> = base.keys().chain(aqui.keys()).chain(la.keys()).collect();
    for nome in nomes {
        let (b, a, l) = (base.get(nome), aqui.get(nome), la.get(nome));
        // Arquivo de marcas quebrado num computador não passa por cima do outro nem sobe para a nuvem.
        let (a, l) = if nome == MARCAS { (legivel(a, b), legivel(l, b)) } else { (a, l) };
        let texto = match (a, l) {
            _ if a == l => a.cloned(),
            _ if a == b => l.cloned(),
            _ if l == b => a.cloned(),
            // Apagado de um lado e mudado do outro: fica o que mudou.
            (Some(t), None) | (None, Some(t)) => Some(t.clone()),
            (Some(aqui), Some(la)) => Some(conflito(nome, Tres { base: b.map(String::as_str), aqui, la }, computador, &mut out)),
            (None, None) => None,
        };
        if let Some(texto) = texto {
            out.arquivos.insert(nome.clone(), texto);
        }
    }
    bots_inteiros(&mut out.arquivos, aqui, la);
    marcas_dos_cartoes(&mut out.arquivos, aqui, la);
    skills_sem_repetir(&mut out.arquivos);
    out
}

/// O lado que não dá para ler não conta: vale a última versão boa, a da base.
fn legivel<'a>(lado: Option<&'a String>, base: Option<&'a String>) -> Option<&'a String> {
    match lado {
        Some(t) if !marcas_servem(Some(t)) => base,
        outro => outro,
    }
}

/// O texto é mesmo o arquivo de marcas do quadro? É a mesma regra da tela (`src/marcas.ts`):
/// um objeto JSON com a lista `cards`. Cortado, com marcas de conflito, fora de UTF-8, grande
/// demais (aí nem texto chega aqui, e vem `None`) ou com outro formato, ele não conta — e o que
/// não conta nunca sobe para a nuvem nem passa por cima do outro computador.
///
/// Esta é a regra inteira, num lugar só: quem precisa dela, em qualquer caminho, chama aqui.
pub fn marcas_servem(texto: Option<&str>) -> bool {
    texto.is_some_and(|t| serde_json::from_str::<Value>(t).is_ok_and(|v| v["cards"].is_array()))
}

fn conflito(nome: &str, t: Tres, computador: &str, out: &mut Juntado) -> String {
    let nada = "";
    if nome == ARQUIVADAS {
        return linhas(&t);
    }
    // Um computador novo começa com as preferências de fábrica: na primeira vez, valem as da conta.
    if nome.starts_with("preferencias/") && t.base.is_none() {
        return t.la.to_string();
    }
    if nome.ends_with("/historico.json") {
        return conversas(&t);
    }
    if nome == MARCAS {
        return marcas(&t);
    }
    if nome.ends_with(".json") {
        return json(&t, !nome.starts_with("preferencias/") && !nome.starts_with("quadros/"));
    }
    if nome.starts_with("daily/") || nome.ends_with("/memoria.md") {
        return texto(t.base.unwrap_or(nada), t.aqui, t.la, true).0;
    }
    if nome.ends_with("/bot.md") {
        let (texto, perdeu) = bot(&t);
        if perdeu {
            out.avisos.push(format!("A função do bot \"{}\" mudou nos dois computadores. Ficou a deste.", campo(t.aqui, "nome").unwrap_or("Bot")));
        }
        return texto;
    }
    // Anotação e skill: junta se as mudanças são em linhas diferentes; senão, ficam as duas versões.
    let (junto, brigou) = texto(t.base.unwrap_or(nada), t.aqui, t.la, false);
    if !brigou {
        return junto;
    }
    let marca = format!("(versão de {computador})");
    if let Some(id) = nome.strip_prefix("notas/").and_then(|n| n.strip_suffix(".md")) {
        // O nome sai do conteúdo: se a sincronização for interrompida e repetida, a cópia é a mesma.
        let curto: String = id.chars().take(40).collect();
        out.arquivos.insert(format!("notas/{curto}-{:08x}.md", resumo(t.aqui)), com_titulo(t.aqui, &marca));
        out.avisos.push(format!("A anotação \"{}\" mudou nos dois computadores. Ficaram as duas versões.", titulo(t.la)));
    } else if let Some(skill) = nome.strip_prefix("skills/").and_then(|n| n.strip_suffix(".md")) {
        let curto: String = skill.chars().take(60).collect();
        out.arquivos.insert(format!("skills/{} {marca}.md", curto.trim_end()), t.aqui.to_string());
        out.avisos.push(format!("A skill \"{skill}\" mudou nos dois computadores. Ficaram as duas versões."));
    }
    t.la.to_string()
}

fn resumo(texto: &str) -> u32 {
    texto.bytes().fold(0x811c_9dc5, |h, b| (h ^ u32::from(b)).wrapping_mul(0x0100_0193))
}

pub(super) fn titulo(texto: &str) -> &str {
    texto.lines().map(|l| l.trim_start_matches(['#', '-', '*', ' ', '\t']).trim()).find(|l| !l.is_empty()).unwrap_or("Sem título")
}

/// Põe a marca no fim da primeira linha escrita, que é o título.
fn com_titulo(texto: &str, marca: &str) -> String {
    let mut feito = false;
    let linhas: Vec<String> = texto
        .split('\n')
        .map(|l| {
            if feito || l.trim().is_empty() {
                return l.to_string();
            }
            feito = true;
            format!("{} {marca}", l.trim_end())
        })
        .collect();
    linhas.join("\n")
}

/// Junção de texto linha a linha. Devolve o resultado e se houve mudança na mesma linha.
/// Com `uniao`, as linhas dos dois lados ficam.
fn texto(base: &str, aqui: &str, la: &str, uniao: bool) -> (String, bool) {
    // Sem a quebra no fim, a última linha de um lado gruda na primeira do outro.
    let inteiro = |t: &str| if t.is_empty() || t.ends_with('\n') { t.to_string() } else { format!("{t}\n") };
    let mut opcoes = MergeOptions::new();
    opcoes.set_conflict_style(ConflictStyle::Merge);
    let (mut junto, brigou) = match opcoes.merge(&inteiro(base), &inteiro(aqui), &inteiro(la)) {
        Ok(t) => (t, false),
        Err(t) => (if uniao { sem_marcas(&t) } else { t }, true),
    };
    if !aqui.ends_with('\n') && !la.ends_with('\n') && junto.ends_with('\n') {
        junto.pop();
    }
    (junto, brigou)
}

/// Tira as marcas de conflito e deixa os dois lados, sem repetir uma linha que já veio do primeiro.
fn sem_marcas(texto: &str) -> String {
    let mut out = String::new();
    let (mut lado, mut primeiro) = (0, Vec::new());
    for l in texto.split_inclusive('\n') {
        match lado {
            0 if l.starts_with("<<<<<<< ") => {
                lado = 1;
                primeiro.clear();
            }
            1 if l.trim_end() == "=======" => lado = 2,
            2 if l.starts_with(">>>>>>> ") => lado = 0,
            1 => {
                primeiro.push(l);
                out.push_str(l);
            }
            2 if primeiro.contains(&l) && !l.trim().is_empty() => {}
            _ => out.push_str(l),
        }
    }
    out
}

/// Lista de um item por linha: entra o que entrou em qualquer lado, sai o que saiu de qualquer lado.
fn linhas(t: &Tres) -> String {
    let lista = |s: &str| s.lines().map(str::to_string).filter(|l| !l.is_empty()).collect::<BTreeSet<_>>();
    let (b, a, l) = (lista(t.base.unwrap_or("")), lista(t.aqui), lista(t.la));
    let fica: Vec<String> = a.union(&l).filter(|i| !b.contains(*i) || (a.contains(*i) && l.contains(*i))).cloned().collect();
    if fica.is_empty() { String::new() } else { format!("{}\n", fica.join("\n")) }
}

// ---------- JSON: kanban, tipos de projeto e preferências ----------

fn json(t: &Tres, legivel: bool) -> String {
    let ler = |s: &str| serde_json::from_str::<Value>(s).ok();
    match (ler(t.aqui), ler(t.la)) {
        (Some(a), Some(l)) => {
            let junto = valor("", t.base.and_then(ler).as_ref(), &a, &l);
            if legivel { format!("{}\n", serde_json::to_string_pretty(&junto).unwrap_or_default()) } else { junto.to_string() }
        }
        // Um dos dois está quebrado: vale o que dá para ler.
        (None, Some(_)) => t.la.to_string(),
        _ => t.aqui.to_string(),
    }
}

fn valor(chave: &str, base: Option<&Value>, aqui: &Value, la: &Value) -> Value {
    if aqui == la || base == Some(la) {
        return aqui.clone();
    }
    if base == Some(aqui) {
        return la.clone();
    }
    match (aqui, la) {
        (Value::Object(a), Value::Object(l)) => {
            let b = base.and_then(Value::as_object);
            let mut out = Map::new();
            for k in a.keys().chain(l.keys().filter(|k| !a.contains_key(*k))) {
                if let Some(v) = presenca(k, b.and_then(|b| b.get(k)), a.get(k), l.get(k)) {
                    out.insert(k.clone(), v);
                }
            }
            Value::Object(out)
        }
        // Os anexos de uma tarefa: cada computador pode ter posto o seu na mesma tarefa, e ficam os dois.
        (Value::Array(a), Value::Array(l)) if chave == "anexos" => Value::Array(anexos(base, a, l)),
        (Value::Array(a), Value::Array(l)) if a.iter().chain(l).all(|v| id(v).is_some()) => {
            let vazio = Vec::new();
            Value::Array(por_id(base.and_then(Value::as_array).unwrap_or(&vazio), a, l))
        }
        // A descrição de uma tarefa é texto escrito à mão: linhas diferentes se juntam, como na anotação,
        // e só quando os dois mexeram na mesma linha é que ficam as duas versões.
        (Value::String(a), Value::String(l)) if chave == "description" && !a.trim().is_empty() && !l.trim().is_empty() => {
            let (junto, brigou) = texto(base.and_then(Value::as_str).unwrap_or(""), a, l, false);
            Value::String(if brigou { format!("{a}\n\n--- versão do outro computador ---\n{l}") } else { junto })
        }
        _ => aqui.clone(),
    }
}

/// Lista sem `id`, item por item: fica o que está nos dois lados e o que entrou em qualquer um deles.
/// Sai o que saiu de um lado e o outro não tocou. A ordem é a daqui, com os de lá no fim.
fn anexos(base: Option<&Value>, aqui: &[Value], la: &[Value]) -> Vec<Value> {
    let vazio = Vec::new();
    let b = base.and_then(Value::as_array).unwrap_or(&vazio);
    let tem = |l: &[Value], v: &Value| l.contains(v);
    let fica = |v: &Value| (tem(aqui, v) && tem(la, v)) || !tem(b, v);
    let mut out: Vec<Value> = aqui.iter().filter(|v| fica(v)).cloned().collect();
    for v in la.iter().filter(|v| fica(v)) {
        if !out.contains(v) {
            out.push(v.clone());
        }
    }
    out
}

/// Um item que pode existir ou não em cada lado. Apagado de um lado só some se o outro não mexeu nele.
fn presenca(chave: &str, base: Option<&Value>, aqui: Option<&Value>, la: Option<&Value>) -> Option<Value> {
    match (aqui, la) {
        (Some(a), Some(l)) => Some(valor(chave, base, a, l)),
        (Some(v), None) | (None, Some(v)) => (base != Some(v)).then(|| v.clone()),
        (None, None) => None,
    }
}

fn id(v: &Value) -> Option<&str> {
    v.get("id")?.as_str()
}

/// Listas de itens com `id` (tarefas, temas, tipos de projeto). A ordem é a do lado que mexeu nela.
fn por_id(base: &[Value], aqui: &[Value], la: &[Value]) -> Vec<Value> {
    let acha = |l: &'_ [Value], i: &str| l.iter().find(|v| id(v) == Some(i)).cloned();
    let comuns = |l: &[Value], outra: &[Value]| l.iter().filter_map(id).filter(|i| acha(outra, i).is_some()).map(String::from).collect::<Vec<_>>();
    let mexeu_aqui = comuns(aqui, base) != comuns(base, aqui);
    let (primeira, segunda) = if mexeu_aqui { (aqui, la) } else { (la, aqui) };
    let mut ordem: Vec<&str> = primeira.iter().filter_map(id).collect();
    for i in segunda.iter().filter_map(id) {
        if !ordem.contains(&i) {
            ordem.push(i);
        }
    }
    ordem.iter().filter_map(|i| presenca("", acha(base, i).as_ref(), acha(aqui, i).as_ref(), acha(la, i).as_ref())).collect()
}

// ---------- Marcas do Kanban ----------

/// O arquivo de marcas não é o quadro: faltar nele é não ter marca, não é ter sido excluído.
/// Cada marca se junta por si, para a dúvida respondida num computador não voltar porque o outro
/// mexeu na prioridade do mesmo cartão. Cartão que fica sem marca nenhuma sai da lista.
fn marcas(t: &Tres) -> String {
    let ler = |s: &str| serde_json::from_str::<Value>(s).ok();
    let (Some(a), Some(l)) = (ler(t.aqui), ler(t.la)) else {
        return if ler(t.aqui).is_some() { t.aqui.to_string() } else { t.la.to_string() };
    };
    let b = t.base.and_then(ler);
    let lista = |v: &Value| v.get("cards").and_then(Value::as_array).cloned().unwrap_or_default();
    let (ca, cl, cb) = (lista(&a), lista(&l), b.as_ref().map(lista).unwrap_or_default());
    let acha = |de: &[Value], i: &str| de.iter().find(|v| id(v) == Some(i)).cloned();
    let mut ordem: Vec<String> = ca.iter().filter_map(id).map(String::from).collect();
    for i in cl.iter().filter_map(id) {
        if !ordem.iter().any(|x| x == i) {
            ordem.push(i.to_string());
        }
    }
    let vazio = Value::Object(Map::new());
    let mut juntas = Vec::new();
    for i in &ordem {
        let (va, vl) = (acha(&ca, i).unwrap_or_else(|| vazio.clone()), acha(&cl, i).unwrap_or_else(|| vazio.clone()));
        let mut junta = valor("", acha(&cb, i).as_ref(), &va, &vl);
        let Some(campos) = junta.as_object_mut() else { continue };
        // Sem o id a linha não serve para nada, e a junção campo a campo pode tê-lo deixado de fora.
        campos.insert("id".to_string(), Value::String(i.clone()));
        if campos.len() > 1 {
            juntas.push(junta);
        }
    }
    // O resto do arquivo (a versão dele, e o que uma versão mais nova guardar) também se junta
    // campo a campo: com os dois lados mexidos, o que veio da nuvem não pode se perder.
    let sem_cards = |v: &Value| {
        let mut v = v.clone();
        v.as_object_mut().map(|o| o.remove("cards"));
        v
    };
    let mut fora = valor("", b.as_ref().map(sem_cards).as_ref(), &sem_cards(&a), &sem_cards(&l));
    let Some(campos) = fora.as_object_mut() else { return t.aqui.to_string() };
    campos.insert("cards".to_string(), Value::Array(juntas));
    format!("{}\n", serde_json::to_string_pretty(&fora).unwrap_or_default())
}

/// A marca acompanha o cartão: a de cartão que já não está no quadro sai, e o cartão que um
/// computador manteve e o outro excluiu volta com as marcas de quem o manteve.
fn marcas_dos_cartoes(arquivos: &mut Arquivos, aqui: &Arquivos, la: &Arquivos) {
    let cards = |lado: &Arquivos, nome: &str| -> Option<Vec<Value>> {
        let v: Value = serde_json::from_str(lado.get(nome)?).ok()?;
        Some(v.get("cards")?.as_array()?.clone())
    };
    let ids = |lado: &Arquivos| -> Option<BTreeSet<String>> {
        Some(cards(lado, "kanban.json")?.iter().filter_map(id).map(String::from).collect())
    };
    let Some(mut arquivo) = arquivos.get(MARCAS).and_then(|t| serde_json::from_str::<Value>(t).ok()) else { return };
    let (Some(_), Some(antes)) = (arquivos.get("kanban.json"), cards(arquivos, MARCAS)) else { return };
    // Quadro que não dá para ler não diz que cartão saiu: sem conseguir lê-lo, as marcas ficam como estão.
    let Some(ficaram) = ids(arquivos) else { return };
    let mut depois: Vec<Value> = antes.iter().filter(|m| id(m).is_some_and(|i| ficaram.contains(i))).cloned().collect();
    let lados = [(ids(aqui).unwrap_or_default(), cards(aqui, MARCAS)), (ids(la).unwrap_or_default(), cards(la, MARCAS))];
    let sem_marca: Vec<&String> = ficaram.iter().filter(|i| !depois.iter().any(|m| id(m) == Some(i.as_str()))).collect();
    for i in sem_marca {
        for (n, (quadro, marcas)) in lados.iter().enumerate() {
            let perdido = quadro.contains(i) && !lados[1 - n].0.contains(i);
            if let (true, Some(m)) = (perdido, marcas.as_deref().unwrap_or(&[]).iter().find(|m| id(m) == Some(i.as_str()))) {
                depois.push(m.clone());
                break;
            }
        }
    }
    if depois != antes {
        if let Some(campos) = arquivo.as_object_mut() {
            campos.insert("cards".to_string(), Value::Array(depois));
        }
        arquivos.insert(MARCAS.to_string(), format!("{}\n", serde_json::to_string_pretty(&arquivo).unwrap_or_default()));
    }
}

// ---------- Bots ----------

/// Cabeçalho (`chave: valor` entre `---`) e função de um bot.
pub fn partes_do_bot(texto: &str) -> (Vec<(String, String)>, String) {
    let texto = texto.replace("\r\n", "\n");
    let Some((topo, corpo)) = texto.strip_prefix("---\n").and_then(|t| t.split_once("\n---")) else {
        return (Vec::new(), texto);
    };
    let campos = topo.lines().filter_map(|l| l.split_once(':')).map(|(k, v)| (k.trim().to_string(), v.trim().to_string())).collect();
    (campos, corpo.trim_start_matches('\n').to_string())
}

pub fn montar_bot(campos: &[(String, String)], funcao: &str) -> String {
    let topo: Vec<String> = campos.iter().map(|(k, v)| format!("{k}: {v}").trim_end().to_string()).collect();
    format!("---\n{}\n---\n\n{funcao}", topo.join("\n"))
}

pub(super) fn campo<'a>(bot: &'a str, nome: &str) -> Option<&'a str> {
    bot.lines().skip(1).take_while(|l| *l != "---").find_map(|l| l.split_once(':').filter(|(k, _)| *k == nome)).map(|(_, v)| v.trim())
}

/// Cada configuração por si; a função como texto. Devolve também se a função deste computador passou por cima da outra.
fn bot(t: &Tres) -> (String, bool) {
    let (b, fb) = partes_do_bot(t.base.unwrap_or(""));
    let ((a, fa), (l, fl)) = (partes_do_bot(t.aqui), partes_do_bot(t.la));
    let acha = |lista: &[(String, String)], k: &str| lista.iter().find(|(c, _)| c == k).map(|(_, v)| v.clone());
    let mut campos = Vec::new();
    for (k, _) in a.iter().chain(l.iter().filter(|(k, _)| acha(&a, k).is_none())) {
        let (vb, va, vl) = (acha(&b, k), acha(&a, k), acha(&l, k));
        let v = if va == vb && vl.is_some() { vl } else { va.or(vl) };
        campos.push((k.clone(), v.unwrap_or_default()));
    }
    let (junto, brigou) = texto(&fb, &fa, &fl, false);
    (montar_bot(&campos, if brigou { &fa } else { &junto }), brigou)
}

/// Conversas guardadas por bot, como em src/historico.ts.
const MAX_CONVERSAS: usize = 50;

/// Teto duro: nem com muitas continuações o arquivo cresce sem parar. Igual a src/historico.ts.
const TETO_CONVERSAS: usize = 2 * MAX_CONVERSAS;

/// Gatilho da troca que continua a resposta anterior, como em src/historico.ts.
const CONTINUACAO: &str = "continuação";

/// O mesmo corte de `cortarHistorico` (src/historico.ts): a continuação não gasta vaga, ela conta junto
/// com o pedido que a originou, que vem logo depois dela na lista.
fn cortar(todas: &mut Vec<Value>) {
    let continuacao = |v: &Value| v["gatilho"].as_str() == Some(CONTINUACAO);
    let mut pedidos = 0;
    for i in 0..todas.len().min(TETO_CONVERSAS) {
        if continuacao(&todas[i]) {
            continue;
        }
        pedidos += 1;
        // Passou do limite: sai este pedido e as continuações dele, que estão logo antes.
        if pedidos > MAX_CONVERSAS {
            let mut corte = i;
            while corte > 0 && continuacao(&todas[corte - 1]) {
                corte -= 1;
            }
            todas.truncate(corte);
            return;
        }
    }
    todas.truncate(TETO_CONVERSAS);
}

/// As conversas dos dois computadores, da mais nova para a mais antiga. Cada uma é reconhecida pela hora.
fn conversas(t: &Tres) -> String {
    let ler = |s: &str| serde_json::from_str::<Vec<Value>>(s).unwrap_or_default();
    let hora = |v: &Value| v["em"].as_i64().unwrap_or(0);
    let mut todas = ler(t.aqui);
    for v in ler(t.la) {
        if !todas.iter().any(|x| hora(x) == hora(&v)) {
            todas.push(v);
        }
    }
    todas.sort_by_key(|v| std::cmp::Reverse(hora(v)));
    cortar(&mut todas);
    serde_json::to_string(&todas).unwrap_or_default()
}

/// Um bot apagado de um lado e com memória nova do outro continua inteiro.
fn bots_inteiros(arquivos: &mut Arquivos, aqui: &Arquivos, la: &Arquivos) {
    let pastas: BTreeSet<String> = arquivos.keys().filter_map(|k| k.strip_prefix("bots/")?.split_once('/').map(|(id, _)| format!("bots/{id}/"))).collect();
    for pasta in pastas {
        let bot = format!("{pasta}bot.md");
        if arquivos.contains_key(&bot) {
            continue;
        }
        match aqui.get(&bot).or_else(|| la.get(&bot)) {
            Some(texto) => {
                arquivos.insert(bot, texto.clone());
                // O resto dele também, de quem ainda tem.
                for (k, v) in aqui.iter().chain(la).filter(|(k, _)| k.starts_with(&pasta)) {
                    arquivos.entry(k.clone()).or_insert_with(|| v.clone());
                }
            }
            None => arquivos.retain(|k, _| !k.starts_with(&pasta)),
        }
    }
}

/// "Revisar" e "revisar" são o mesmo arquivo no Windows e no Mac: a segunda ganha um número.
fn skills_sem_repetir(arquivos: &mut Arquivos) {
    let mut vistas = BTreeSet::new();
    let nomes: Vec<String> = arquivos.keys().filter(|k| k.starts_with("skills/")).cloned().collect();
    for nome in nomes {
        if vistas.insert(nome.to_lowercase()) {
            continue;
        }
        let raiz = nome.trim_end_matches(".md").to_string();
        let livre = (2..).map(|n| format!("{raiz} ({n}).md")).find(|n| !vistas.contains(&n.to_lowercase()) && !arquivos.contains_key(n)).unwrap_or_default();
        vistas.insert(livre.to_lowercase());
        if let Some(texto) = arquivos.remove(&nome) {
            arquivos.insert(livre, texto);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn arquivos(lista: &[(&str, &str)]) -> Arquivos {
        lista.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect()
    }
    fn faz(base: &[(&str, &str)], aqui: &[(&str, &str)], la: &[(&str, &str)]) -> Juntado {
        juntar(&arquivos(base), &arquivos(aqui), &arquivos(la), "PC")
    }

    #[test]
    fn vale_o_lado_que_mudou_e_apagar_so_apaga_o_que_ninguem_mexeu() {
        let b = [("notas/a.md", "a"), ("notas/b.md", "b"), ("notas/c.md", "c"), ("notas/d.md", "d")];
        let r = faz(&b, &[("notas/a.md", "a2"), ("notas/b.md", "b"), ("notas/d.md", "d2"), ("notas/n.md", "n")], &[("notas/a.md", "a"), ("notas/b.md", "b2"), ("notas/c.md", "c"), ("notas/m.md", "m")]);
        assert_eq!(r.arquivos, arquivos(&[("notas/a.md", "a2"), ("notas/b.md", "b2"), ("notas/d.md", "d2"), ("notas/m.md", "m"), ("notas/n.md", "n")]));
        assert!(r.avisos.is_empty());
    }

    #[test]
    fn primeira_vez_soma_os_dois_lados() {
        let r = faz(&[], &[("notas/a.md", "a"), ("daily/2026-12-28.md", "# Daily\n\n## Hoje\n\n- um\n")], &[("notas/b.md", "b"), ("daily/2026-12-28.md", "# Daily\n\n## Hoje\n\n- dois\n")]);
        let d = &r.arquivos["daily/2026-12-28.md"];
        assert!(d.contains("- um\n") && d.contains("- dois\n") && d.matches("## Hoje").count() == 1, "{d}");
        assert_eq!(r.arquivos.len(), 3);
    }

    #[test]
    fn anotacao_junta_linhas_diferentes_e_guarda_as_duas_na_mesma_linha() {
        let b = "Titulo\n\num\n\ndois\n\ntres";
        let r = faz(&[("notas/a.md", b)], &[("notas/a.md", "Titulo\n\num!\n\ndois\n\ntres")], &[("notas/a.md", "Titulo\n\num\n\ndois\n\ntres!")]);
        assert_eq!(r.arquivos, arquivos(&[("notas/a.md", "Titulo\n\num!\n\ndois\n\ntres!")]));

        let r = faz(&[("notas/a.md", "T\nx")], &[("notas/a.md", "T\naqui")], &[("notas/a.md", "T\nla")]);
        assert_eq!(r.arquivos["notas/a.md"], "T\nla");
        assert_eq!(r.arquivos.values().filter(|v| *v == "T (versão de PC)\naqui").count(), 1);
        assert_eq!(r.avisos.len(), 1);
        // Repetir depois de aplicar, antes de enviar, não cria outra cópia.
        let aplicado: Vec<(&str, &str)> = r.arquivos.iter().map(|(k, v)| (k.as_str(), v.as_str())).collect();
        assert_eq!(faz(&[("notas/a.md", "T\nx")], &aplicado, &[("notas/a.md", "T\nla")]).arquivos, r.arquivos);
    }

    #[test]
    fn arquivar_de_um_lado_e_editar_do_outro_valem_os_dois() {
        let r = faz(&[("notas/a.md", "a"), (ARQUIVADAS, "z\n")], &[("notas/a.md", "a"), (ARQUIVADAS, "a\nz\n")], &[("notas/a.md", "a2"), (ARQUIVADAS, "b\n")]);
        assert_eq!((r.arquivos["notas/a.md"].as_str(), r.arquivos[ARQUIVADAS].as_str()), ("a2", "a\nb\n"));
    }

    #[test]
    fn kanban_junta_tarefa_por_tarefa_e_campo_por_campo() {
        let q = |c: &str| format!("{{\"version\":1,\"cards\":[{c}]}}");
        let base = q(r#"{"id":"1","title":"a","column":"todo","description":"x"},{"id":"2","title":"b","column":"todo"},{"id":"3","title":"c","column":"todo"}"#);
        let aqui = q(r#"{"id":"1","title":"a","column":"doing","description":"meu"},{"id":"3","title":"c","column":"todo"},{"id":"4","title":"novo aqui","column":"todo"}"#);
        let la = q(r#"{"id":"1","title":"A","column":"todo","description":"dele"},{"id":"2","title":"b","column":"todo"},{"id":"3","title":"c","column":"done"},{"id":"5","title":"novo la","column":"todo"}"#);
        let r = faz(&[("kanban.json", &base)], &[("kanban.json", &aqui)], &[("kanban.json", &la)]);
        let v: Value = serde_json::from_str(&r.arquivos["kanban.json"]).unwrap();
        let c = v["cards"].as_array().unwrap();
        let ids: BTreeSet<_> = c.iter().filter_map(id).collect();
        assert_eq!(ids, BTreeSet::from(["1", "3", "4", "5"]));
        let um = c.iter().find(|x| id(x) == Some("1")).unwrap();
        assert_eq!((um["title"].as_str(), um["column"].as_str()), (Some("A"), Some("doing")));
        assert!(um["description"].as_str().unwrap().contains("meu") && um["description"].as_str().unwrap().contains("dele"));
        assert_eq!(c.iter().find(|x| id(x) == Some("3")).unwrap()["column"], "done");
        // Quebrado de um lado: vale o outro.
        assert_eq!(faz(&[("kanban.json", &base)], &[("kanban.json", "{<<<")], &[("kanban.json", &la)]).arquivos["kanban.json"], la);
    }

    #[test]
    fn descricao_mudada_em_linhas_diferentes_junta_sem_falar_em_outro_computador() {
        let q = |d: &str| format!(r#"{{"version":1,"cards":[{{"id":"1","title":"a","column":"todo","description":{}}}]}}"#, Value::String(d.to_string()));
        let descricao = |r: &Juntado| serde_json::from_str::<Value>(&r.arquivos["kanban.json"]).unwrap()["cards"][0]["description"].as_str().unwrap().to_string();
        let base = q("passo 1\npasso 2\npasso 3\n");
        // Cada computador escreveu numa linha: as duas ficam, como numa anotação.
        let r = faz(
            &[("kanban.json", &base)],
            &[("kanban.json", &q("passo 1, com o link\npasso 2\npasso 3\n"))],
            &[("kanban.json", &q("passo 1\npasso 2\npasso 3, com a data\n"))],
        );
        assert_eq!(descricao(&r), "passo 1, com o link\npasso 2\npasso 3, com a data\n");
        // Na mesma linha é briga de verdade: ficam as duas versões, e nada se perde.
        let briga = faz(
            &[("kanban.json", &base)],
            &[("kanban.json", &q("passo 1 daqui\npasso 2\npasso 3\n"))],
            &[("kanban.json", &q("passo 1 de lá\npasso 2\npasso 3\n"))],
        );
        let d = descricao(&briga);
        assert!(d.contains("passo 1 daqui") && d.contains("passo 1 de lá") && d.contains("versão do outro computador"), "{d}");
    }

    #[test]
    fn imagem_posta_nos_dois_computadores_na_mesma_tarefa_fica_inteira() {
        let q = |anexos: &str| format!(r#"{{"version":1,"cards":[{{"id":"1","title":"a","column":"todo","anexos":[{anexos}]}}]}}"#);
        let foto = |n: &str| format!(r#""anexos-kanban/{n}.png""#);
        let base = q(&foto("velha"));
        let aqui = q(&format!("{},{}", foto("velha"), foto("do-mac")));
        let la = q(&format!("{},{}", foto("velha"), foto("do-windows")));
        let r = faz(&[("kanban.json", &base)], &[("kanban.json", &aqui)], &[("kanban.json", &la)]);
        let v: Value = serde_json::from_str(&r.arquivos["kanban.json"]).unwrap();
        let anexos: Vec<&str> = v["cards"][0]["anexos"].as_array().unwrap().iter().filter_map(Value::as_str).collect();
        assert_eq!(anexos, ["anexos-kanban/velha.png", "anexos-kanban/do-mac.png", "anexos-kanban/do-windows.png"]);

        // Tirada de um lado, sem o outro mexer, ela sai mesmo; e a nova do outro lado continua.
        let r = faz(&[("kanban.json", &base)], &[("kanban.json", &q(""))], &[("kanban.json", &la)]);
        let v: Value = serde_json::from_str(&r.arquivos["kanban.json"]).unwrap();
        let anexos: Vec<&str> = v["cards"][0]["anexos"].as_array().unwrap().iter().filter_map(Value::as_str).collect();
        assert_eq!(anexos, ["anexos-kanban/do-windows.png"]);
    }

    #[test]
    fn bot_junta_configuracao_e_memoria_e_nao_fica_pela_metade() {
        let md = |modelo: &str, papel: &str, f: &str| format!("---\nnome: CTO\nmodelo: {modelo}\npapel: {papel}\n---\n\n{f}\n");
        let (b, a, l) = (md("m1", "p1", "um\n\ndois"), md("m2", "p1", "um\n\ndois!"), md("m1", "p2", "um!\n\ndois"));
        let r = faz(&[("bots/x/bot.md", &b), ("bots/x/memoria.md", "- a\n")], &[("bots/x/bot.md", &a), ("bots/x/memoria.md", "- a\n- aqui\n")], &[("bots/x/bot.md", &l), ("bots/x/memoria.md", "- a\n- la\n")]);
        assert_eq!(r.arquivos["bots/x/bot.md"], md("m2", "p2", "um!\n\ndois!"));
        assert!(["- a\n", "- aqui\n", "- la\n"].iter().all(|m| r.arquivos["bots/x/memoria.md"].contains(m)));
        let (a, l) = (md("m1", "p1", "minha"), md("m1", "p1", "dele"));
        let r = faz(&[("bots/x/bot.md", &b)], &[("bots/x/bot.md", &a)], &[("bots/x/bot.md", &l)]);
        assert_eq!((r.arquivos["bots/x/bot.md"].as_str(), r.avisos.len()), (a.as_str(), 1));
        // Excluído aqui, mas aprendeu algo lá.
        let r = faz(&[("bots/x/bot.md", &b), ("bots/x/memoria.md", "a")], &[], &[("bots/x/bot.md", &b), ("bots/x/memoria.md", "b")]);
        assert_eq!(r.arquivos.len(), 2);
        assert!(faz(&[("bots/x/bot.md", &b), ("bots/x/memoria.md", "a")], &[], &[("bots/x/bot.md", &b), ("bots/x/memoria.md", "a")]).arquivos.is_empty());
    }

    #[test]
    fn quadro_junta_o_que_cada_computador_desenhou() {
        let q = |itens: &str| format!(r#"{{"nome":"Fluxo","itens":[{itens}],"ligacoes":[]}}"#);
        let (a, b, c) = (r#"{"id":"a","x":1}"#, r#"{"id":"b","x":2}"#, r#"{"id":"c","x":3}"#);
        let j = faz(&[("quadros/q.json", &q(a))], &[("quadros/q.json", &q(&format!("{a},{b}")))], &[("quadros/q.json", &q(&format!("{},{c}", a.replace('1', "9"))))]);
        let v: Value = serde_json::from_str(&j.arquivos["quadros/q.json"]).unwrap();
        let itens: Vec<(&str, i64)> = v["itens"].as_array().unwrap().iter().map(|i| (i["id"].as_str().unwrap(), i["x"].as_i64().unwrap())).collect();
        assert_eq!(itens.len(), 3);
        assert!(itens.contains(&("a", 9)) && itens.contains(&("b", 2)) && itens.contains(&("c", 3)));
    }

    #[test]
    fn preferencias_da_conta_chegam_num_computador_novo() {
        let p = "preferencias/preferencias.json";
        assert_eq!(faz(&[], &[(p, r#"{"a":1,"b":1}"#)], &[(p, r#"{"a":2,"b":2}"#)]).arquivos[p], r#"{"a":2,"b":2}"#);
        assert_eq!(faz(&[(p, r#"{"a":1,"b":1}"#)], &[(p, r#"{"a":3,"b":1}"#)], &[(p, r#"{"a":1,"b":2}"#)]).arquivos[p], r#"{"a":3,"b":2}"#);
    }

    #[test]
    fn conversas_dos_dois_lados_ficam_em_ordem() {
        let r = faz(&[("bots/x/bot.md", "b"), ("bots/x/historico.json", r#"[{"em":1}]"#)], &[("bots/x/bot.md", "b"), ("bots/x/historico.json", r#"[{"em":3,"texto":"aqui"},{"em":1}]"#)], &[("bots/x/bot.md", "b"), ("bots/x/historico.json", r#"[{"em":2},{"em":1}]"#)]);
        let v: Vec<Value> = serde_json::from_str(&r.arquivos["bots/x/historico.json"]).unwrap();
        assert_eq!(v.iter().map(|x| x["em"].as_i64().unwrap()).collect::<Vec<_>>(), [3, 2, 1]);
        assert_eq!(v[0]["texto"], "aqui");
    }

    #[test]
    fn historico_dos_dois_lados_guarda_50_pedidos_com_as_continuacoes() {
        // 60 pedidos; as dez mais novas e a de número 51 têm uma continuação, que é mais nova que o pedido.
        let mut itens: Vec<Value> = Vec::new();
        for i in 0..60i64 {
            let em = (60 - i) * 10;
            if i < 10 || i == 50 {
                itens.push(serde_json::json!({"em": em + 1, "gatilho": "continuação"}));
            }
            itens.push(serde_json::json!({"em": em}));
        }
        let lado = |resto: usize| {
            let meu: Vec<&Value> = itens.iter().enumerate().filter(|(i, _)| i % 2 == resto).map(|(_, v)| v).collect();
            serde_json::to_string(&meu).unwrap()
        };
        let (aqui, la) = (lado(0), lado(1));
        let r = faz(
            &[("bots/x/bot.md", "b"), ("bots/x/historico.json", "[]")],
            &[("bots/x/bot.md", "b"), ("bots/x/historico.json", &aqui)],
            &[("bots/x/bot.md", "b"), ("bots/x/historico.json", &la)],
        );
        let v: Vec<Value> = serde_json::from_str(&r.arquivos["bots/x/historico.json"]).unwrap();
        let pedidos = v.iter().filter(|x| x["gatilho"].as_str() != Some("continuação")).count();
        assert_eq!((pedidos, v.len()), (50, 60));
        // O pedido mais antigo que ficou é o quinquagésimo; a continuação do seguinte saiu junto com ele.
        assert_eq!(v.last().unwrap()["em"], 110);
        assert!(!v.iter().any(|x| x["em"] == 101));
    }

    #[test]
    fn skills_iguais_no_windows_nao_se_apagam() {
        let r = faz(&[], &[("skills/Revisar.md", "a")], &[("skills/revisar.md", "b")]);
        assert_eq!(r.arquivos.len(), 2);
        assert_eq!(r.arquivos.keys().map(|k| k.to_lowercase()).collect::<BTreeSet<_>>().len(), 2);
    }
}
