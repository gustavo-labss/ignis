//! O passo do meio da sincronização: junta o que veio da nuvem com o que está no disco, sem rede.
//! Antes de gravar qualquer coisa que tire itens daqui, pergunta e guarda uma cópia.

use super::juntar::{juntar, Arquivos};
use super::saidas::{self, Pergunta};
use super::{copias, dados};
use crate::platform;
use serde::Deserialize;
use std::collections::BTreeMap;
use std::path::Path;

/// O que o usuário decidiu sobre a lista de itens que sairiam daqui.
#[derive(Deserialize)]
pub struct Resposta {
    pub chave: String,
    /// Fica tudo e volta para a conta. Falso: pode tirar.
    pub manter: bool,
}

pub struct Passo {
    pub mudou: Vec<String>,
    /// O que a nuvem tem e o que ela deve passar a ter.
    pub la: Arquivos,
    pub depois: Arquivos,
    /// A versão comum a guardar: é `depois`, mas o que ficou de fora continua com a de antes.
    pub comum: Arquivos,
    pub avisos: Vec<String>,
    /// Preferências que vieram diferentes.
    pub prefs: BTreeMap<String, String>,
    /// Com uma pergunta, nada foi gravado aqui e nada deve ser enviado.
    pub tirar: Option<Pergunta>,
}

/// Junta e grava. `feitos` recebe cada aviso assim que o que ele conta já está no disco: se a junção parar no
/// meio, quem chamou ainda tem o que dizer sobre o que foi mexido antes da parada.
pub fn juntar_no_disco(
    base: &Path,
    conta: &str,
    mut comum: Arquivos,
    retrato: dados::Retrato,
    mut la: Arquivos,
    resposta: Option<&Resposta>,
    feitos: &mut Vec<String>,
) -> Result<Passo, String> {
    let dados::Retrato { arquivos: mut daqui, mut de_fora, mut quebrados } = retrato;
    let velha = comum.clone();
    let boa = |a: &Arquivos, n: &String| a.get(n).filter(|t| !super::ilegivel::quebrado(n, t)).cloned();
    // Sem o `bot.md`, o bot inteiro fica como está nos dois lados. Só ele de fora pareceria bot excluído, e a
    // memória e a conversa sairiam dos dois computadores. Com um bom na conta, ele volta e o bot segue.
    let volta = |n: &String| quebrados.contains(n) && la.contains_key(n) && (boa(&la, n).is_some() || boa(&velha, n).is_some());
    let parados: Vec<String> = de_fora.iter().chain(&quebrados).filter(|n| n.ends_with("/bot.md") && !volta(n)).map(|n| n.trim_end_matches("bot.md").to_string()).collect();
    let parado = |n: &String| parados.iter().any(|p| n.starts_with(p.as_str()));
    de_fora.extend(daqui.keys().chain(la.keys()).chain(velha.keys()).chain(&quebrados).filter(|n| parado(n)).cloned());
    daqui.retain(|n, _| !parado(n));
    let sem_bot_md: Vec<String> = quebrados.iter().filter(|n| parado(n) && n.ends_with("/bot.md")).cloned().collect();
    quebrados.retain(|n| !parado(n));
    // O que não dá para ler aqui fica como está nos dois lados.
    let mut intocados = Arquivos::new();
    for n in &de_fora {
        comum.remove(n);
        if let Some(t) = la.remove(n) {
            intocados.insert(n.clone(), t);
        }
    }
    // O JSON quebrado é outra coisa: aqui ele não conta e nunca sobe, e a última versão boa da conta
    // volta para cá. Deixá-lo "de fora" apagaria a mudança do outro computador depois do conserto.
    for n in &quebrados {
        comum.remove(n);
    }
    // E o mesmo vale para o JSON que a conta trouxe quebrado: vale a última versão boa, e a boa volta para lá
    // no envio, porque `la` continua com o que a nuvem tem de verdade.
    let mut vindo = la.clone();
    // O que a conta trouxe quebrado também fica guardado aqui, com aviso: a cópia é a única coisa que
    // sobra do que foi escrito no outro computador.
    for (n, t) in &la {
        if !super::ilegivel::quebrado(n, t) {
            continue;
        }
        match boa(&velha, n).or_else(|| boa(&daqui, n)) {
            Some(bom) => {
                dados::guardar_da_conta(base, n, t)?;
                // A cópia já está em "excluidos": o aviso dela vale mesmo que a junção pare logo adiante.
                feitos.push(format!("A conta trouxe {n} ilegível. Guardei o que veio em \"excluidos\" e mandei de volta a última versão boa deste computador."));
                vindo.insert(n.clone(), bom);
            }
            // Sem versão boa em lugar nenhum: fica como está nos dois lados.
            None => {
                vindo.remove(n);
                comum.remove(n);
                intocados.insert(n.clone(), t.clone());
            }
        }
    }
    let la_boa = vindo;
    super::proteger(&mut comum, &daqui);
    let mut junto = juntar(&comum, &daqui, &la_boa, &platform::computador());

    // A nuvem pode ter voltado com menos do que tinha: nada sai daqui sem o usuário ver a lista.
    let mut saem = saidas::o_que_sai(&daqui, &junto.arquivos);
    let pergunta = saidas::pergunta(&saem);
    match resposta.filter(|r| r.chave == pergunta.chave) {
        Some(r) if r.manter => {
            saidas::manter(&mut comum, &saem);
            junto = juntar(&comum, &daqui, &la_boa, &platform::computador());
            saem = saidas::o_que_sai(&daqui, &junto.arquivos);
        }
        Some(_) => {}
        None if saidas::muitas(&saem, &daqui) => {
            let vazio = Passo { comum: Arquivos::new(), mudou: Vec::new(), la, depois: Arquivos::new(), avisos: Vec::new(), prefs: BTreeMap::new(), tirar: Some(pergunta) };
            return Ok(vazio);
        }
        None => {}
    }

    if !saem.is_empty() {
        copias::antes_de_tirar(base, conta, &daqui)?;
    }
    if junto.arquivos != daqui {
        copias::do_dia(base, conta, &daqui)?;
    }
    let (mudou, do_disco) = dados::aplicar(base, &daqui, &junto.arquivos)?;
    let prefs = junto
        .arquivos
        .iter()
        .filter(|(k, v)| daqui.get(*k) != Some(*v))
        .filter_map(|(k, v)| Some((k.strip_prefix("preferencias/")?.trim_end_matches(".json").to_string(), v.clone())))
        .collect();
    feitos.append(&mut junto.avisos);
    feitos.extend(do_disco);
    feitos.extend(
        quebrados
            .iter()
            .filter(|n| mudou.contains(n))
            .map(|n| format!("Não consegui ler {n} neste computador. Guardei o arquivo em \"excluidos\" e trouxe a última versão boa da conta.")),
    );
    // Quebrado aqui e sem versão boa na conta: ninguém tem o que trazer de volta, e nada sobe por cima.
    feitos.extend(
        quebrados
            .iter()
            .filter(|n| !la_boa.contains_key(*n))
            .map(|n| format!("Não consegui ler {n} neste computador, e a conta não tem uma versão boa dele. Ele ficou como está e não foi enviado.")),
    );
    feitos.extend(sem_bot_md.iter().map(|n| format!("Não consegui ler {n} neste computador, e a conta não tem uma versão boa dele. O bot ficou como está e não foi enviado.")));
    let avisos = feitos.clone();
    let mut depois = junto.arquivos;
    // O que ficou de fora sobe como está lá, mas a versão comum fica a de antes: com a de lá, o conserto daqui
    // pareceria a única mudança e passaria por cima do que o outro computador fez.
    let mut comum = depois.clone();
    comum.extend(de_fora.iter().chain(&quebrados).chain(intocados.keys()).filter(|n| !depois.contains_key(*n)).filter_map(|n| Some((n.clone(), velha.get(n)?.clone()))));
    depois.extend(intocados.clone());
    la.extend(intocados);
    Ok(Passo { mudou, la, depois, comum, avisos, prefs, tirar: None })
}
