//! Segunda revisão do CTO IGNIS para o Kanban (a3e242c). Cada teste diz o que deveria acontecer.
use super::juntar::{juntar, Arquivos};
use super::{copias, dados, proteger};
use crate::board::MARCAS;
use std::fs;
use std::path::{Path, PathBuf};

const DUAS: &str = r#"{"versao":1,"cards":[{"id":"a","duvida":true,"prioridade":"P1"},{"id":"b","prioridade":"P2"}]}"#;
const SO_B: &str = r#"{"versao":1,"cards":[{"id":"b","prioridade":"P2"}]}"#;
const QUEBRADO: &str = r#"{"versao":1,"cards":[{"id":"a","duvida":true,"prioridade":"P1"},{"id":"b","prioridade":"P3"#;

fn quadro(ids: &[&str]) -> String {
    let c: Vec<String> = ids.iter().map(|i| format!(r#"{{"id":"{i}","title":"T {i}","column":"doing","archived":false}}"#)).collect();
    format!(r#"{{"version":1,"cards":[{}]}}"#, c.join(","))
}
fn lado(kanban: &str, marcas: Option<&str>) -> Arquivos {
    let mut a = Arquivos::from([("kanban.json".to_string(), kanban.to_string())]);
    if let Some(m) = marcas {
        a.insert(MARCAS.into(), m.into());
    }
    a
}
fn ids(a: &Arquivos) -> Vec<String> {
    let Some(v) = a.get(MARCAS).and_then(|t| serde_json::from_str::<serde_json::Value>(t).ok()) else { return vec![] };
    v["cards"].as_array().into_iter().flatten().filter_map(|c| c["id"].as_str().map(String::from)).collect()
}
fn pasta(nome: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("ignis-cto2-{nome}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(&d).unwrap();
    d
}
fn acha(dir: &Path, texto: &str) -> Vec<PathBuf> {
    let mut out = vec![];
    for e in fs::read_dir(dir).unwrap().flatten() {
        let p = e.path();
        if p.is_dir() { out.extend(acha(&p, texto)) } else if fs::read_to_string(&p).unwrap_or_default().contains(texto) { out.push(p) }
    }
    out
}
/// Os mesmos passos de `sync_juntar`, na mesma ordem, numa pasta de teste.
fn passo(base: &Path, comum: &Arquivos, la: &Arquivos) -> Arquivos {
    let daqui = dados::retrato(base).unwrap().arquivos;
    let mut comum = comum.clone();
    proteger(&mut comum, &daqui);
    let junto = juntar(&comum, &daqui, la, "IGNIS");
    if junto.arquivos != daqui {
        copias::do_dia(base, "teste", &daqui).unwrap();
    }
    dados::aplicar(base, &daqui, &junto.arquivos).unwrap();
    junto.arquivos
}

// ---------- Ponto 2 ----------

fn quebrado_com_copia_de_hoje(nome: &str, comum: &Arquivos, la: &Arquivos) {
    let d = pasta(nome);
    copias::do_dia(&d, "teste", &lado(&quadro(&["a", "b"]), Some(DUAS))).unwrap();
    fs::write(d.join("kanban.json"), quadro(&["a", "b"])).unwrap();
    fs::write(d.join(MARCAS), QUEBRADO).unwrap();
    passo(&d, comum, la);
    let ficou = acha(&d, "\"P3");
    let _ = fs::remove_dir_all(&d);
    assert!(!ficou.is_empty(), "o texto quebrado não existe mais em lugar nenhum");
}
#[test]
fn p2_quebrado_aqui_fica_guardado() {
    let b = lado(&quadro(&["a", "b"]), Some(DUAS));
    quebrado_com_copia_de_hoje("p2a", &b, &b);
}
#[test]
fn p2_quebrado_aqui_sem_versao_comum_fica_guardado() {
    quebrado_com_copia_de_hoje("p2b", &Arquivos::new(), &lado(&quadro(&["a", "b"]), Some(DUAS)));
}
#[test]
fn p2_quebrado_aqui_sem_nada_na_nuvem_fica_guardado() {
    quebrado_com_copia_de_hoje("p2c", &lado(&quadro(&["a", "b"]), None), &lado(&quadro(&["a", "b"]), None));
}
/// O outro computador quebrou: a nuvem e este aqui não podem receber o quebrado.
#[test]
fn p2_quebrado_la_nao_chega_aqui() {
    let b = lado(&quadro(&["a", "b"]), Some(DUAS));
    let la = lado(&quadro(&["a", "b"]), Some(QUEBRADO));
    assert_eq!(juntar(&b, &b, &la, "IGNIS").arquivos[MARCAS], DUAS);
    assert_eq!(juntar(&Arquivos::new(), &b, &la, "IGNIS").arquivos[MARCAS], DUAS);
}

// ---------- Ponto 3 ----------

#[test]
fn p3_sumiu_daqui_e_volta_ao_disco() {
    let d = pasta("p3");
    fs::write(d.join("kanban.json"), quadro(&["a", "b"])).unwrap();
    let b = lado(&quadro(&["a", "b"]), Some(DUAS));
    passo(&d, &b, &b);
    let voltou = fs::read_to_string(d.join(MARCAS)).unwrap_or_default();
    let _ = fs::remove_dir_all(&d);
    assert_eq!(voltou, DUAS);
}
#[test]
fn p3_sumiu_daqui_e_la_mudou() {
    let b = lado(&quadro(&["a", "b"]), Some(DUAS));
    let (aqui, la) = (lado(&quadro(&["a", "b"]), None), lado(&quadro(&["a", "b"]), Some(SO_B)));
    let mut comum = b.clone();
    proteger(&mut comum, &aqui);
    assert_eq!(juntar(&comum, &aqui, &la, "IGNIS").arquivos[MARCAS], SO_B);
}
/// Caso aceito pelo próprio CTO (parecer, "proteger()"): o arquivo some daqui e a pessoa marca
/// outro cartão antes de sincronizar. A nuvem fica só com a marca nova. É raro, a cópia do dia
/// ajuda, e consertar isto é um card à parte.
#[test]
#[ignore = "caso aceito: o arquivo sumiu e uma marca nova foi feita antes de sincronizar"]
fn p3_sumiu_daqui_e_marcou_outro_antes_de_sincronizar() {
    let b = lado(&quadro(&["a", "b", "c"]), Some(DUAS));
    let aqui = lado(&quadro(&["a", "b", "c"]), Some(r#"{"versao":1,"cards":[{"id":"c","prioridade":"P1"}]}"#));
    let mut comum = b.clone();
    proteger(&mut comum, &aqui);
    assert_eq!(ids(&juntar(&comum, &aqui, &b, "IGNIS").arquivos).len(), 3, "as marcas antigas saíram da nuvem");
}

// ---------- Achados novos ----------

#[test]
fn quadro_quebrado_nao_apaga_as_marcas() {
    let bom = quadro(&["a", "b"]);
    let b = lado(&bom, Some(DUAS));
    let aqui = lado(&bom[..bom.len() - 4], Some(DUAS));
    assert_eq!(ids(&juntar(&b, &aqui, &b, "IGNIS").arquivos), ["a", "b"], "quadro quebrado aqui apagou as marcas");
    assert_eq!(ids(&juntar(&b, &b, &aqui, "IGNIS").arquivos), ["a", "b"], "quadro quebrado lá apagou as marcas");
}
#[test]
fn campo_novo_do_topo_vindo_de_la_fica() {
    let b = lado(&quadro(&["a", "b"]), Some(DUAS));
    let aqui = lado(&quadro(&["a", "b"]), Some(&DUAS.replace("P2", "P3")));
    let la = lado(&quadro(&["a", "b"]), Some(&DUAS.replace(r#""versao":1"#, r#""versao":2,"ordem":["x"]"#).replace("P1", "P2")));
    let v: serde_json::Value = serde_json::from_str(&juntar(&b, &aqui, &la, "IGNIS").arquivos[MARCAS]).unwrap();
    assert_eq!((v["versao"].as_i64(), v["ordem"][0].as_str()), (Some(2), Some("x")), "{v}");
}
/// JSON que abre mas não é o arquivo de marcas: a tela avisa e não regrava; a sincronização devia tratar igual.
#[test]
fn json_valido_com_outro_formato_nao_sobe() {
    let b = lado(&quadro(&["a", "b"]), Some(DUAS));
    for ruim in ["null", "[]", "{}", r#"{"versao":1,"cards":{}}"#] {
        let j = juntar(&b, &lado(&quadro(&["a", "b"]), Some(ruim)), &b, "IGNIS");
        assert_eq!(ids(&j.arquivos), ["a", "b"], "{ruim} foi para a nuvem");
    }
}
