//! Terceira revisão do CTO IGNIS para o Kanban (6b8b8dc). Cada teste diz o que deveria acontecer.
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
    let d = std::env::temp_dir().join(format!("ignis-cto3-{nome}-{}", std::process::id()));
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

/// Arquivo de marcas quebrado aqui, e a gravação da versão boa falha: uma pasta no lugar do `.tmp` faz
/// `trocar` parar como pararia com o disco cheio, depois de `guardar_quebrado`. Volta com o disco bom.
fn falhou_no_meio(nome: &str, kanban: &str, comum: &Arquivos, la: &Arquivos) -> PathBuf {
    let d = pasta(nome);
    fs::write(d.join("kanban.json"), kanban).unwrap();
    fs::write(d.join(MARCAS), QUEBRADO).unwrap();
    let tmp = d.join(format!("{MARCAS}.tmp"));
    fs::create_dir_all(&tmp).unwrap();
    let daqui = dados::retrato(&d).unwrap().arquivos;
    let mut c = comum.clone();
    proteger(&mut c, &daqui);
    let junto = juntar(&c, &daqui, la, "IGNIS");
    assert!(dados::aplicar(&d, &daqui, &junto.arquivos).is_err(), "a gravação devia falhar");
    fs::remove_dir(&tmp).unwrap();
    d
}
fn no_disco(d: &Path) -> String {
    fs::read_to_string(d.join(MARCAS)).unwrap_or_default()
}

#[test]
fn falha_no_meio_a_proxima_sincronizacao_nao_apaga_nada() {
    let b = lado(&quadro(&["a", "b"]), Some(DUAS));
    for (n, la) in [("igual", DUAS), ("mudou", SO_B)] {
        let la = lado(&quadro(&["a", "b"]), Some(la));
        let d = falhou_no_meio(n, &quadro(&["a", "b"]), &b, &la);
        let junto = passo(&d, &b, &la);
        let (disco, guardado) = (no_disco(&d), acha(&d, "\"P3"));
        let _ = fs::remove_dir_all(&d);
        assert_eq!((junto.get(MARCAS), Some(&disco)), (la.get(MARCAS), la.get(MARCAS)), "{n}");
        assert!(!guardado.is_empty(), "{n}: o quebrado sumiu");
    }
}
#[test]
fn falha_no_meio_nao_deixa_o_lugar_vazio() {
    let b = lado(&quadro(&["a", "b"]), Some(DUAS));
    let d = falhou_no_meio("vazio", &quadro(&["a", "b"]), &b, &b);
    let existe = d.join(MARCAS).exists();
    let _ = fs::remove_dir_all(&d);
    assert!(existe, "o arquivo de marcas não está mais no lugar");
}
/// O aplicativo reabre depois da falha. Sem o arquivo, a tela não avisa e grava; com o quebrado no lugar,
/// ela avisa e não grava (`podeGravarMarcas`).
#[test]
fn falha_no_meio_reabrir_e_marcar_outro_nao_apaga_as_marcas_da_nuvem() {
    let q = quadro(&["a", "b", "c"]);
    let b = lado(&q, Some(DUAS));
    let d = falhou_no_meio("marcou", &q, &b, &b);
    if !d.join(MARCAS).exists() {
        fs::write(d.join(MARCAS), r#"{"versao":1,"cards":[{"id":"c","prioridade":"P1"}]}"#).unwrap();
    }
    let junto = passo(&d, &b, &b);
    let _ = fs::remove_dir_all(&d);
    let ficou = ids(&junto);
    assert!(ficou.contains(&"a".to_string()) && ficou.contains(&"b".to_string()), "na nuvem ficou só {ficou:?}");
}
/// O da nuvem também está quebrado: a única versão boa é a comum.
#[test]
fn falha_no_meio_com_a_nuvem_tambem_quebrada_nao_perde_a_boa() {
    let b = lado(&quadro(&["a", "b"]), Some(DUAS));
    let la = lado(&quadro(&["a", "b"]), Some(QUEBRADO));
    let d = falhou_no_meio("nuvem", &quadro(&["a", "b"]), &b, &la);
    let junto = passo(&d, &b, &la);
    let _ = fs::remove_dir_all(&d);
    assert_eq!(ids(&junto), ["a", "b"]);
}
/// Quadro que não abre aqui e uma dúvida já respondida aqui: a resposta vale.
#[test]
fn quadro_quebrado_aqui_nao_devolve_a_duvida_respondida() {
    let bom = quadro(&["a", "b"]);
    let b = lado(&bom, Some(DUAS));
    let aqui = lado(&bom[..bom.len() - 4], Some(&DUAS.replace(r#""duvida":true,"#, "")));
    let junto = juntar(&b, &aqui, &b, "IGNIS").arquivos;
    assert!(!junto[MARCAS].contains("duvida"), "{}", junto[MARCAS]);
}
