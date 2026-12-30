//! Um cartão do quadro como `.md` (cabeçalho com um valor JSON por linha, corpo = descrição) e a volta.

use serde_json::{Map, Value};

/// Nome no cabeçalho e nome no `kanban.json`, na ordem em que saem.
const CAMPOS: [(&str, &str); 8] = [
    ("id", "id"),
    ("titulo", "title"),
    ("projeto", "project"),
    ("coluna", "column"),
    ("tipo", "kind"),
    ("branch", "branch"),
    ("arquivado", "archived"),
    ("anexos", "anexos"),
];
const DAS_MARCAS: [&str; 2] = ["prioridade", "duvida"];
type Objeto = Map<String, Value>;
const DESCRICAO: &str = "description";
const PASTA_ANEXOS: &str = "anexos-kanban/";

/// O caminho da imagem a partir da pasta do IGNIS. O de fora dela não sai: tem o nome do usuário.
fn relativo(caminho: &str) -> Option<String> {
    let c = caminho.replace('\\', "/");
    let resto = &c[c.find(PASTA_ANEXOS)?..];
    (!resto.split('/').any(|p| p == "..")).then(|| resto.to_string())
}

pub fn para_md(card: &Map<String, Value>, marca: Option<&Map<String, Value>>) -> String {
    let mut card = card.clone();
    if let Some(Value::Array(a)) = card.get_mut("anexos") {
        *a = a.iter().filter_map(Value::as_str).filter_map(relativo).map(Value::String).collect();
    }
    let descricao = match card.remove(DESCRICAO) {
        Some(Value::String(s)) => s,
        _ => String::new(),
    };
    let mut marca = marca.cloned().unwrap_or_default();
    marca.remove("id");
    let mut topo = String::new();
    for (aqui, la) in CAMPOS {
        if let Some(v) = card.remove(la) {
            topo += &format!("{aqui}: {v}\n");
        }
    }
    for nome in DAS_MARCAS {
        if let Some(v) = marca.remove(nome) {
            topo += &format!("{nome}: {v}\n");
        }
    }
    // O que uma versão mais nova guardar passa intacto.
    for (chave, resto) in [("extra", card), ("marca", marca)] {
        if !resto.is_empty() {
            topo += &format!("{chave}: {}\n", Value::Object(resto));
        }
    }
    format!("---\n{topo}---\n\n{descricao}")
}

/// O cartão e a marca dele (se houver). `base` é a pasta do IGNIS que vai recebê-los.
pub fn de_md(texto: &str, base: &str) -> Option<(Objeto, Option<Objeto>)> {
    let (topo, descricao) = texto.strip_prefix("---\n")?.split_once("---\n\n")?;
    let (mut card, mut marca) = (Map::new(), Map::new());
    for linha in topo.lines() {
        let (chave, valor) = linha.split_once(": ")?;
        let valor: Value = serde_json::from_str(valor).ok()?;
        match (chave, valor) {
            ("extra", Value::Object(o)) => card.extend(o),
            ("marca", Value::Object(o)) => marca.extend(o),
            (c, v) if DAS_MARCAS.contains(&c) => {
                marca.insert(c.into(), v);
            }
            (c, v) => {
                let la = CAMPOS.iter().find(|(aqui, _)| *aqui == c)?.1;
                card.insert(la.into(), v);
            }
        }
    }
    if let Some(Value::Array(a)) = card.get_mut("anexos") {
        let base = base.trim_end_matches(['/', '\\']).replace('\\', "/");
        *a = a.iter().filter_map(Value::as_str).map(|r| Value::String(format!("{base}/{r}"))).collect();
    }
    card.insert(DESCRICAO.into(), Value::String(descricao.into()));
    if !marca.is_empty() {
        marca.insert("id".into(), card.get("id")?.clone());
    }
    Some((card, (!marca.is_empty()).then_some(marca)))
}
