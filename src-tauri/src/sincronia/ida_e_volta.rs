//! A prova de ida e volta: um "Mac", um "Windows" e uma nuvem de teste, com os três passos de uma sincronização.
//!
//! A nuvem aqui é SIMULADA: guarda os textos e o índice como `nuvem.rs` faz, sem Firebase e sem rede. O que isto
//! prova é a regra (o que sai de um computador chega inteiro ao outro, com as imagens). A prova com a conta de
//! verdade, nos dois sistemas, está em specs/002.

use super::juntar::Arquivos;
use super::passo::{juntar_no_disco, Resposta};
use super::saidas::Pergunta;
use super::{comum_com, dados, imagens, nuvem};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Default)]
pub(super) struct Nuvem(pub(super) Arquivos);

impl Nuvem {
    fn indice(&self) -> nuvem::Indice {
        self.0.iter().map(|(k, v)| (k.clone(), nuvem::marca(v))).collect()
    }
}

pub(super) struct Pc {
    pub(super) base: PathBuf,
    /// A versão comum da última sincronização.
    comum: Arquivos,
}

impl Pc {
    pub(super) fn novo(nome: &str) -> Pc {
        // Espaço e acento no caminho, como no computador de verdade.
        let base = std::env::temp_dir().join(format!("ignis ida e volta {nome} é {}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();
        Pc { base, comum: Arquivos::new() }
    }

    pub(super) fn poe(&self, nome: &str, texto: &str) {
        let arquivo = self.base.join(nome);
        fs::create_dir_all(arquivo.parent().unwrap()).unwrap();
        fs::write(arquivo, texto).unwrap();
    }

    pub(super) fn le(&self, nome: &str) -> String {
        fs::read_to_string(self.base.join(nome)).unwrap_or_default()
    }

    fn tira(&self, nome: &str) {
        fs::remove_file(self.base.join(nome)).unwrap();
    }

    /// Os três passos. `ate` limita quantos arquivos a nuvem aceita, como um envio que cai no meio.
    fn passos(&mut self, nuvem: &mut Nuvem, resposta: Option<Resposta>, ate: Option<usize>) -> Option<Pergunta> {
        let indice = nuvem.indice();
        let la: Arquivos = nuvem.0.iter().filter(|(k, _)| dados::conhecido(k)).map(|(k, v)| (k.clone(), v.clone())).collect();
        // Passo 1: as imagens citadas lá, e as que sumiram daqui, chegam como arquivo.
        let mut citadas = imagens::citadas(&la);
        citadas.extend(imagens::citadas(&dados::retrato(&self.base).unwrap().arquivos));
        imagens::trazer(&self.base, &citadas, &indice, |pedacos| Ok(pedacos.iter().map(|p| ((*p).clone(), nuvem.0[*p].clone())).collect())).unwrap();

        // Passo 2: junta no disco.
        let comum = comum_com(!nuvem.0.is_empty(), self.comum.clone());
        let retrato = dados::retrato(&self.base).unwrap();
        let p = juntar_no_disco(&self.base, "conta-de-teste", comum, retrato, la, resposta.as_ref()).unwrap();
        if p.tirar.is_some() {
            return p.tirar;
        }

        // Passo 3: envia, com os pedaços das imagens que faltam lá.
        let para = imagens::com_pedacos(&self.base, &p.depois, &indice).unwrap();
        let mudam: Vec<String> = p.la.keys().chain(para.keys()).filter(|k| p.la.get(*k) != para.get(*k)).cloned().collect();
        let cortou = ate.is_some_and(|n| n < mudam.len());
        for k in mudam.into_iter().take(ate.unwrap_or(usize::MAX)) {
            match para.get(&k) {
                Some(t) => nuvem.0.insert(k, t.clone()),
                None => nuvem.0.remove(&k),
            };
        }
        // Só com o envio inteiro aceito é que a versão comum avança.
        if !cortou {
            self.comum = p.depois;
        }
        None
    }

    pub(super) fn sincronizar(&mut self, nuvem: &mut Nuvem, resposta: Option<Resposta>) -> Option<Pergunta> {
        self.passos(nuvem, resposta, None)
    }
}

pub(super) const PNG: &str = "anexos-kanban/1-0-print.png";
const ANEXO: &str = "bots/b1/anexos/1-1-tela.png";

pub(super) fn cartao(base: &Path, id: &str, anexo: bool) -> String {
    let anexos = if anexo { format!(r#","anexos":["{}"]"#, crate::platform::shown(&base.join(PNG))) } else { String::new() };
    format!(r#"{{"id":"{id}","title":"Tarefa {id}","column":"todo","archived":false{anexos}}}"#)
}

pub(super) fn quadro(cartoes: &[String]) -> String {
    format!(r#"{{"version":1,"cards":[{}]}}"#, cartoes.join(","))
}

/// Uma conversa com imagem, como `Bots.tsx` grava: o caminho é o deste computador.
fn conversa(base: &Path) -> String {
    let caminho = crate::platform::shown(&base.join(ANEXO));
    format!(r#"[{{"pedido":"olhe\nImagens:\n{}\n","resposta":"vi"}}]"#, caminho.replace('\\', r"\\"))
}

pub(super) fn imagem(base: &Path, nome: &str, bytes: &[u8]) {
    let arquivo = base.join(nome);
    fs::create_dir_all(arquivo.parent().unwrap()).unwrap();
    fs::write(arquivo, bytes).unwrap();
}

/// Bytes de uma imagem de teste: começam como um PNG de verdade, porque só imagem viaja.
pub(super) fn bytes_de_png(quantos: u32) -> Vec<u8> {
    let mut v = b"\x89PNG\r\n\x1a\n".to_vec();
    v.extend((0..quantos.saturating_sub(8)).map(|i| (i % 251) as u8));
    v
}

#[test]
fn vai_para_o_outro_computador_e_volta_sem_perder_nada() {
    let (mut mac, mut win, mut nuvem) = (Pc::novo("mac"), Pc::novo("win"), Nuvem::default());
    // Grande o bastante para ir em mais de um pedaço.
    let png = bytes_de_png(1_500_000);
    let tela = bytes_de_png(30_000);
    imagem(&mac.base, PNG, &png);
    imagem(&mac.base, ANEXO, &tela);
    mac.poe("kanban.json", &quadro(&[cartao(&mac.base, "a", true)]));
    mac.poe("notas/reuniao.md", "# Reunião\n\ncombinado\n");
    mac.poe("daily/2026-12-30.md", "fiz\n");
    mac.poe("skills/revisar.md", "olhe o diff\n");
    mac.poe("quadros/q1.json", r#"{"nome":"Fluxo","ligada":true,"computador":"Mac"}"#);
    mac.poe("bots/b1/bot.md", "---\nnome: Revisor\ngatilho: horario\ncomputador: Mac\n---\n\nrevisa\n");
    mac.poe("bots/b1/memoria.md", "gosta de commits pequenos\n");
    mac.poe("bots/b1/historico.json", &conversa(&mac.base));

    assert_eq!(mac.sincronizar(&mut nuvem, None), None);
    assert!(nuvem.0.contains_key("anexos-kanban/1-0-print.png.3de3"), "{:?}", nuvem.0.keys());
    assert!(nuvem.0.contains_key("bots/b1/anexos/1-1-tela.png.1de1"), "{:?}", nuvem.0.keys());
    assert!(nuvem.0["kanban.json"].contains(&format!(r#""anexos":["{PNG}"]"#)));
    assert_eq!(win.sincronizar(&mut nuvem, None), None);

    for nome in ["notas/reuniao.md", "daily/2026-12-30.md", "skills/revisar.md", "quadros/q1.json", "bots/b1/memoria.md"] {
        assert_eq!(win.le(nome), mac.le(nome), "{nome}");
    }
    // As duas imagens chegaram inteiras, e cada computador cita a sua pasta.
    assert_eq!(fs::read(win.base.join(PNG)).unwrap(), png);
    assert_eq!(fs::read(win.base.join(ANEXO)).unwrap(), tela);
    assert_eq!(win.le("kanban.json"), quadro(&[cartao(&win.base, "a", true)]));
    assert_eq!(win.le("bots/b1/historico.json"), conversa(&win.base));
    // O horário continua sendo do Mac.
    assert!(win.le("bots/b1/bot.md").contains("computador: Mac"), "{}", win.le("bots/b1/bot.md"));

    // Sem nada novo, nada muda em lugar nenhum: nem os textos, nem as imagens sobem de novo.
    let antes = nuvem.0.clone();
    assert_eq!(win.sincronizar(&mut nuvem, None), None);
    assert_eq!(mac.sincronizar(&mut nuvem, None), None);
    assert_eq!(nuvem.0, antes);

    // A volta.
    win.poe("kanban.json", &quadro(&[cartao(&win.base, "a", true), cartao(&win.base, "b", false)]));
    win.poe("notas/do-windows.md", "# Do Windows\n");
    win.sincronizar(&mut nuvem, None);
    mac.sincronizar(&mut nuvem, None);
    assert_eq!(mac.le("notas/do-windows.md"), "# Do Windows\n");
    assert_eq!(mac.le("kanban.json"), quadro(&[cartao(&mac.base, "a", true), cartao(&mac.base, "b", false)]));

    // Imagem apagada por engano aqui volta da conta na próxima sincronização.
    mac.tira(PNG);
    mac.sincronizar(&mut nuvem, None);
    assert_eq!(fs::read(mac.base.join(PNG)).unwrap(), png);
}

#[test]
fn envio_interrompido_nao_tira_nada_do_computador() {
    let (mut mac, mut win, mut nuvem) = (Pc::novo("mac-i"), Pc::novo("win-i"), Nuvem::default());
    let png = bytes_de_png(1_500_000);
    imagem(&mac.base, PNG, &png);
    mac.poe("kanban.json", &quadro(&[cartao(&mac.base, "a", true)]));
    for i in 0..4 {
        mac.poe(&format!("notas/n{i}.md"), "# x\n");
    }
    // A nuvem aceita só o primeiro lote e cai.
    mac.passos(&mut nuvem, None, Some(2));
    assert!(mac.base.join(PNG).exists() && mac.base.join("notas/n3.md").exists(), "nada sai daqui por causa de um envio pela metade");

    // O outro computador não vê uma conta pela metade como "tudo apagado".
    win.sincronizar(&mut nuvem, None);
    assert!(!win.base.join("excluidos").exists());

    // Terminando o envio, tudo chega: os pedaços soltos não contam como imagem na conta.
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    for i in 0..4 {
        assert_eq!(win.le(&format!("notas/n{i}.md")), "# x\n");
    }
    assert_eq!(fs::read(win.base.join(PNG)).unwrap(), png);
}

#[test]
fn horario_sem_computador_marcado_nao_liga_no_outro() {
    let (mut mac, mut win, mut nuvem) = (Pc::novo("mac-h"), Pc::novo("win-h"), Nuvem::default());
    mac.poe("bots/b1/bot.md", "---\nnome: Vigia\ngatilho: horario\n---\n\nolha\n");
    mac.sincronizar(&mut nuvem, None);
    let aqui = crate::platform::computador();
    assert!(nuvem.0["bots/b1/bot.md"].contains(&format!("computador: {aqui}")));
    // Enviado por uma versão antiga, sem o computador.
    nuvem.0.insert("bots/b2/bot.md".into(), "---\nnome: Antigo\ngatilho: horario\n---\n\nx\n".into());
    win.sincronizar(&mut nuvem, None);
    assert!(win.le("bots/b2/bot.md").contains(&format!("computador: {}", dados::OUTRO)), "{}", win.le("bots/b2/bot.md"));
    // O original não é desligado por causa disso.
    mac.sincronizar(&mut nuvem, None);
    assert!(mac.le("bots/b1/bot.md").contains("gatilho: horario"));
}

#[test]
fn muita_coisa_para_tirar_pergunta_antes() {
    let (mut mac, mut win, mut nuvem) = (Pc::novo("mac-t"), Pc::novo("win-t"), Nuvem::default());
    let nomes: Vec<String> = (0..4).map(|i| format!("notas/n{i}.md")).collect();
    for n in &nomes {
        mac.poe(n, "# x\n");
    }
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    for n in &nomes[..3] {
        win.tira(n);
    }
    win.sincronizar(&mut nuvem, None);

    let p = mac.sincronizar(&mut nuvem, None).expect("devia perguntar");
    assert_eq!(p.total, 3);
    assert!(nomes.iter().all(|n| mac.base.join(n).exists()), "antes da resposta nada sai");

    // Resposta a outra lista não vale.
    assert!(mac.sincronizar(&mut nuvem, Some(Resposta { chave: "outra".into(), manter: false })).is_some());

    assert_eq!(mac.sincronizar(&mut nuvem, Some(Resposta { chave: p.chave.clone(), manter: true })), None);
    assert!(nomes.iter().all(|n| mac.base.join(n).exists() && nuvem.0.contains_key(n)));

    // Agora aceitando: sai daqui e continua recuperável, mesmo apagado duas vezes.
    win.sincronizar(&mut nuvem, None);
    for _ in 0..2 {
        for n in &nomes[..3] {
            win.tira(n);
        }
        win.sincronizar(&mut nuvem, None);
        let p = mac.sincronizar(&mut nuvem, None).expect("devia perguntar");
        assert_eq!(mac.sincronizar(&mut nuvem, Some(Resposta { chave: p.chave, manter: false })), None);
        assert!(!mac.base.join(&nomes[0]).exists());
        for n in &nomes[..3] {
            win.poe(n, "# de novo\n");
        }
        win.sincronizar(&mut nuvem, None);
        mac.sincronizar(&mut nuvem, None);
    }
    assert_eq!(fs::read_dir(mac.base.join("excluidos/notas")).unwrap().count(), 6);
    // E uma cópia de tudo o que havia aqui ficou guardada, separada por conta.
    assert!(fs::read_dir(mac.base.join("copias/conta-de-teste")).unwrap().count() >= 2);
}

#[test]
fn tarefa_que_sai_do_kanban_fica_guardada() {
    let (mut mac, mut win, mut nuvem) = (Pc::novo("mac-k"), Pc::novo("win-k"), Nuvem::default());
    let cartoes: Vec<String> = ["a", "b", "c"].iter().map(|i| cartao(&mac.base, i, false)).collect();
    mac.poe("kanban.json", &quadro(&cartoes));
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    win.poe("kanban.json", &quadro(&[cartao(&win.base, "c", false)]));
    win.sincronizar(&mut nuvem, None);

    let p = mac.sincronizar(&mut nuvem, None).expect("duas de três tarefas é muito");
    assert_eq!(p.total, 2);
    assert_eq!(mac.sincronizar(&mut nuvem, Some(Resposta { chave: p.chave, manter: false })), None);
    assert!(!mac.le("kanban.json").contains(r#""id":"a""#));
    // O quadro de antes continua inteiro em `excluidos`.
    let guardado = fs::read_to_string(mac.base.join("excluidos/kanban.json")).unwrap();
    assert_eq!(guardado, quadro(&cartoes));
}
