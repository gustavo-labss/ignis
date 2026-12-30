//! Do espelho de volta para a pasta do IGNIS. Nunca passa por cima do que já existe.

use super::{cards, gravar, Fora};
use serde::Serialize;
use serde_json::{Map, Value};
use std::fs;
use std::path::Path;

#[derive(Serialize, Debug, Default)]
pub struct Restauro {
    pub arquivos: usize,
    /// Não foram gravados, e por quê.
    pub fora: Vec<Fora>,
    /// As preferências da tela, para a interface aplicar.
    pub preferencias: Option<String>,
}

fn sem_bloco(t: &str) -> Option<&str> {
    t.strip_prefix("```json\n")?.strip_suffix("\n```\n")
}

/// Para onde volta um arquivo do espelho e com que conteúdo. `None`: é só informação.
fn volta(rel: &str, texto: &str) -> Option<(String, String)> {
    let partes: Vec<&str> = rel.split('/').collect();
    let puro = || Some(texto.to_string());
    let json = || sem_bloco(texto).map(String::from);
    let (destino, texto) = match partes[..] {
        ["projetos", _, "bots", pasta, f] => (format!("bots/{}/{f}", pasta.rsplit_once("--")?.1), puro()),
        ["skills", _] | ["daily", _] | ["notas", ..] => (rel.to_string(), puro()),
        ["quadros", n] => (format!("quadros/{}.json", n.strip_suffix(".md")?), json()),
        ["config", "perfis.md"] => ("perfis.json".into(), json()),
        ["config", "preferencias.md"] => ("preferencias-guardadas.json".into(), json()),
        _ => return None,
    };
    Some((destino, texto?))
}

/// Grava se não houver nada no lugar.
fn por(base: &Path, rel: &str, texto: &str, r: &mut Restauro) -> Result<(), String> {
    let arquivo = base.join(rel);
    if !gravar::seguro(rel) {
        r.fora.push(Fora { arquivo: rel.into(), motivo: "Caminho inválido".into() });
    } else if arquivo.exists() {
        if fs::read(&arquivo).ok().as_deref() != Some(texto.as_bytes()) {
            r.fora.push(Fora { arquivo: rel.into(), motivo: "Já existe um diferente aqui; ficou o daqui".into() });
        }
    } else {
        gravar::trocar(&arquivo, texto.as_bytes())?;
        r.arquivos += 1;
    }
    Ok(())
}

pub fn restaurar(origem: &Path, base: &Path) -> Result<Restauro, String> {
    let indice = gravar::ler_indice(origem)?.ok_or("Essa pasta não tem uma exportação do IGNIS")?;
    let ler = |rel: &str| fs::read_to_string(origem.join(rel)).map_err(|e| format!("{rel}: {e}"));
    let mut r = Restauro::default();
    for rel in &indice {
        // Os cards são remontados juntos, depois, pela ordem do kanban.md.
        if rel == "kanban.md" || matches!(rel.split('/').collect::<Vec<_>>()[..], ["projetos", _, "cards", _]) {
            continue;
        }
        match volta(rel, &ler(rel)?) {
            Some((alvo, texto)) if alvo == "preferencias-guardadas.json" => r.preferencias = Some(texto),
            Some((alvo, texto)) => por(base, &alvo, &texto, &mut r)?,
            None => {}
        }
    }
    if !indice.contains("kanban.md") {
        return Ok(r);
    }
    // A ordem vem do kanban.md: `- "id" caminho`.
    let (mut lista, mut marcas) = (Vec::<Value>::new(), Vec::<Value>::new());
    for linha in ler("kanban.md")?.lines().filter(|l| l.starts_with("- ")) {
        let Some(caminho) = indice.iter().find(|rel| linha.ends_with(&format!(" {rel}"))) else { continue };
        let (card, marca) = cards::de_md(&ler(caminho)?, &base.display().to_string()).ok_or(format!("Não consegui ler o card {caminho}"))?;
        lista.push(Value::Object(card));
        marcas.extend(marca.map(Value::Object));
    }
    for (nome, cards) in [("kanban.json", lista), ("kanban-marcas.json", marcas)] {
        if cards.is_empty() {
            continue;
        }
        let mut o = Map::new();
        o.insert("cards".into(), Value::Array(cards));
        o.insert("version".into(), 1.into());
        let texto = serde_json::to_string_pretty(&Value::Object(o)).map_err(|e| e.to_string())? + "\n";
        por(base, nome, &texto, &mut r)?;
    }
    Ok(r)
}
