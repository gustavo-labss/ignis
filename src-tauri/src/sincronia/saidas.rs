//! O que uma sincronização tiraria deste computador. Quando é muita coisa, o IGNIS pergunta antes.
//! Serve de guarda para o caso de a nuvem voltar com menos do que tinha (um envio interrompido no outro
//! computador, ou uma conta recriada): nada sai sem o usuário ver a lista.

use super::juntar::{campo, titulo, Arquivos};
use super::nuvem::marca;
use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeSet;

/// Acima disto de uma vez, pergunta.
const MUITOS: usize = 10;
/// Metade de um tipo só conta a partir de tantos itens.
const POUCOS: usize = 3;

pub struct Saida {
    tipo: &'static str,
    /// Nome do arquivo, ou o id da tarefa do Kanban.
    chave: String,
    /// Como o usuário conhece o item.
    nome: String,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Grupo {
    pub tipo: &'static str,
    pub nomes: Vec<String>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Pergunta {
    /// Identifica esta lista: a resposta só vale para ela.
    pub chave: String,
    pub total: usize,
    pub grupos: Vec<Grupo>,
}

fn tipo(arquivo: &str) -> Option<&'static str> {
    match arquivo.split('/').collect::<Vec<_>>()[..] {
        ["notas", n] if n.ends_with(".md") => Some("anotacao"),
        ["daily", _] => Some("daily"),
        ["skills", _] => Some("skill"),
        ["quadros", _] => Some("quadro"),
        ["bots", _, "bot.md"] => Some("bot"),
        ["perfis.json"] => Some("tipos"),
        _ => None,
    }
}

fn nome(arquivo: &str, texto: &str) -> String {
    let curto = arquivo.rsplit('/').next().unwrap_or(arquivo);
    let curto = curto.rsplit_once('.').map_or(curto, |(n, _)| n).to_string();
    match tipo(arquivo) {
        Some("anotacao") => titulo(texto).chars().take(80).collect(),
        Some("bot") => campo(texto, "nome").unwrap_or("Bot").to_string(),
        Some("quadro") => serde_json::from_str::<Value>(texto).ok().and_then(|v| v["nome"].as_str().map(String::from)).unwrap_or(curto),
        Some("tipos") => "Tipos de projeto".into(),
        _ => curto,
    }
}

/// Id e título de cada tarefa do Kanban. O quadro é um arquivo só: sem isto, tarefas sumiriam sem pergunta.
pub fn tarefas(kanban: Option<&String>) -> Vec<(String, String)> {
    let Some(v) = kanban.and_then(|k| serde_json::from_str::<Value>(k).ok()) else { return Vec::new() };
    let cartoes = v["cards"].as_array().into_iter().flatten();
    cartoes.filter_map(|c| Some((c["id"].as_str()?.to_string(), c["title"].as_str().unwrap_or_default().to_string()))).collect()
}

/// O que existe aqui (`daqui`) e deixaria de existir (`depois`).
pub fn o_que_sai(daqui: &Arquivos, depois: &Arquivos) -> Vec<Saida> {
    let mut out: Vec<Saida> = daqui
        .iter()
        .filter(|(k, _)| !depois.contains_key(*k))
        .filter_map(|(k, t)| Some(Saida { tipo: tipo(k)?, chave: k.clone(), nome: nome(k, t) }))
        .collect();
    let ficam: BTreeSet<String> = tarefas(depois.get("kanban.json")).into_iter().map(|(id, _)| id).collect();
    out.extend(tarefas(daqui.get("kanban.json")).into_iter().filter(|(id, _)| !ficam.contains(id)).map(|(id, t)| Saida { tipo: "tarefa", chave: id, nome: t }));
    out
}

pub fn muitas(saidas: &[Saida], daqui: &Arquivos) -> bool {
    if saidas.len() > MUITOS {
        return true;
    }
    let tipos: BTreeSet<&str> = saidas.iter().map(|s| s.tipo).collect();
    tipos.into_iter().any(|t| {
        let ha = if t == "tarefa" { tarefas(daqui.get("kanban.json")).len() } else { daqui.keys().filter(|k| tipo(k) == Some(t)).count() };
        let sai = saidas.iter().filter(|s| s.tipo == t).count();
        ha >= POUCOS && sai * 2 > ha
    })
}

pub fn pergunta(saidas: &[Saida]) -> Pergunta {
    let mut grupos: Vec<Grupo> = Vec::new();
    for s in saidas {
        match grupos.iter_mut().find(|g| g.tipo == s.tipo) {
            Some(g) => g.nomes.push(s.nome.clone()),
            None => grupos.push(Grupo { tipo: s.tipo, nomes: vec![s.nome.clone()] }),
        }
    }
    let chaves: Vec<&str> = saidas.iter().map(|s| s.chave.as_str()).collect();
    Pergunta { chave: marca(&chaves.join("\n")), total: saidas.len(), grupos }
}

/// "Manter e reenviar": tira os itens da versão comum, e assim eles contam como novos aqui.
pub fn manter(comum: &mut Arquivos, saidas: &[Saida]) {
    let mut ids = BTreeSet::new();
    for s in saidas {
        match (s.tipo, s.chave.strip_suffix("bot.md")) {
            ("tarefa", _) => {
                ids.insert(s.chave.as_str());
            }
            // Um bot volta inteiro, com a memória e as conversas.
            ("bot", Some(pasta)) => comum.retain(|k, _| !k.starts_with(pasta)),
            _ => {
                comum.remove(&s.chave);
            }
        }
    }
    if ids.is_empty() {
        return;
    }
    let Some(mut v) = comum.get("kanban.json").and_then(|k| serde_json::from_str::<Value>(k).ok()) else { return };
    if let Some(cartoes) = v["cards"].as_array_mut() {
        cartoes.retain(|c| !c["id"].as_str().is_some_and(|id| ids.contains(id)));
    }
    comum.insert("kanban.json".into(), v.to_string());
}

#[cfg(test)]
mod tests {
    use super::*;

    fn a(pares: &[(&str, &str)]) -> Arquivos {
        pares.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect()
    }

    #[test]
    fn pergunta_so_quando_e_muito() {
        let notas: Vec<(String, String)> = (0..30).map(|i| (format!("notas/{i}.md"), format!("# Nota {i}"))).collect();
        let daqui: Arquivos = notas.iter().cloned().collect();
        let sem = |n: usize| -> Arquivos { notas.iter().skip(n).cloned().collect() };
        assert!(!muitas(&o_que_sai(&daqui, &sem(10)), &daqui));
        assert!(muitas(&o_que_sai(&daqui, &sem(11)), &daqui));
        // Metade de um tipo pequeno também pergunta; um item de dois, não.
        let tres = a(&[("skills/a.md", ""), ("skills/b.md", ""), ("skills/c.md", "")]);
        assert!(muitas(&o_que_sai(&tres, &a(&[("skills/a.md", "")])), &tres));
        let dois = a(&[("skills/a.md", ""), ("skills/b.md", "")]);
        assert!(!muitas(&o_que_sai(&dois, &a(&[])), &dois));
    }

    #[test]
    fn tarefas_do_kanban_contam_e_podem_ser_mantidas() {
        let quadro = |ids: &[&str]| format!(r#"{{"cards":[{}]}}"#, ids.iter().map(|i| format!(r#"{{"id":"{i}","title":"T {i}"}}"#)).collect::<Vec<_>>().join(","));
        let daqui = a(&[("kanban.json", &quadro(&["1", "2", "3"])), ("bots/x/bot.md", "---\nnome: CTO\n---\n\nf")]);
        let depois = a(&[("kanban.json", &quadro(&["3"]))]);
        let saidas = o_que_sai(&daqui, &depois);
        assert!(muitas(&saidas, &daqui));
        let p = pergunta(&saidas);
        assert_eq!(p.total, 3);
        assert_eq!(p.grupos, [Grupo { tipo: "bot", nomes: vec!["CTO".into()] }, Grupo { tipo: "tarefa", nomes: vec!["T 1".into(), "T 2".into()] }]);
        let mut comum = daqui.clone();
        comum.insert("bots/x/memoria.md".into(), "m".into());
        manter(&mut comum, &saidas);
        assert_eq!(comum.keys().collect::<Vec<_>>(), ["kanban.json"]);
        assert_eq!(tarefas(comum.get("kanban.json")), [("3".to_string(), "T 3".to_string())]);
    }
}
