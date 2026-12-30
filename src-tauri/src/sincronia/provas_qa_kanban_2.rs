//! As três sequências que travaram o segundo teste do QA IGNIS (`qa-kanban-2.md`, "O que trava"):
//! uma pasta de verdade para cada computador e um mapa no lugar da nuvem. A regra é sempre a mesma:
//! o arquivo de marcas que não dá para ler não sobe, não apaga nada do outro computador e não some
//! daqui sem cópia. A cópia do dia não entra: aqui ela já existiria.
use super::juntar::{juntar, Arquivos};
use super::{dados, proteger};
use crate::board::MARCAS;
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};

const QUADRO: &str = r#"{"version":1,"cards":[{"id":"c1","title":"um","column":"doing","archived":false},{"id":"c2","title":"dois","column":"todo","archived":false},{"id":"c3","title":"três","column":"todo","archived":false}]}"#;
/// Começo de todas elas: c1 com dúvida e P1, c2 com P2.
const DUAS: &str = r#"{"versao":1,"cards":[{"id":"c1","duvida":true,"prioridade":"P1"},{"id":"c2","prioridade":"P2"}]}"#;
/// E o c3 marcado aqui, ainda sem sincronizar.
const TRES: &str = r#"{"versao":1,"cards":[{"id":"c1","duvida":true,"prioridade":"P1"},{"id":"c2","prioridade":"P2"},{"id":"c3","prioridade":"P3"}]}"#;

fn pasta(nome: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("ignis-qa2-{nome}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(&d).unwrap();
    d
}

/// Um computador com o quadro e as marcas no disco.
fn computador(nome: &str, marcas: &str) -> PathBuf {
    let d = pasta(nome);
    fs::write(d.join("kanban.json"), QUADRO).unwrap();
    fs::write(d.join(MARCAS), marcas).unwrap();
    d
}

/// Os mesmos passos de `sync_juntar` e `sync_enviar`, sem rede. Devolve os avisos que a tela mostra.
fn sincronizar(base: &Path, comum: &mut Arquivos, nuvem: &mut Arquivos) -> Vec<String> {
    let daqui = dados::retrato(base).unwrap().arquivos;
    proteger(comum, &daqui);
    let junto = juntar(comum, &daqui, nuvem, "IGNIS");
    let (_, avisos) = dados::aplicar(base, &daqui, &junto.arquivos).unwrap();
    *nuvem = junto.arquivos.clone();
    *comum = junto.arquivos;
    avisos
}

/// Os cartões marcados num texto do arquivo de marcas, na ordem em que estão.
fn ids(texto: Option<&String>) -> Vec<String> {
    let Some(v) = texto.and_then(|t| serde_json::from_str::<Value>(t).ok()) else { return vec![] };
    v["cards"].as_array().into_iter().flatten().filter_map(|c| c["id"].as_str().map(String::from)).collect()
}

fn no_disco(base: &Path) -> Vec<String> {
    ids(fs::read_to_string(base.join(MARCAS)).ok().as_ref())
}

/// Arquivos guardados em `excluidos` que têm este texto dentro.
fn guardados(base: &Path, texto: &str) -> Vec<PathBuf> {
    fs::read_dir(base.join("excluidos"))
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| fs::read(p).unwrap_or_default().windows(texto.len()).any(|j| j == texto.as_bytes()))
        .collect()
}

/// T1: JSON válido com outro formato não sobe para a nuvem nem apaga as marcas do outro computador.
#[test]
fn t1_json_com_outro_formato_nao_apaga_as_marcas_de_ninguem() {
    for (n, ruim) in ["null", "{}", "[]", r#"{"cards":5}"#, r#"{"versao":1,"cards":{"c1":{"duvida":true}}}"#].iter().enumerate() {
        let (a, b) = (computador(&format!("t1a{n}"), DUAS), computador(&format!("t1b{n}"), DUAS));
        let mut nuvem = dados::retrato(&a).unwrap().arquivos;
        let (mut comum_a, mut comum_b) = (nuvem.clone(), nuvem.clone());
        fs::write(a.join(MARCAS), ruim).unwrap();

        sincronizar(&a, &mut comum_a, &mut nuvem);
        sincronizar(&b, &mut comum_b, &mut nuvem);

        let (na_nuvem, em_a, em_b) = (ids(nuvem.get(MARCAS)), no_disco(&a), no_disco(&b));
        for d in [&a, &b] {
            let _ = fs::remove_dir_all(d);
        }
        assert_eq!(na_nuvem, ["c1", "c2"], "{ruim} subiu para a nuvem");
        assert_eq!(em_b, ["c1", "c2"], "{ruim} apagou as marcas do outro computador");
        assert_eq!(em_a, ["c1", "c2"], "a última versão boa não voltou para o disco");
    }
}

/// T2: sem marca nenhuma na nuvem, o arquivo quebrado fica onde está — e o aviso da tela com ele.
#[test]
fn t2_quebrado_sem_versao_boa_fica_onde_esta() {
    let a = computador("t2", DUAS);
    let mut comum = Arquivos::from([("kanban.json".to_string(), QUADRO.to_string())]);
    let mut nuvem = comum.clone();
    let cortado = &DUAS[..DUAS.len() - 3];
    fs::write(a.join(MARCAS), cortado).unwrap();

    sincronizar(&a, &mut comum, &mut nuvem);

    let ficou = fs::read_to_string(a.join(MARCAS)).unwrap_or_default();
    let excluidos = a.join("excluidos").exists();
    let subiu = nuvem.contains_key(MARCAS);
    let _ = fs::remove_dir_all(&a);
    assert_eq!(ficou, cortado, "o arquivo quebrado saiu do lugar");
    assert!(!excluidos, "o arquivo quebrado foi para excluidos sem ter versão boa no lugar");
    assert!(!subiu, "o arquivo quebrado subiu para a nuvem");
}

/// T3: com marcas na nuvem, a versão boa volta — e o que estava escrito aqui fica guardado, com aviso.
#[test]
fn t3_quebrado_com_versao_boa_vai_para_excluidos_com_aviso() {
    let a = computador("t3", DUAS);
    let mut comum = dados::retrato(&a).unwrap().arquivos;
    let mut nuvem = comum.clone();
    // O c3 foi marcado aqui e ainda não subiu; depois o arquivo quebrou.
    fs::write(a.join(MARCAS), &TRES[..TRES.len() - 3]).unwrap();

    let avisos = sincronizar(&a, &mut comum, &mut nuvem);

    let voltou = no_disco(&a);
    let guardado = guardados(&a, "P3");
    let _ = fs::remove_dir_all(&a);
    assert_eq!(voltou, ["c1", "c2"], "a versão boa não voltou para o disco");
    assert_eq!(guardado.len(), 1, "o que estava escrito não ficou guardado em excluidos");
    assert!(avisos.iter().any(|v| v.contains(MARCAS) && v.contains("excluidos")), "nada avisou onde ele ficou: {avisos:?}");
}

/// Fora de UTF-8 segue a mesma regra: o arquivo fica guardado e a marca posta no outro computador chega.
#[test]
fn fora_de_utf8_nao_apaga_a_marca_posta_no_outro_computador() {
    let a = computador("utf16", DUAS);
    let mut comum = dados::retrato(&a).unwrap().arquivos;
    let mut nuvem = comum.clone();
    let la = TRES.to_string();
    nuvem.insert(MARCAS.to_string(), la.clone());
    let bytes: Vec<u8> = DUAS.encode_utf16().flat_map(u16::to_le_bytes).collect();
    fs::write(a.join(MARCAS), &bytes).unwrap();

    let avisos = sincronizar(&a, &mut comum, &mut nuvem);

    let voltou = no_disco(&a);
    let guardado = guardados(&a, "\0");
    let _ = fs::remove_dir_all(&a);
    assert_eq!(voltou, ["c1", "c2", "c3"], "a marca posta no outro computador se perdeu");
    assert_eq!(guardado.len(), 1, "o arquivo que não era texto não ficou guardado em excluidos");
    assert_eq!(avisos.len(), 1, "{avisos:?}");
}
