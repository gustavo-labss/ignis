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
pub(super) struct Nuvem(pub(super) Arquivos, /** Uma imagem que a nuvem recusa, como um envio que cai. */ pub(super) Option<String>);

impl Nuvem {
    fn indice(&self) -> nuvem::Indice {
        self.0.iter().map(|(k, v)| (k.clone(), nuvem::marca(v))).collect()
    }
}

pub(super) struct Pc {
    pub(super) base: PathBuf,
    /// A versão comum da última sincronização.
    comum: Arquivos,
    /// O que ficou pendente no último envio.
    pub(super) avisos: Vec<String>,
}

impl Pc {
    pub(super) fn novo(nome: &str) -> Pc {
        // Espaço e acento no caminho, como no computador de verdade.
        let base = std::env::temp_dir().join(format!("ignis ida e volta {nome} é {}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();
        Pc { base, comum: Arquivos::new(), avisos: Vec::new() }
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
        // Passo 2: junta no disco.
        let comum = comum_com(!nuvem.0.is_empty(), self.comum.clone());
        let retrato = dados::retrato(&self.base).unwrap();
        let p = juntar_no_disco(&self.base, "conta-de-teste", comum, retrato, la, resposta.as_ref(), &mut Vec::new()).unwrap();
        if p.tirar.is_some() {
            return p.tirar;
        }

        // Passo 3, como em `sync_enviar`: os textos primeiro.
        let para = &p.depois;
        let mudam: Vec<String> = p.la.keys().chain(para.keys()).filter(|k| p.la.get(*k) != para.get(*k)).cloned().collect();
        let cortou = ate.is_some_and(|n| n < mudam.len());
        for k in mudam.into_iter().take(ate.unwrap_or(usize::MAX)) {
            match para.get(&k) {
                Some(t) => nuvem.0.insert(k, t.clone()),
                None => nuvem.0.remove(&k),
            };
        }
        // Só com o envio inteiro aceito é que a versão comum avança.
        if cortou {
            return None;
        }
        self.comum = p.comum.clone();

        // Depois dos textos: as imagens citadas chegam como arquivo e as que faltam lá sobem uma por uma.
        let do_texto = imagens::citadas(&p.depois);
        let mut citadas = do_texto.clone();
        citadas.extend(imagens::citadas(&dados::retrato(&self.base).unwrap().arquivos));
        self.avisos = p.avisos.clone();
        self.avisos.extend(imagens::trazer(&self.base, &citadas, &indice, |pedacos| Ok(pedacos.iter().map(|p| ((*p).clone(), nuvem.0[*p].clone())).collect())).unwrap());
        for nome in imagens::falta_subir(&self.base, &do_texto, imagens::na_nuvem(&nuvem.indice()).keys()) {
            // A nuvem recusar uma imagem para o envio dela; o texto já está lá, e ela vai na próxima vez.
            if nuvem.1.as_deref() == Some(nome.as_str()) {
                break;
            }
            match imagens::pedacos(&self.base, &nome) {
                Ok(Some(pedacos)) => nuvem.0.extend(pedacos),
                Ok(None) => {}
                Err(e) => self.avisos.push(e),
            }
        }
        self.avisos.extend(imagens::nao_chegaram(&self.base, &citadas, &nuvem.indice()));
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
    mac.poe("quadros/q1.json", r#"{"itens":[],"nome":"Fluxo","ligada":true,"computador":"Mac"}"#);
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
fn quadro_quebrado_nao_sobe_por_cima_do_bom_e_fica_guardado() {
    let (mut mac, mut win, mut nuvem) = (Pc::novo("mac-q"), Pc::novo("win-q"), Nuvem::default());
    let bom = quadro(&[cartao(&mac.base, "a", false), cartao(&mac.base, "b", false)]);
    mac.poe("kanban.json", &bom);
    mac.poe("notas/a.md", "# A\n");
    assert_eq!(mac.sincronizar(&mut nuvem, None), None);
    assert_eq!(win.sincronizar(&mut nuvem, None), None);
    assert_eq!(win.le("kanban.json"), quadro(&[cartao(&win.base, "a", false), cartao(&win.base, "b", false)]));

    // O quadro daqui fica pela metade (disco cheio, queda de energia) e o usuário sincroniza.
    let pedaco = &bom[..bom.len() / 2];
    mac.poe("kanban.json", pedaco);
    mac.poe("notas/b.md", "# B\n");
    assert_eq!(mac.sincronizar(&mut nuvem, None), None);

    // A conta continua com o quadro bom, e o quebrado não subiu.
    assert_eq!(nuvem.0["kanban.json"], quadro(&[cartao(Path::new(""), "a", false), cartao(Path::new(""), "b", false)]));
    // Aqui volta a última versão boa, e o arquivo quebrado fica guardado com a hora no nome.
    assert_eq!(mac.le("kanban.json"), bom);
    let guardados: Vec<String> = fs::read_dir(mac.base.join("excluidos")).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().into_owned()).collect();
    assert_eq!(guardados.len(), 1, "{guardados:?}");
    assert!(guardados[0].starts_with("kanban-") && guardados[0].ends_with(".json"), "{guardados:?}");
    assert_eq!(fs::read_to_string(mac.base.join("excluidos").join(&guardados[0])).unwrap(), pedaco);
    assert!(mac.avisos.iter().any(|a| a.contains("kanban.json") && a.contains("excluidos")), "{:?}", mac.avisos);
    // E o resto da sincronização continuou: a anotação nova foi.
    assert!(nuvem.0.contains_key("notas/b.md"));

    // O outro computador não perde nada com isso.
    assert_eq!(win.sincronizar(&mut nuvem, None), None);
    assert_eq!(win.le("kanban.json"), quadro(&[cartao(&win.base, "a", false), cartao(&win.base, "b", false)]));
}

/// O arquivo abre como JSON, mas não tem a cara de um quadro: para a tela ele está quebrado do mesmo jeito.
#[test]
fn quadro_com_a_cara_errada_conta_como_quebrado() {
    let (mut mac, mut nuvem) = (Pc::novo("mac-cara"), Nuvem::default());
    let bom = quadro(&[cartao(&mac.base, "a", false)]);
    mac.poe("kanban.json", &bom);
    assert_eq!(mac.sincronizar(&mut nuvem, None), None);

    // Um quadro com a lista de cartões em outra forma (ou `null`, ou `{}`, ou uma lista solta) não é
    // mudança: é arquivo estragado. O que outra versão do IGNIS escreve com outros campos continua valendo.
    mac.poe("kanban.json", r#"{"version":1,"cards":{}}"#);
    assert_eq!(mac.sincronizar(&mut nuvem, None), None);
    assert_eq!(nuvem.0["kanban.json"], quadro(&[cartao(Path::new(""), "a", false)]));
    assert_eq!(mac.le("kanban.json"), bom);
    assert!(mac.avisos.iter().any(|a| a.contains("kanban.json") && a.contains("excluidos")), "{:?}", mac.avisos);
}

/// Quebrado aqui e sem versão boa na conta: nada sobe, nada é apagado e o conserto depois não custa o
/// que o outro computador fez no meio-tempo (era o defeito de tratar o quebrado como "ficou de fora").
#[test]
fn quebrado_sem_versao_boa_na_conta_nao_sobe_e_o_conserto_nao_apaga_o_do_outro() {
    let (mut mac, mut win, mut nuvem) = (Pc::novo("mac-sv"), Pc::novo("win-sv"), Nuvem::default());
    let pela_metade = r#"{"version":1,"cards":[{"id":"a""#;
    mac.poe("kanban.json", pela_metade);
    mac.poe("notas/a.md", "# A\n");
    assert_eq!(mac.sincronizar(&mut nuvem, None), None);

    // O quebrado não subiu, continua inteiro aqui, e o usuário foi avisado.
    assert!(!nuvem.0.contains_key("kanban.json"), "{:?}", nuvem.0.keys());
    assert_eq!(mac.le("kanban.json"), pela_metade);
    assert!(mac.avisos.iter().any(|a| a.contains("kanban.json") && a.contains("conta não tem uma versão boa")), "{:?}", mac.avisos);
    assert!(nuvem.0.contains_key("notas/a.md"));

    // O outro computador põe um quadro com um cartão enquanto isso.
    let do_win = quadro(&[cartao(&win.base, "w", false)]);
    win.poe("kanban.json", &do_win);
    assert_eq!(win.sincronizar(&mut nuvem, None), None);

    // O usuário conserta o arquivo daqui e sincroniza: o cartão do outro continua de pé.
    mac.poe("kanban.json", &quadro(&[cartao(&mac.base, "a", false)]));
    assert_eq!(mac.sincronizar(&mut nuvem, None), None);
    assert_eq!(win.sincronizar(&mut nuvem, None), None);
    for pc in [&mac, &win] {
        let quadro = pc.le("kanban.json");
        assert!(quadro.contains("\"w\""), "o cartão do outro computador sumiu: {quadro}");
        assert!(quadro.contains("\"a\""), "o cartão consertado sumiu: {quadro}");
    }
}

#[test]
fn imagem_que_nao_coube_na_conta_e_avisada_tambem_de_quem_recebe() {
    let (mut mac, mut win, mut nuvem) = (Pc::novo("mac-g"), Pc::novo("win-g"), Nuvem::default());
    imagem(&mac.base, PNG, &bytes_de_png(imagens::MAX_BYTES as u32 + 1));
    mac.poe("kanban.json", &quadro(&[cartao(&mac.base, "a", true)]));
    assert_eq!(mac.sincronizar(&mut nuvem, None), None);
    // O cartão vai; a imagem, que passa do limite, fica aqui.
    assert!(nuvem.0.contains_key("kanban.json"));
    assert!(!nuvem.0.keys().any(|k| k.starts_with(PNG)), "{:?}", nuvem.0.keys());
    // Quem tem a imagem no disco não recebe este aviso: lá ela está no lugar.
    assert!(mac.avisos.is_empty(), "{:?}", mac.avisos);

    assert_eq!(win.sincronizar(&mut nuvem, None), None);
    assert!(win.le("kanban.json").contains("Tarefa a"));
    assert!(!win.base.join(PNG).exists());
    // E quem recebe o cartão sem a imagem fica sabendo por quê.
    assert!(win.avisos.iter().any(|a| a.contains(PNG) && a.contains("MB")), "{:?}", win.avisos);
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

// ---------- Provas da revisão do CTO e do QA ----------

/// Uma passada do meio, sem avançar a versão comum: é o que a interface faz quando a junção falha e ela
/// recomeça. Serve para ver o que uma segunda passada encontraria.
fn passo_cru(pc: &Pc, nuvem: &Nuvem, resposta: Option<&Resposta>) -> Result<super::passo::Passo, String> {
    passo_cru_com(pc, nuvem, resposta, &mut Vec::new())
}

/// O mesmo, guardando em `feitos` os avisos do que a junção já fez — o que sobra quando ela para no meio.
fn passo_cru_com(pc: &Pc, nuvem: &Nuvem, resposta: Option<&Resposta>, feitos: &mut Vec<String>) -> Result<super::passo::Passo, String> {
    let la: Arquivos = nuvem.0.iter().filter(|(k, _)| dados::conhecido(k)).map(|(k, v)| (k.clone(), v.clone())).collect();
    let comum = comum_com(!nuvem.0.is_empty(), pc.comum.clone());
    juntar_no_disco(&pc.base, "conta-de-teste", comum, dados::retrato(&pc.base).unwrap(), la, resposta, feitos)
}

/// Um bot com tudo o que ele tem: configuração, memória e conversas.
fn bot_cheio(pc: &Pc, id: &str) {
    pc.poe(&format!("bots/{id}/bot.md"), &format!("---\nnome: {id}\ngatilho: manual\n---\n\nx\n"));
    pc.poe(&format!("bots/{id}/memoria.md"), "lembra\n");
    pc.poe(&format!("bots/{id}/historico.json"), r#"[{"id":"1","pedido":"a","resposta":"b"}]"#);
}

/// QA-R1: a junção que para no meio já guardou em "excluidos" o que a conta trouxe quebrado. O erro sozinho
/// não conta isso, e a cópia é tudo o que sobra do que a outra pessoa escreveu: o aviso sai com a parada.
#[cfg(unix)]
#[test]
fn juncao_que_para_no_meio_ainda_diz_o_que_guardou() {
    use std::os::unix::fs::PermissionsExt;
    let (mut mac, mut nuvem) = (Pc::novo("parou-no-meio"), Nuvem::default());
    mac.poe("kanban.json", &quadro(&[cartao(Path::new(""), "a", false)]));
    mac.poe("notas/n.md", "# N\n");
    assert_eq!(mac.sincronizar(&mut nuvem, None), None);

    // A conta volta com o quadro quebrado e uma anotação nova. A pasta das anotações não aceita mais
    // escrita: a junção guarda o quadro que veio e para na anotação.
    nuvem.0.insert("kanban.json".into(), "{\"cards\":[{\"id\":\"do-win\"".into());
    nuvem.0.insert("notas/nova.md".into(), "# Nova\n".into());
    let notas = mac.base.join("notas");
    fs::set_permissions(&notas, fs::Permissions::from_mode(0o500)).unwrap();
    let mut feitos = Vec::new();
    let r = passo_cru_com(&mac, &nuvem, None, &mut feitos);
    fs::set_permissions(&notas, fs::Permissions::from_mode(0o700)).unwrap();

    assert!(r.is_err(), "a junção devia ter parado ao gravar a anotação nova");
    let guardados = fs::read_dir(mac.base.join("excluidos")).map_or(0, |d| d.count());
    assert_eq!(guardados, 1, "o que a conta trouxe quebrado não ficou guardado");
    assert!(feitos.iter().any(|a| a.contains("kanban.json") && a.contains("excluidos")), "{feitos:?}");
}

/// F5/CTO-1: o bot excluído no outro computador sai de uma vez, sem parar a sincronização no meio.
#[test]
fn bot_excluido_no_outro_sai_inteiro_de_uma_vez() {
    let (mut mac, mut win, mut nuvem) = (Pc::novo("bot-sai"), Pc::novo("bot-sai-w"), Nuvem::default());
    for id in ["b1", "b2", "b3"] {
        bot_cheio(&mac, id);
    }
    for i in 0..9 {
        mac.poe(&format!("notas/n{i}.md"), "# x\n");
    }
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    fs::remove_dir_all(win.base.join("bots/b1")).unwrap();
    win.sincronizar(&mut nuvem, None);

    // Uma passada só: a pasta sai inteira e as telas são avisadas dos três arquivos.
    let p = passo_cru(&mac, &nuvem, None).expect("o bot sai de uma vez, sem MUDOU");
    assert!(!mac.base.join("bots/b1").exists() && mac.base.join("bots-excluidos/b1/historico.json").is_file());
    for parte in ["bot.md", "memoria.md", "historico.json"] {
        assert!(p.mudou.iter().any(|m| m == &format!("bots/b1/{parte}")), "{:?}", p.mudou);
    }
    assert!(mac.base.join("bots/b2/memoria.md").is_file(), "os outros bots ficam");
}

/// F5/CTO-1: com vários bots de uma vez, a pergunta é uma só e a resposta resolve tudo.
#[test]
fn varios_bots_excluidos_perguntam_uma_vez_so() {
    let (mut mac, mut win, mut nuvem) = (Pc::novo("bots-muitos"), Pc::novo("bots-muitos-w"), Nuvem::default());
    let ids = ["b1", "b2", "b3", "b4", "b5", "b6"];
    for id in ids {
        bot_cheio(&mac, id);
    }
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    for id in &ids[..5] {
        fs::remove_dir_all(win.base.join("bots").join(id)).unwrap();
    }
    win.sincronizar(&mut nuvem, None);

    let p = mac.sincronizar(&mut nuvem, None).expect("cinco de seis bots é muito");
    assert_eq!(p.total, 5);
    assert_eq!(mac.sincronizar(&mut nuvem, Some(Resposta { chave: p.chave, manter: false })), None, "uma resposta só resolve os cinco");
    assert_eq!(fs::read_dir(mac.base.join("bots")).unwrap().count(), 1);
    assert_eq!(fs::read_dir(mac.base.join("bots-excluidos")).unwrap().count(), 5);
    // E o que sobrou continua inteiro nos dois lados.
    assert_eq!(mac.le("bots/b6/memoria.md"), "lembra\n");
    win.sincronizar(&mut nuvem, None);
    assert_eq!(win.le("bots/b6/memoria.md"), "lembra\n");
}

/// Excluir de propósito o único bot que existe: ele não pode voltar da conta na sincronização seguinte.
#[test]
fn excluir_o_unico_bot_continua_valendo() {
    let (mut mac, mut win, mut nuvem) = (Pc::novo("bot-unico"), Pc::novo("bot-unico-w"), Nuvem::default());
    bot_cheio(&mac, "b1");
    mac.poe("notas/n.md", "# N\n");
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    fs::remove_dir_all(win.base.join("bots/b1")).unwrap();
    win.sincronizar(&mut nuvem, None);
    mac.sincronizar(&mut nuvem, None);
    assert!(!win.base.join("bots/b1").exists() && !mac.base.join("bots/b1").exists(), "o único bot excluído voltou");
}

/// Os dois computadores mexem em tudo ao mesmo tempo, imagem inclusive: nada se perde de nenhum lado.
#[test]
fn os_dois_mexem_em_tudo_ao_mesmo_tempo_e_nada_some() {
    let (mut mac, mut win, mut nuvem) = (Pc::novo("tudo"), Pc::novo("tudo-w"), Nuvem::default());
    // A conversa de antes continua na lista, como o app grava: cada computador só acrescenta a sua, com a hora.
    let historico = |em: u64| format!(r#"[{{"em":{em},"pedido":"conversa-{em}","resposta":"b"}},{{"em":1,"pedido":"a","resposta":"b"}}]"#);
    bot_cheio(&mac, "b1");
    mac.poe("kanban.json", &quadro(&[cartao(Path::new(""), "a", false)]));
    mac.poe("notas/n.md", "# N\n");
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);

    imagem(&mac.base, PNG, &bytes_de_png(1_300_000));
    mac.poe("kanban.json", &quadro(&[cartao(&mac.base, "a", true), cartao(Path::new(""), "do-mac", false)]));
    mac.poe("notas/n.md", "# N\n\ndo mac\n");
    mac.poe("notas/m.md", "# so mac\n");
    mac.poe("bots/b1/memoria.md", "lembra\nmac\n");
    mac.poe("bots/b1/historico.json", &historico(2));
    win.poe("kanban.json", &quadro(&[cartao(Path::new(""), "a", false), cartao(Path::new(""), "do-win", false)]));
    win.poe("notas/n.md", "# N\n\ndo win\n");
    win.poe("notas/w.md", "# so win\n");
    win.poe("bots/b1/memoria.md", "lembra\nwin\n");
    win.poe("bots/b1/historico.json", &historico(3));
    for _ in 0..2 {
        mac.sincronizar(&mut nuvem, None);
        win.sincronizar(&mut nuvem, None);
    }

    for (quem, p) in [("mac", &mac), ("win", &win)] {
        let k = p.le("kanban.json");
        assert!(k.contains("do-mac") && k.contains("do-win") && k.contains("1-0-print.png"), "{quem}: {k}");
        for (arq, a, b) in [("bots/b1/memoria.md", "mac", "win"), ("bots/b1/historico.json", "conversa-2", "conversa-3")] {
            let t = p.le(arq);
            assert!(t.contains(a) && t.contains(b), "{quem} {arq}: {t}");
        }
        let notas: String = fs::read_dir(p.base.join("notas")).unwrap().map(|e| fs::read_to_string(e.unwrap().path()).unwrap()).collect();
        assert!(notas.contains("do mac") && notas.contains("do win"), "{quem}: {notas}");
        assert!(p.base.join("notas/m.md").exists() && p.base.join("notas/w.md").exists() && p.base.join(PNG).exists(), "{quem}");
    }
}

/// F5/CTO-1: um bot sai lá e outro aprendeu algo lá. A memória nova não é passada para trás.
#[test]
fn memoria_nova_do_outro_nao_e_sobrescrita_quando_um_bot_sai() {
    let (mut mac, mut win, mut nuvem) = (Pc::novo("bot-memoria"), Pc::novo("bot-memoria-w"), Nuvem::default());
    for id in ["a1", "b1", "c1", "d1"] {
        bot_cheio(&mac, id);
    }
    for i in 0..9 {
        mac.poe(&format!("notas/n{i}.md"), "# x\n");
    }
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    win.poe("bots/a1/memoria.md", "lembra\naprendido no windows\n");
    fs::remove_dir_all(win.base.join("bots/b1")).unwrap();
    win.sincronizar(&mut nuvem, None);

    let p = mac.sincronizar(&mut nuvem, None);
    assert_eq!(p, None, "sem pergunta: é um bot de quatro");
    assert!(mac.le("bots/a1/memoria.md").contains("aprendido no windows"));
    assert!(!mac.base.join("bots/b1").exists());
    // A memória do a1 continua a nova nos dois lados, e o b1 não volta.
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    assert!(win.le("bots/a1/memoria.md").contains("aprendido no windows"));
    assert!(nuvem.0.keys().all(|k| !k.starts_with("bots/b1/")), "{:?}", nuvem.0.keys().collect::<Vec<_>>());
}

#[test]
fn com_pergunta_de_pe_nenhuma_imagem_e_gravada_aqui() {
    let (mut mac, mut win, mut nuvem) = (Pc::novo("mac-pergunta-img"), Pc::novo("win-pergunta-img"), Nuvem::default());
    let nomes: Vec<String> = (0..4).map(|i| format!("notas/n{i}.md")).collect();
    for n in &nomes {
        mac.poe(n, "# x\n");
    }
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);
    // No Windows entra um cartão com imagem; e saem três notas, o bastante para a pergunta aparecer no Mac.
    let png = bytes_de_png(40_000);
    imagem(&win.base, PNG, &png);
    win.poe("kanban.json", &quadro(&[cartao(&win.base, "a", true)]));
    for n in &nomes[..3] {
        win.tira(n);
    }
    win.sincronizar(&mut nuvem, None);

    let p = mac.sincronizar(&mut nuvem, None).expect("devia perguntar");
    assert!(nomes.iter().all(|n| mac.base.join(n).exists()), "antes da resposta nada sai");
    assert!(!mac.base.join(PNG).exists(), "nem a imagem é gravada antes da resposta");

    // Respondida a pergunta, a imagem chega inteira.
    assert_eq!(mac.sincronizar(&mut nuvem, Some(Resposta { chave: p.chave, manter: false })), None);
    assert_eq!(fs::read(mac.base.join(PNG)).unwrap(), png);
}

#[test]
fn imagem_recusada_pela_conta_nao_segura_o_texto() {
    let (mut mac, mut win, mut nuvem) = (Pc::novo("mac-img-ruim"), Pc::novo("win-img-ruim"), Nuvem::default());
    let png = bytes_de_png(40_000);
    imagem(&mac.base, PNG, &png);
    mac.poe("kanban.json", &quadro(&[cartao(&mac.base, "a", true)]));
    mac.poe("notas/reuniao.md", "# Reunião\n\ncombinado\n");
    // A conta recusa esta imagem: o envio dela cai.
    nuvem.1 = Some(PNG.to_string());
    assert_eq!(mac.sincronizar(&mut nuvem, None), None);

    // O texto não esperou pela imagem: ele já está na conta e chega ao outro computador.
    assert!(nuvem.0.contains_key("notas/reuniao.md") && nuvem.0.contains_key("kanban.json"));
    assert!(nuvem.0.keys().all(|k| !k.contains(".png.")), "{:?}", nuvem.0.keys().collect::<Vec<_>>());
    assert_eq!(win.sincronizar(&mut nuvem, None), None);
    assert_eq!(win.le("notas/reuniao.md"), "# Reunião\n\ncombinado\n");
    assert!(!win.base.join(PNG).exists(), "a imagem ainda não está na conta");

    // Com a conta aceitando, a imagem que ficou pendente sobe sozinha na próxima sincronização.
    nuvem.1 = None;
    assert_eq!(mac.sincronizar(&mut nuvem, None), None);
    assert!(nuvem.0.contains_key("anexos-kanban/1-0-print.png.1de1"), "{:?}", nuvem.0.keys().collect::<Vec<_>>());
    assert_eq!(win.sincronizar(&mut nuvem, None), None);
    assert_eq!(fs::read(win.base.join(PNG)).unwrap(), png);
}

#[test]
fn imagem_posta_no_mesmo_cartao_nos_dois_computadores_nao_some() {
    let (mut mac, mut win, mut nuvem) = (Pc::novo("mac-2-fotos"), Pc::novo("win-2-fotos"), Nuvem::default());
    let caminho = |base: &Path, nome: &str| crate::platform::shown(&base.join(nome)).replace('\\', r"\\");
    let com = |base: &Path, fotos: &[&str]| {
        let lista: Vec<String> = fotos.iter().map(|n| format!(r#""{}""#, caminho(base, n))).collect();
        quadro(&[format!(r#"{{"id":"a","title":"Tarefa a","column":"todo","archived":false,"anexos":[{}]}}"#, lista.join(","))])
    };
    let anexos_de = |pc: &Pc| -> Vec<String> {
        let v: serde_json::Value = serde_json::from_str(&pc.le("kanban.json")).unwrap();
        v["cards"][0]["anexos"].as_array().unwrap().iter().filter_map(|x| x.as_str().map(String::from)).collect()
    };

    mac.poe("kanban.json", &com(&mac.base, &[]));
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);

    // Cada um anexa a sua imagem à mesma tarefa, sem ver o outro.
    let (do_mac, do_win) = ("anexos-kanban/1-0-do-mac.png", "anexos-kanban/1-1-do-windows.png");
    let (bytes_mac, bytes_win) = (bytes_de_png(20_000), bytes_de_png(30_000));
    imagem(&mac.base, do_mac, &bytes_mac);
    mac.poe("kanban.json", &com(&mac.base, &[do_mac]));
    imagem(&win.base, do_win, &bytes_win);
    win.poe("kanban.json", &com(&win.base, &[do_win]));

    win.sincronizar(&mut nuvem, None);
    mac.sincronizar(&mut nuvem, None);
    win.sincronizar(&mut nuvem, None);

    // As duas continuam no cartão, nos dois computadores, com o caminho de cada um.
    for pc in [&mac, &win] {
        let esperado: Vec<String> = [do_mac, do_win].iter().map(|n| caminho(&pc.base, n)).collect();
        assert_eq!(anexos_de(pc), esperado, "{}", pc.le("kanban.json"));
    }
    assert_eq!(fs::read(mac.base.join(do_win)).unwrap(), bytes_win);
    assert_eq!(fs::read(win.base.join(do_mac)).unwrap(), bytes_mac);
}
