//! Mesma conta, dois computadores: um ainda na 0.7.0 (Icarus) e outro já no IGNIS.
//!
//! A 0.7.0 aqui é SIMULADA. Não há binário da 0.7.0 rodando nem Firestore: o que ela teria
//! enviado está escrito à mão, no formato dela, e o que ela receberia é conferido por igualdade.
//! Isso basta porque o contrato da nuvem não mudou na troca de nome: `FORMATO` continua 1, os
//! nomes dos arquivos continuam sendo o caminho dentro da pasta de dados (`notas/<id>.md`,
//! `kanban.json`, `bots/<id>/bot.md`, `preferencias/<nome>.json`) e o conteúdo é o mesmo texto.
//! O que mudou foi só onde essa pasta fica no disco (`~/.config/minicode` → `~/.config/ignis`),
//! e disso cuida `crate::migracao`.
//!
//! O último teste é a versão anterior, a 0.11, na mesma conta: ela não conhece os pedaços das
//! imagens nem a pasta portátil dos anexos. Ela também é SIMULADA, do jeito que ela mexe na conta:
//! só enxerga os arquivos de `conhecido`, guarda o texto exatamente como recebeu e, ao enviar,
//! regrava apenas as chaves que conhece — é isso que `nuvem::enviar` faz com `de` e `para`.
//!
//! O que NÃO está provado aqui: que a 0.7.0 de verdade, instalada, lê o que o IGNIS enviou.
//! Isso só uma instalação lado a lado prova.

use super::dados::{aplicar, conhecido, retrato};
use super::ida_e_volta::{bytes_de_png, cartao, imagem, quadro, Nuvem, Pc, PNG};
use crate::board::MARCAS;
use super::juntar::{juntar, Arquivos, ARQUIVADAS};
use std::fs;
use std::path::{Path, PathBuf};

fn pasta(nome: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("ignis-versoes-{nome}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(&d).unwrap();
    d
}

fn poe(base: &Path, nome: &str, texto: &str) {
    let arquivo = base.join(nome);
    fs::create_dir_all(arquivo.parent().unwrap()).unwrap();
    fs::write(arquivo, texto).unwrap();
}

/// O que o computador na 0.7.0 subiu, exatamente como ela monta cada arquivo.
fn da_070() -> Arquivos {
    let mut a = Arquivos::new();
    a.insert("kanban.json".into(), r#"{"cards":[],"colunas":[{"id":"fazer","titulo":"A fazer","cartoes":[{"id":"c1","texto":"Trocar o nome","projeto":"/Users/g/projetos/app"}]}]}"#.into());
    a.insert("notas/2026-11-03-reuniao.md".into(), "# Reunião\n\n- combinamos o nome\n".into());
    a.insert("notas/antiga.md".into(), "já arquivada\n".into());
    a.insert(ARQUIVADAS.into(), "antiga\n".into());
    a.insert("daily/2026-12-20.md".into(), "fiz a migração\n".into());
    a.insert("skills/revisar PR.md".into(), "olhe o diff inteiro\n".into());
    // Na 0.7.0 o campo `pasta` já sai vazio e o projeto vai em `origem`.
    a.insert("bots/b1/bot.md".into(), "---\nnome: Revisor\npasta:\norigem: app\n---\n\nrevisa PR\n".into());
    a.insert("bots/b1/memoria.md".into(), "gosta de commits pequenos\n".into());
    a.insert("preferencias/preferencias.json".into(), r#"{"menu":"lado","editorFonte":16}"#.into());
    a.insert("preferencias/tema.json".into(), r#"{"active":"dracula","custom":[],"padrao":4}"#.into());
    a
}

#[test]
fn o_que_a_070_enviou_chega_inteiro_no_ignis() {
    let d = pasta("vinda");
    let la = da_070();

    // Computador novo no IGNIS: nada aqui ainda.
    let aqui = retrato(&d).unwrap().arquivos;
    let junto = juntar(&Arquivos::new(), &aqui, &la, "IGNIS");
    aplicar(&d, &aqui, &junto.arquivos).unwrap();

    assert_eq!(fs::read_to_string(d.join("notas/2026-11-03-reuniao.md")).unwrap(), "# Reunião\n\n- combinamos o nome\n");
    assert!(d.join("notas/arquivadas/antiga.md").is_file(), "a arquivada entra arquivada");
    assert_eq!(fs::read_to_string(d.join("daily/2026-12-20.md")).unwrap(), "fiz a migração\n");
    assert_eq!(fs::read_to_string(d.join("skills/revisar PR.md")).unwrap(), "olhe o diff inteiro\n");
    assert!(fs::read_to_string(d.join("kanban.json")).unwrap().contains("Trocar o nome"));
    assert!(fs::read_to_string(d.join("bots/b1/bot.md")).unwrap().contains("nome: Revisor"));

    // E o retrato daqui volta a ser o mesmo que a 0.7.0 tem: nada a reenviar à toa.
    // As preferências não são arquivo da pasta; elas ficam no navegador do app.
    let mut volta = retrato(&d).unwrap().arquivos;
    volta.extend(la.iter().filter(|(k, _)| k.starts_with("preferencias/")).map(|(k, v)| (k.clone(), v.clone())));
    assert_eq!(volta, la);
    let _ = fs::remove_dir_all(&d);
}

#[test]
fn o_que_o_ignis_mudou_chega_inteiro_na_070() {
    let d = pasta("ida");
    let base = da_070();

    // O computador do IGNIS já estava em dia com a 0.7.0.
    let aqui_antes = {
        for (nome, texto) in &base {
            if nome == ARQUIVADAS || nome.starts_with("preferencias/") {
                continue;
            }
            let caminho = if nome == "notas/antiga.md" { "notas/arquivadas/antiga.md" } else { nome };
            poe(&d, caminho, texto);
        }
        retrato(&d).unwrap().arquivos
    };
    assert_eq!(aqui_antes.get("notas/antiga.md"), base.get("notas/antiga.md"));

    // Agora o usuário mexe no IGNIS.
    poe(&d, "notas/2026-11-03-reuniao.md", "# Reunião\n\n- combinamos o nome\n- IGNIS\n");
    poe(&d, "kanban.json", r#"{"cards":[],"colunas":[{"id":"fazer","titulo":"A fazer","cartoes":[{"id":"c1","texto":"Trocar o nome","projeto":"/Users/g/projetos/app"},{"id":"c2","texto":"Avisar o time","projeto":"/Users/g/projetos/app"}]}]}"#);
    poe(&d, "bots/b1/bot.md", "---\nnome: Revisor\npasta: /Users/g/projetos/app\norigem: app\n---\n\nrevisa PR com calma\n");
    poe(&d, "daily/2026-12-28.md", "terminei a etapa 1\n");

    let aqui = retrato(&d).unwrap().arquivos;
    let mut prefs_daqui = Arquivos::new();
    prefs_daqui.insert("preferencias/preferencias.json".into(), r#"{"menu":"cima","editorFonte":16}"#.into());
    prefs_daqui.insert("preferencias/tema.json".into(), base["preferencias/tema.json"].clone());

    // O que sobe para a nuvem, do jeito que a 0.7.0 vai ler.
    let mut sobe = aqui.clone();
    sobe.extend(prefs_daqui);

    assert_eq!(sobe["notas/2026-11-03-reuniao.md"], "# Reunião\n\n- combinamos o nome\n- IGNIS\n");
    assert!(sobe["kanban.json"].contains("Avisar o time"));
    assert_eq!(sobe["daily/2026-12-28.md"], "terminei a etapa 1\n");
    assert_eq!(sobe[ARQUIVADAS], "antiga\n", "a lista de arquivadas continua com o mesmo nome e formato");
    // A pasta deste computador não vai junto: a 0.7.0 do outro Mac tem a dela.
    assert_eq!(sobe["bots/b1/bot.md"], "---\nnome: Revisor\npasta:\norigem: app\n---\n\nrevisa PR com calma\n");
    assert_eq!(sobe["preferencias/tema.json"], base["preferencias/tema.json"], "o `padrao` do tema não muda");

    // Nenhum nome novo e nenhum nome perdido: a 0.7.0 reconhece tudo o que chegou.
    let novos: Vec<&String> = sobe.keys().filter(|k| !base.contains_key(*k)).collect();
    assert_eq!(novos, ["daily/2026-12-28.md"]);
    assert!(base.keys().all(|k| sobe.contains_key(k)));
    let _ = fs::remove_dir_all(&d);
}

#[test]
fn os_dois_mexeram_na_mesma_coisa_e_nada_se_perde() {
    let d = pasta("conflito");
    let base = da_070();
    for (nome, texto) in &base {
        if nome == ARQUIVADAS || nome.starts_with("preferencias/") {
            continue;
        }
        let caminho = if nome == "notas/antiga.md" { "notas/arquivadas/antiga.md" } else { nome };
        poe(&d, caminho, texto);
    }

    // Aqui, no IGNIS.
    poe(&d, "notas/2026-11-03-reuniao.md", "# Reunião\n\n- combinamos o nome\n- no IGNIS\n");
    let aqui = retrato(&d).unwrap().arquivos;

    // Lá, na 0.7.0.
    let mut la = base.clone();
    la.insert("notas/2026-11-03-reuniao.md".into(), "# Reunião\n\n- combinamos o nome\n- no Icarus\n".into());

    let junto = juntar(&base, &aqui, &la, "Mac do Gustavo");
    // A anotação mudou na mesma linha dos dois lados: fica a que veio, e a daqui vira outra anotação.
    assert_eq!(junto.arquivos["notas/2026-11-03-reuniao.md"], la["notas/2026-11-03-reuniao.md"]);
    let copia = junto.arquivos.iter().find(|(k, _)| k.starts_with("notas/2026-11-03-reuniao-")).expect("cópia da versão daqui");
    assert!(copia.1.contains("no IGNIS") && copia.1.contains("(versão de Mac do Gustavo)"), "{}", copia.1);
    assert!(junto.avisos.iter().any(|a| a.contains("Ficaram as duas versões")), "{:?}", junto.avisos);
    let _ = fs::remove_dir_all(&d);
}

// ---------- A coluna Dúvidas do Kanban ----------
//
// Mesma conta, um computador ainda na 0.12.0, que não conhece a coluna Dúvidas. A 0.12.0 aqui é
// SIMULADA pelo que ela sabia fazer: o `conhecido()` dela não aceitava `kanban-marcas.json`, então
// esse nome nunca entrava no retrato dela, nunca era baixado e nunca era enviado. Nada da 0.12.0
// roda; o que ela mandaria está escrito à mão, no formato dela.

/// O quadro como a 0.12.0 o grava: só os campos que ela conhece, numa coluna que ela conhece.
fn quadro_na_coluna(coluna: &str) -> String {
    format!(
        r#"{{"version":1,"cards":[{{"id":"c1","title":"Qual provedor usar?","description":"","kind":"feature","branch":"","column":"{coluna}","archived":false,"project":"app"}}]}}"#
    )
}

/// O arquivo de marcas, com um campo que nem esta versão conhece (viria de uma mais nova).
const MARCAS_DE_C1: &str = r#"{"versao":1,"cards":[{"id":"c1","duvida":true,"prioridade":"P1"}]}"#;

#[test]
fn a_012_mexe_no_quadro_e_a_coluna_duvidas_continua_inteira() {
    let mut nuvem = Arquivos::new();
    nuvem.insert("kanban.json".into(), quadro_na_coluna("doing"));
    nuvem.insert(MARCAS.into(), MARCAS_DE_C1.into());

    // A 0.12.0 só vê o que o `conhecido()` dela aceitava.
    let dela_antes: Arquivos = nuvem.iter().filter(|(n, _)| *n != MARCAS).map(|(n, t)| (n.clone(), t.clone())).collect();
    assert!(!dela_antes.contains_key(MARCAS), "o arquivo de marcas nem é baixado pela 0.12.0");

    // Ela move o cartão para "Concluído" e envia. `enviar` só mexe nos nomes em que os dois lados
    // diferem, e o de marcas não está em nenhum deles: ele fica na nuvem, intacto.
    let mut dela_depois = dela_antes.clone();
    dela_depois.insert("kanban.json".into(), quadro_na_coluna("done"));
    for (nome, texto) in &dela_depois {
        if dela_antes.get(nome) != Some(texto) {
            nuvem.insert(nome.clone(), texto.clone());
        }
    }
    assert_eq!(nuvem[MARCAS], MARCAS_DE_C1, "a 0.12.0 não apaga o que não conhece");

    // O computador no IGNIS novo junta o que veio: ele não tinha mexido em nada desde a base.
    let base: Arquivos = [("kanban.json".to_string(), quadro_na_coluna("doing")), (MARCAS.to_string(), MARCAS_DE_C1.to_string())].into();
    let junto = juntar(&base, &base, &nuvem, "IGNIS");
    assert_eq!(junto.arquivos["kanban.json"], quadro_na_coluna("done"), "a coluna escolhida lá vale aqui");
    assert_eq!(junto.arquivos[MARCAS], MARCAS_DE_C1, "o cartão continua esperando resposta, com a prioridade");
}

#[test]
fn os_dois_computadores_mexem_nas_marcas_e_nada_se_perde() {
    let base: Arquivos = [(MARCAS.to_string(), MARCAS_DE_C1.to_string())].into();
    // Aqui o usuário respondeu a dúvida do c1; lá ele pôs o c2 em Dúvidas.
    let aqui: Arquivos = [(MARCAS.to_string(), r#"{"versao":1,"cards":[{"id":"c1","prioridade":"P1"}]}"#.to_string())].into();
    let la: Arquivos = [(MARCAS.to_string(), r#"{"versao":1,"cards":[{"id":"c1","duvida":true,"prioridade":"P1"},{"id":"c2","duvida":true}]}"#.to_string())].into();

    let junto = juntar(&base, &aqui, &la, "IGNIS");
    let v: serde_json::Value = serde_json::from_str(&junto.arquivos[MARCAS]).unwrap();
    let cards = v["cards"].as_array().unwrap();
    assert_eq!(cards.len(), 2);
    assert_eq!(cards[0]["id"], "c1");
    assert!(cards[0].get("duvida").is_none(), "a resposta dada aqui vale: {}", cards[0]);
    assert_eq!(cards[0]["prioridade"], "P1", "o campo que não mudou continua");
    assert_eq!(cards[1]["id"], "c2");
    assert_eq!(cards[1]["duvida"], true, "a dúvida aberta no outro computador chega");
}

/// Um cartão do jeito que o quadro grava, com o título que se quiser.
fn cartao_com_titulo(id: &str, titulo: &str) -> String {
    format!(r#"{{"id":"{id}","title":"{titulo}","description":"","kind":"feature","branch":"","column":"doing","archived":false,"project":"app"}}"#)
}

fn quadro_com(cards: &[String]) -> String {
    format!(r#"{{"version":1,"cards":[{}]}}"#, cards.join(","))
}

fn marcas_com(cards: &[&str]) -> String {
    format!(r#"{{"versao":1,"cards":[{}]}}"#, cards.join(","))
}

#[test]
fn a_duvida_respondida_aqui_nao_volta_quando_la_mexe_na_prioridade() {
    // Aqui a dúvida do c1 foi respondida: sem marca nenhuma, o cartão sai da lista de marcas.
    let base: Arquivos = [(MARCAS.to_string(), marcas_com(&[r#"{"id":"c1","duvida":true}"#]))].into();
    let aqui: Arquivos = [(MARCAS.to_string(), marcas_com(&[]))].into();
    let la: Arquivos = [(MARCAS.to_string(), marcas_com(&[r#"{"id":"c1","duvida":true,"prioridade":"P2"}"#]))].into();

    let junto = juntar(&base, &aqui, &la, "IGNIS");
    let v: serde_json::Value = serde_json::from_str(&junto.arquivos[MARCAS]).unwrap();
    let cards = v["cards"].as_array().unwrap();
    assert_eq!(cards.len(), 1);
    assert_eq!(cards[0]["id"], "c1");
    assert!(cards[0].get("duvida").is_none(), "a dúvida respondida aqui não volta: {}", cards[0]);
    assert_eq!(cards[0]["prioridade"], "P2", "a prioridade escolhida lá chega");
}

#[test]
fn cartao_que_ficou_no_quadro_recupera_as_marcas_de_quem_o_manteve() {
    let base: Arquivos = [
        ("kanban.json".to_string(), quadro_com(&[cartao_com_titulo("c1", "Qual provedor usar?"), cartao_com_titulo("c2", "Outro")])),
        (MARCAS.to_string(), marcas_com(&[r#"{"id":"c1","duvida":true,"prioridade":"P1"}"#, r#"{"id":"c2","prioridade":"P3"}"#])),
    ]
    .into();
    // Aqui o cartão c1 foi editado; lá ele foi excluído, e com ele as marcas dele.
    let mut aqui = base.clone();
    aqui.insert("kanban.json".to_string(), quadro_com(&[cartao_com_titulo("c1", "Qual provedor usar mesmo?"), cartao_com_titulo("c2", "Outro")]));
    let la: Arquivos = [
        ("kanban.json".to_string(), quadro_com(&[cartao_com_titulo("c2", "Outro")])),
        (MARCAS.to_string(), marcas_com(&[r#"{"id":"c2","prioridade":"P3"}"#])),
    ]
    .into();

    let junto = juntar(&base, &aqui, &la, "IGNIS");
    assert!(junto.arquivos["kanban.json"].contains("Qual provedor usar mesmo?"), "o cartão editado aqui fica");
    let v: serde_json::Value = serde_json::from_str(&junto.arquivos[MARCAS]).unwrap();
    let cards = v["cards"].as_array().unwrap();
    let c1 = cards.iter().find(|c| c["id"] == "c1").expect("as marcas do cartão que ficou");
    assert_eq!(c1["duvida"], true, "o cartão continua esperando resposta");
    assert_eq!(c1["prioridade"], "P1");
    assert_eq!(cards.len(), 2, "e nada mais entra na lista: {}", v["cards"]);
}

#[test]
fn marca_de_cartao_excluido_nos_dois_sai_do_arquivo() {
    let base: Arquivos = [
        ("kanban.json".to_string(), quadro_com(&[cartao_com_titulo("c1", "Qual provedor usar?"), cartao_com_titulo("c2", "Outro")])),
        (MARCAS.to_string(), marcas_com(&[r#"{"id":"c1","duvida":true}"#, r#"{"id":"c2","prioridade":"P3"}"#])),
    ]
    .into();
    // Lá o c1 foi excluído e aqui ninguém mexeu nele: ele sai, e a marca dele não fica sobrando.
    let la: Arquivos = [
        ("kanban.json".to_string(), quadro_com(&[cartao_com_titulo("c2", "Outro")])),
        (MARCAS.to_string(), marcas_com(&[r#"{"id":"c2","prioridade":"P3"}"#])),
    ]
    .into();

    let junto = juntar(&base, &base, &la, "IGNIS");
    let v: serde_json::Value = serde_json::from_str(&junto.arquivos[MARCAS]).unwrap();
    let cards = v["cards"].as_array().unwrap();
    assert_eq!(cards.len(), 1);
    assert_eq!(cards[0]["id"], "c2");
}

/// Um cartão guardado por uma versão antiga: o caminho completo do Mac dela, que não existe aqui.
const CARTAO_ANTIGO: &str = r#"{"id":"velho","title":"De antes","column":"todo","archived":false,"anexos":["/Users/pessoa/.config/ignis/anexos-kanban/9-0-antiga.png"]}"#;

/// O cartão com imagem depois do título que a 0.11 trocou.
fn revisado(base: &Path) -> String {
    cartao(base, "a", true).replace("Tarefa a", "Tarefa a, revisada")
}

#[test]
fn a_011_mexe_no_cartao_com_imagem_e_a_imagem_volta_inteira() {
    let (mut mac, mut win, mut nuvem) = (Pc::novo("mac-011"), Pc::novo("win-011"), Nuvem::default());
    // Grande o bastante para ir em mais de um pedaço.
    let png = bytes_de_png(1_500_000);
    imagem(&mac.base, PNG, &png);
    mac.poe("kanban.json", &quadro(&[cartao(&mac.base, "a", true)]));
    assert_eq!(mac.sincronizar(&mut nuvem, None), None);
    let pedacos: Vec<String> = nuvem.0.keys().filter(|k| k.starts_with(PNG)).cloned().collect();
    assert_eq!(pedacos.len(), 3, "{:?}", nuvem.0.keys());

    // O computador na 0.11 abre a conta. Dos pedaços da imagem ele nem fica sabendo.
    let velha: Arquivos = nuvem.0.iter().filter(|(k, _)| conhecido(k)).map(|(k, v)| (k.clone(), v.clone())).collect();
    assert_eq!(velha.keys().collect::<Vec<_>>(), ["kanban.json"]);
    assert!(velha["kanban.json"].contains(&format!(r#""anexos":["{PNG}"]"#)), "{}", velha["kanban.json"]);

    // Ela mexe no cartão, acrescenta um cartão dela e regrava o arquivo inteiro. O caminho da imagem
    // ela não entende, então copia o texto como recebeu.
    let mexido = format!("{},{CARTAO_ANTIGO}]}}", velha["kanban.json"].replace("Tarefa a", "Tarefa a, revisada").strip_suffix("]}").unwrap());
    nuvem.0.insert("kanban.json".into(), mexido);
    assert!(pedacos.iter().all(|p| nuvem.0.contains_key(p)), "a 0.11 só regrava o que conhece: os pedaços ficam");

    // O outro computador, no IGNIS: a imagem chega inteira e o caminho é o da pasta daqui.
    assert_eq!(win.sincronizar(&mut nuvem, None), None);
    assert_eq!(fs::read(win.base.join(PNG)).unwrap(), png);
    let aqui = win.le("kanban.json");
    assert_eq!(aqui, quadro(&[revisado(&win.base), CARTAO_ANTIGO.to_string()]));
    // Repare no cartão da versão antiga: ele continua apontando para o Mac dela, letra por letra.

    // De volta ao primeiro computador: a mudança da 0.11 chega e a imagem continua a mesma.
    assert_eq!(mac.sincronizar(&mut nuvem, None), None);
    assert_eq!(mac.le("kanban.json"), quadro(&[revisado(&mac.base), CARTAO_ANTIGO.to_string()]));
    assert_eq!(fs::read(mac.base.join(PNG)).unwrap(), png);

    // E nada fica subindo e descendo à toa por causa do caminho de lá.
    let antes = nuvem.0.clone();
    assert_eq!(mac.sincronizar(&mut nuvem, None), None);
    assert_eq!(win.sincronizar(&mut nuvem, None), None);
    assert_eq!(nuvem.0, antes);
    assert_eq!(win.le("kanban.json"), aqui);
}
