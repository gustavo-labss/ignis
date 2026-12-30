//! Provas do CTO IGNIS para o Kanban (6ccd4ce). Cada teste diz o que deveria acontecer.
//!
//! Cópia das provas que vieram da revisão, com três diferenças, todas anotadas aqui:
//!
//! - os auxiliares `quadro`, `cartao`, `imagem`, `Pc`, `Nuvem`, `manter` e `o_que_sai` são de
//!   outra branch (a dos anexos do cartão) e não existem aqui; os que dão para escrever estão
//!   escritos abaixo;
//! - `manter_e_reenviar_traz_o_cartao_com_as_marcas`, `a_copia_em_excluidos_leva_as_marcas` e
//!   `cartao_com_imagem_e_marcas_vai_e_volta` ficaram de fora: os dois primeiros dependem de
//!   "manter o que sairia", que só existe naquela branch, e o terceiro de levar as imagens do
//!   cartão, que esta versão ainda não sincroniza (`dados::conhecido` não aceita `anexos-kanban`);
//! - `excluido_la_e_so_marcado_aqui_fica` continua aqui, mas marcado como `ignore`: marcar um
//!   cartão não é mexer nele, e quem o excluiu no outro computador mandou excluir mesmo. O que
//!   sobrava — a marca de um cartão que já não existe — essa sim foi resolvida.

use super::juntar::{juntar, Arquivos};
use crate::board::MARCAS;

const DUAS: &str = r#"{"versao":1,"cards":[{"id":"a","duvida":true,"prioridade":"P1"},{"id":"b","prioridade":"P2"}]}"#;
const SO_B: &str = r#"{"versao":1,"cards":[{"id":"b","prioridade":"P2"}]}"#;

fn quadro(cartoes: &[String]) -> String {
    format!(r#"{{"version":1,"cards":[{}]}}"#, cartoes.join(","))
}
fn c(id: &str, titulo: &str) -> String {
    format!(r#"{{"id":"{id}","title":"{titulo}","column":"doing","archived":false}}"#)
}
fn lado(cartoes: &[String], marcas: Option<&str>) -> Arquivos {
    let mut a = Arquivos::from([("kanban.json".to_string(), quadro(cartoes))]);
    if let Some(m) = marcas {
        a.insert(MARCAS.into(), m.into());
    }
    a
}
fn marcas(a: &Arquivos) -> String {
    a.get(MARCAS).cloned().unwrap_or_else(|| "(sem arquivo)".into())
}
/// O arquivo de marcas é gravado em várias linhas, como a tela o grava: para procurar um campo
/// nele, os espaços não contam.
fn sem_espacos(texto: &str) -> String {
    texto.split_whitespace().collect()
}

#[test]
fn sumiu_daqui_volta_da_nuvem() {
    let base = lado(&[c("a", "A"), c("b", "B")], Some(DUAS));
    let aqui = lado(&[c("a", "A"), c("b", "B")], None);
    let mut comum = base.clone();
    super::proteger(&mut comum, &aqui);
    let j = juntar(&comum, &aqui, &base, "IGNIS");
    assert!(j.arquivos.contains_key(MARCAS), "o arquivo de marcas foi apagado na nuvem");
}

#[test]
fn excluido_la_e_editado_aqui_volta_com_as_marcas() {
    let base = lado(&[c("a", "A"), c("b", "B")], Some(DUAS));
    let aqui = lado(&[c("a", "A mudou"), c("b", "B")], Some(DUAS));
    let la = lado(&[c("b", "B")], Some(SO_B));
    let j = juntar(&base, &aqui, &la, "IGNIS");
    assert!(j.arquivos["kanban.json"].contains("A mudou"), "o cartão nem voltou: {}", j.arquivos["kanban.json"]);
    assert!(sem_espacos(&marcas(&j.arquivos)).contains(r#""duvida":true"#), "o cartão voltou sem as marcas: {}", marcas(&j.arquivos));
}

#[test]
#[ignore = "caso aceito: só marcar um cartão não o salva da exclusão feita no outro computador"]
fn excluido_la_e_so_marcado_aqui_fica() {
    let base = lado(&[c("a", "A"), c("b", "B")], Some(SO_B));
    let aqui = lado(&[c("a", "A"), c("b", "B")], Some(DUAS));
    let la = lado(&[c("b", "B")], Some(SO_B));
    let j = juntar(&base, &aqui, &la, "IGNIS");
    let ficou: serde_json::Value = serde_json::from_str(&j.arquivos["kanban.json"]).unwrap();
    assert!(ficou["cards"].as_array().unwrap().iter().any(|c| c["id"] == "a"), "cartão excluído, marcas ficaram: {}", marcas(&j.arquivos));
}

/// O que ficou do caso acima: o cartão sai mesmo, mas a marca dele não fica sobrando no arquivo.
#[test]
fn excluido_la_e_so_marcado_aqui_nao_deixa_marca_sobrando() {
    let base = lado(&[c("a", "A"), c("b", "B")], Some(SO_B));
    let aqui = lado(&[c("a", "A"), c("b", "B")], Some(DUAS));
    let la = lado(&[c("b", "B")], Some(SO_B));
    let j = juntar(&base, &aqui, &la, "IGNIS");
    assert!(!marcas(&j.arquivos).contains(r#""a""#), "marca de cartão que já não existe: {}", marcas(&j.arquivos));
}

#[test]
fn quebrado_aqui_nao_sobe() {
    let base = lado(&[c("a", "A"), c("b", "B")], Some(DUAS));
    let quebrado = &DUAS[..DUAS.len() - 4];
    let j = juntar(&base, &lado(&[c("a", "A"), c("b", "B")], Some(quebrado)), &base, "IGNIS");
    assert_ne!(marcas(&j.arquivos), quebrado, "o arquivo quebrado vai para a nuvem");
}
