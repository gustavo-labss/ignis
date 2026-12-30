//! Dois computadores quando um arquivo não dá para ler ou está fora de formato.
//!
//! A regra: o que este computador não consegue ler não vale como versão dele, nunca sobe por cima do bom e
//! nunca apaga o que o outro computador escreveu. A nuvem aqui é a mesma simulação de `ida_e_volta`.

use super::ida_e_volta::{bytes_de_png, cartao, imagem, quadro, Nuvem, Pc, PNG};
use super::imagens;
use std::fs;
use std::path::Path;

const H: &str = "bots/b1/historico.json";

fn c(id: &str) -> String {
    cartao(Path::new(""), id, false)
}

/// Um quadro, uma anotação e um bot iguais nos dois computadores e na conta.
fn dois(nome: &str) -> (Pc, Pc, Nuvem) {
    let (mut mac, mut win, mut nuvem) = (Pc::novo(&format!("estragado-m-{nome}")), Pc::novo(&format!("estragado-w-{nome}")), Nuvem::default());
    mac.poe("kanban.json", &quadro(&[c("a")]));
    mac.poe("notas/n.md", "# N\n");
    mac.poe("bots/b1/bot.md", "---\nnome: B\ngatilho: manual\n---\n\nx\n");
    mac.poe("bots/b1/memoria.md", "lembra\n");
    mac.poe(H, &conversas(&[1], 1));
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    (mac, win, nuvem)
}

/// Um histórico com estas mensagens; `peso` engorda cada uma para passar do limite de leitura.
fn conversas(ems: &[u64], peso: usize) -> String {
    let v: Vec<String> = ems.iter().map(|e| format!(r#"{{"em":{e},"ok":true,"texto":"conversa-{e} {}"}}"#, "x".repeat(peso))).collect();
    format!("[{}]", v.join(","))
}

fn guardados(pc: &Pc) -> usize {
    fs::read_dir(pc.base.join("excluidos")).map_or(0, |d| d.count())
}

/// Bytes que não são texto no quadro deste computador, o outro mexe no quadro, e aqui a pessoa conserta:
/// o cartão do outro não pode sumir. A versão comum não pode virar uma que este computador nunca teve.
fn conserto_nao_apaga_o_do_outro(nome: &str, bytes: &[u8]) {
    let (mut mac, mut win, mut nuvem) = dois(nome);
    let antes = mac.le("kanban.json");
    fs::write(mac.base.join("kanban.json"), bytes).unwrap();
    mac.sincronizar(&mut nuvem, None);
    win.poe("kanban.json", &quadro(&[c("a"), c("do-win")]));
    win.sincronizar(&mut nuvem, None);
    mac.sincronizar(&mut nuvem, None);
    // A versão boa da conta volta sozinha; se não voltou, a pessoa conserta o arquivo à mão.
    if !mac.le("kanban.json").contains("do-win") {
        mac.poe("kanban.json", &antes);
    }
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    assert!(win.le("kanban.json").contains("do-win"), "consertar aqui apagou o cartão do outro computador");
}

#[test]
fn quadro_com_bytes_nulos_e_o_conserto_nao_apagam_o_cartao_do_outro() {
    conserto_nao_apaga_o_do_outro("nulos", &[0u8; 400]);
}

#[test]
fn quadro_em_utf16_partido_e_o_conserto_nao_apagam_o_cartao_do_outro() {
    conserto_nao_apaga_o_do_outro("utf16", &[0xff, 0xfe, 0x00]);
}

#[test]
fn quadro_cortado_e_o_conserto_nao_apagam_o_cartao_do_outro() {
    conserto_nao_apaga_o_do_outro("cortado", br#"{"version":1,"cards":[{"id":"a""#);
}

#[test]
fn quadro_vazio_e_o_conserto_nao_apagam_o_cartao_do_outro() {
    conserto_nao_apaga_o_do_outro("vazio", b"");
}

/// Sem nada estragado: o histórico passa do limite de leitura, o outro conversa, e aqui ele volta a caber.
#[test]
fn historico_grande_que_volta_a_caber_nao_apaga_a_conversa_do_outro() {
    let (mut mac, mut win, mut nuvem) = dois("grande");
    mac.poe(H, &conversas(&[2, 1], 460_000));
    mac.sincronizar(&mut nuvem, None);
    win.poe(H, &conversas(&[3, 1], 1));
    win.sincronizar(&mut nuvem, None);
    mac.sincronizar(&mut nuvem, None);
    mac.poe(H, &conversas(&[4, 2], 1));
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    assert!(win.le(H).contains("conversa-3"), "a conversa feita no outro computador sumiu dele mesmo");
}

/// O mesmo com uma anotação grande demais para ler, que depois encurta.
#[test]
fn nota_grande_que_volta_a_caber_nao_apaga_o_texto_do_outro() {
    let (mut mac, mut win, mut nuvem) = dois("nota");
    mac.poe("notas/n.md", &format!("# N\n{}", "x".repeat(900_001)));
    mac.sincronizar(&mut nuvem, None);
    win.poe("notas/n.md", "# N\n\ndo win\n");
    win.sincronizar(&mut nuvem, None);
    mac.sincronizar(&mut nuvem, None);
    mac.poe("notas/n.md", "# N\n\ndo mac\n");
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    assert!(win.le("notas/n.md").contains("do win"), "o que o outro computador escreveu sumiu: {}", win.le("notas/n.md"));
}

/// Quebrado aqui e na conta: vale a última versão boa que este computador tinha.
#[test]
fn quebrado_dos_dois_lados_traz_de_volta_a_ultima_versao_boa() {
    let (mut mac, mut win, mut nuvem) = dois("doisq");
    nuvem.0.insert("kanban.json".into(), "{\"cards\":[".into());
    mac.poe("kanban.json", "{\"car");
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    mac.sincronizar(&mut nuvem, None);
    assert!(mac.le("kanban.json").contains(r#""id":"a""#), "a versão boa não voltou: {}", mac.le("kanban.json"));
}

/// Quebrado só na conta: o que o outro computador mandou antes continua valendo e volta inteiro.
#[test]
fn quebrado_so_na_conta_nao_passa_por_cima_do_bom() {
    let (mut mac, mut win, mut nuvem) = dois("contaq");
    nuvem.0.insert("kanban.json".into(), "{\"cards\":[".into());
    win.poe("kanban.json", &quadro(&[c("a"), c("do-win")]));
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    mac.sincronizar(&mut nuvem, None);
    assert!(mac.le("kanban.json").contains("do-win") && win.le("kanban.json").contains("do-win"));
}

/// O que a conta traz quebrado também fica guardado aqui, com aviso: a cópia é tudo o que sobra do que a
/// outra pessoa escreveu, e sem ela o conserto apagaria isso em silêncio.
#[test]
fn quebrado_na_conta_fica_guardado_aqui_com_aviso() {
    let (mut mac, _win, mut nuvem) = dois("contaguarda");
    let veio = "{\"cards\":[{\"id\":\"do-win\"";
    nuvem.0.insert("kanban.json".into(), veio.into());
    mac.sincronizar(&mut nuvem, None);
    assert_eq!(guardados(&mac), 1, "o que a conta trouxe quebrado não foi guardado");
    let nome = fs::read_dir(mac.base.join("excluidos")).unwrap().next().unwrap().unwrap().path();
    assert_eq!(fs::read_to_string(&nome).unwrap(), veio, "a cópia não tem o que veio da conta");
    assert!(mac.avisos.iter().any(|a| a.contains("kanban.json") && a.contains("excluidos")), "{:?}", mac.avisos);
    // E a versão boa daqui volta para a nuvem, inteira.
    assert!(nuvem.0["kanban.json"].contains("\"id\": \"a\"") || nuvem.0["kanban.json"].contains("\"id\":\"a\""), "{}", nuvem.0["kanban.json"]);
}

/// Um JSON quebrado neste computador não entra na lista do que "não foi para a conta": ele é consertado
/// com a versão boa da conta, e a barra de baixo ficaria dizendo que ele ficou de fora para sempre.
#[test]
fn quebrado_aqui_nao_conta_como_item_que_nao_foi_para_a_conta() {
    let pc = Pc::novo("quebrado-nao-e-de-fora");
    pc.poe("kanban.json", "{\"cards\":[");
    pc.poe("notas/n.md", "# N\n");
    let r = super::dados::retrato(&pc.base).unwrap();
    assert!(r.quebrados.contains("kanban.json"), "o quadro cortado não foi visto como quebrado");
    assert!(super::dados::fora(&pc.base, &r.de_fora).is_empty(), "o quadro cortado entrou na lista do que não foi para a conta");
}

/// Histórico cortado aqui e conversa nova no outro: a conversa chega, e o cortado fica guardado.
#[test]
fn historico_cortado_aqui_recebe_a_conversa_do_outro() {
    let (mut mac, mut win, mut nuvem) = dois("histq");
    mac.poe(H, r#"[{"em":2,"texto":"nov"#);
    win.poe(H, &conversas(&[3, 1], 1));
    win.sincronizar(&mut nuvem, None);
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    assert!(mac.le(H).contains("conversa-3") && win.le(H).contains("conversa-3"), "mac: {}", mac.le(H));
    assert_eq!(guardados(&mac), 1, "o histórico cortado não foi guardado");
}

/// JSON válido mas de formato errado, e `bot.md` sem cabeçalho: nada disso sobe por cima do bom.
#[test]
fn formato_errado_nao_sobe_por_cima_do_bom() {
    let casos = [
        ("kanban.json", "null"),
        ("kanban.json", "{}"),
        ("kanban.json", "[]"),
        ("kanban.json", r#"{"cards":{}}"#),
        (H, "null"),
        (H, "{}"),
        ("quadros/q1.json", "{}"),
        ("quadros/q1.json", "[]"),
        ("perfis.json", "{}"),
        ("perfis.json", "[1]"),
        ("bots/b1/bot.md", ""),
        ("bots/b1/bot.md", "texto sem cabeçalho"),
    ];
    let mut ruins = Vec::new();
    for (i, (nome, ruim)) in casos.iter().enumerate() {
        let (mut mac, mut win, mut nuvem) = dois(&format!("fmt{i}"));
        mac.poe("quadros/q1.json", r#"{"versao":1,"nome":"Q","itens":[]}"#);
        mac.poe("perfis.json", r#"[{"id":"x","nome":"X","marcadores":["x"]}]"#);
        mac.sincronizar(&mut nuvem, None);
        win.sincronizar(&mut nuvem, None);
        let (bom, no_win) = (nuvem.0[*nome].clone(), win.le(nome));
        mac.poe(nome, ruim);
        mac.sincronizar(&mut nuvem, None);
        win.sincronizar(&mut nuvem, None);
        if nuvem.0.get(*nome) != Some(&bom) || win.le(nome) != no_win || guardados(&mac) == 0 || mac.le(nome) == *ruim {
            ruins.push(format!("{nome} = {ruim:?}"));
        }
    }
    assert!(ruins.is_empty(), "subiram por cima do bom: {ruins:#?}");
}

/// `bot.md` que não dá para ler aqui não pode levar embora a memória e a conversa dos dois computadores.
#[test]
fn bot_md_ilegivel_nao_leva_a_memoria_e_a_conversa_do_outro() {
    let (mut mac, mut win, mut nuvem) = dois("botmd");
    for i in 0..12 {
        mac.poe(&format!("notas/x{i}.md"), "# x\n");
    }
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    fs::write(mac.base.join("bots/b1/bot.md"), [0u8; 60]).unwrap();
    assert!(mac.sincronizar(&mut nuvem, None).is_none(), "não devia perguntar nada: ninguém excluiu o bot");
    win.sincronizar(&mut nuvem, None);
    assert!(win.base.join("bots/b1/memoria.md").exists() && win.base.join(H).exists(), "o bot saiu do outro computador");
    assert!(nuvem.0.contains_key("bots/b1/memoria.md"), "o bot saiu da conta");
}

/// Bot que nunca foi para a conta, com o `bot.md` ilegível: fica inteiro aqui, com aviso, e sobe no conserto.
#[test]
fn bot_novo_com_bot_md_ilegivel_fica_como_esta_e_avisa() {
    let (mut mac, _win, mut nuvem) = dois("botnovo");
    let bom = "---\nnome: C\ngatilho: manual\n---\n\nx\n";
    mac.poe("bots/b2/bot.md", bom);
    mac.poe("bots/b2/memoria.md", "lembra do b2\n");
    fs::write(mac.base.join("bots/b2/bot.md"), [0u8; 60]).unwrap();
    for _ in 0..2 {
        mac.sincronizar(&mut nuvem, None);
    }
    assert!(mac.base.join("bots/b2/memoria.md").exists(), "a memória do bot sumiu daqui");
    assert!(mac.avisos.iter().any(|a| a.contains("bots/b2/bot.md")), "ninguém avisou que o bot ficou parado: {:?}", mac.avisos);
    mac.poe("bots/b2/bot.md", bom);
    mac.sincronizar(&mut nuvem, None);
    assert!(nuvem.0.contains_key("bots/b2/memoria.md") && nuvem.0.contains_key("bots/b2/bot.md"), "depois do conserto o bot não subiu");
}

/// Excluído no outro computador com o `bot.md` ilegível aqui: o bot fica inteiro até alguém consertar,
/// e só então a exclusão vale.
#[test]
fn exclusao_no_outro_espera_o_conserto_do_bot_md() {
    let (mut mac, mut win, mut nuvem) = dois("excluir");
    // Um segundo bot: com um só, a pasta de bots inteira pareceria ter sumido.
    mac.poe("bots/b2/bot.md", "---\nnome: C\ngatilho: manual\n---\n\nx\n");
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    let bom = mac.le("bots/b1/bot.md");
    fs::write(mac.base.join("bots/b1/bot.md"), [0u8; 60]).unwrap();
    fs::remove_dir_all(win.base.join("bots/b1")).unwrap();
    win.sincronizar(&mut nuvem, None);
    mac.sincronizar(&mut nuvem, None);
    assert!(mac.base.join("bots/b1/memoria.md").exists() && mac.base.join(H).exists(), "o bot saiu daqui antes do conserto");
    assert!(!nuvem.0.keys().any(|n| n.starts_with("bots/b1/")), "o bot voltou pela metade para a conta");
    mac.poe("bots/b1/bot.md", &bom);
    mac.sincronizar(&mut nuvem, None);
    assert!(!mac.base.join("bots/b1").exists() && mac.base.join("bots-excluidos/b1/memoria.md").exists(), "a exclusão do outro não valeu depois do conserto");
}

/// Uma imagem estragada na conta não pode segurar as outras: ela vira aviso e as boas chegam.
#[test]
fn imagem_estragada_na_conta_nao_segura_as_outras() {
    let (mut mac, win, mut nuvem) = dois("img");
    let outra = "anexos-kanban/2-0-boa.png";
    imagem(&mac.base, PNG, &bytes_de_png(5_000));
    imagem(&mac.base, outra, &bytes_de_png(6_000));
    let com = cartao(&mac.base, "a", true).replace("\"]", &format!("\",\"{}\"]", crate::platform::shown(&mac.base.join(outra))));
    mac.poe("kanban.json", &quadro(&[com]));
    mac.sincronizar(&mut nuvem, None);
    let indice: super::nuvem::Indice = nuvem.0.iter().map(|(k, v)| (k.clone(), super::nuvem::marca(v))).collect();
    let ruim = format!("{PNG}.1de1");
    assert!(indice.contains_key(&ruim));
    // Como `nuvem::baixar`: o conteúdo do pedaço não bate com o índice.
    let baixar = |p: &[&String]| {
        if p.iter().any(|n| **n == ruim) {
            Err(super::MUDOU.to_string())
        } else {
            Ok(p.iter().map(|n| ((*n).clone(), nuvem.0[*n].clone())).collect())
        }
    };
    let avisos = imagens::trazer(&win.base, &imagens::citadas(&nuvem.0), &indice, baixar).unwrap();
    assert!(win.base.join(outra).exists(), "a imagem boa não chegou");
    assert!(avisos.iter().any(|a| a.contains(PNG)), "ninguém avisou qual imagem está incompleta: {avisos:?}");
}

/// A nuvem recusa uma imagem (ela sozinha): as outras continuam subindo e o usuário fica sabendo qual ficou.
#[test]
fn imagem_recusada_pela_nuvem_nao_segura_as_outras() {
    let pc = Pc::novo("recusa-imagem");
    pc.poe("conta.json", r#"{"id":"conta-de-teste","email":"pessoa@exemplo.test"}"#);
    let outra = "anexos-kanban/2-0-boa.png";
    imagem(&pc.base, PNG, &bytes_de_png(5_000));
    imagem(&pc.base, outra, &bytes_de_png(6_000));
    let nomes = vec![PNG.to_string(), outra.to_string()];
    let (mut raiz, mut avisos) = (super::nuvem::Raiz::default(), Vec::new());
    let subiram = std::cell::RefCell::new(Vec::<String>::new());
    let enviar = |r: &super::nuvem::Raiz, pedacos: &super::juntar::Arquivos| {
        let nome = pedacos.keys().next().cloned().unwrap_or_default();
        if nome.starts_with(PNG) {
            return Err("A nuvem respondeu 400: pedaço grande demais.".to_string());
        }
        subiram.borrow_mut().push(nome);
        Ok(r.clone())
    };
    super::subir_imagens(&pc.base, "conta-de-teste", nomes, &mut raiz, &mut avisos, enviar).unwrap();
    assert_eq!(subiram.borrow().len(), 1, "a imagem boa não subiu depois da recusada");
    assert!(avisos.iter().any(|a| a.contains(PNG)), "ninguém disse qual imagem a nuvem não aceitou: {avisos:?}");
}

/// Já sem internet, com a sessão vencida ou com o limite da conta estourado, o envio para: não é problema
/// daquela imagem, e repetir não adiantaria.
#[test]
fn erro_que_vale_para_tudo_para_o_envio_das_imagens() {
    let pc = Pc::novo("recusa-geral");
    pc.poe("conta.json", r#"{"id":"conta-de-teste","email":"pessoa@exemplo.test"}"#);
    imagem(&pc.base, PNG, &bytes_de_png(5_000));
    for erro in ["SEM_REDE", "ENTRAR", "MUDOU", "A nuvem chegou ao limite de uso de hoje. Tento de novo mais tarde."] {
        let (mut raiz, mut avisos) = (super::nuvem::Raiz::default(), Vec::new());
        let r = super::subir_imagens(&pc.base, "conta-de-teste", vec![PNG.to_string()], &mut raiz, &mut avisos, |_, _| Err(erro.to_string()));
        assert_eq!(r.err().as_deref(), Some(erro));
        assert!(avisos.is_empty(), "{avisos:?}");
    }
}
