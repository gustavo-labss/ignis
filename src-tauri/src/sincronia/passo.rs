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
    pub avisos: Vec<String>,
    /// Preferências que vieram diferentes.
    pub prefs: BTreeMap<String, String>,
    /// Com uma pergunta, nada foi gravado aqui e nada deve ser enviado.
    pub tirar: Option<Pergunta>,
}

pub fn juntar_no_disco(base: &Path, conta: &str, mut comum: Arquivos, retrato: dados::Retrato, mut la: Arquivos, resposta: Option<&Resposta>) -> Result<Passo, String> {
    let dados::Retrato { arquivos: daqui, de_fora, quebrados } = retrato;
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
    for (n, t) in &la {
        if !super::ilegivel::quebrado(n, t) {
            continue;
        }
        match comum.get(n).or_else(|| daqui.get(n)).cloned() {
            Some(bom) => drop(vindo.insert(n.clone(), bom)),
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
            let vazio = Passo { mudou: Vec::new(), la, depois: Arquivos::new(), avisos: Vec::new(), prefs: BTreeMap::new(), tirar: Some(pergunta) };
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
    let mudou = dados::aplicar(base, &daqui, &junto.arquivos)?;
    let prefs = junto
        .arquivos
        .iter()
        .filter(|(k, v)| daqui.get(*k) != Some(*v))
        .filter_map(|(k, v)| Some((k.strip_prefix("preferencias/")?.trim_end_matches(".json").to_string(), v.clone())))
        .collect();
    let mut avisos = junto.avisos;
    avisos.extend(
        quebrados
            .iter()
            .filter(|n| mudou.contains(n))
            .map(|n| format!("Não consegui ler {n} neste computador. Guardei o arquivo em \"excluidos\" e trouxe a última versão boa da conta.")),
    );
    // Quebrado aqui e sem versão boa na conta: ninguém tem o que trazer de volta, e nada sobe por cima.
    avisos.extend(
        quebrados
            .iter()
            .filter(|n| !la_boa.contains_key(*n))
            .map(|n| format!("Não consegui ler {n} neste computador, e a conta não tem uma versão boa dele. Ele ficou como está e não foi enviado.")),
    );
    let mut depois = junto.arquivos;
    depois.extend(intocados.clone());
    la.extend(intocados);
    Ok(Passo { mudou, la, depois, avisos, prefs, tirar: None })
}
