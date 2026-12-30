//! Filtro que tira senhas de um texto antes de ele chegar ao modelo, à tela ou ao histórico.
//! Pega o valor e as formas comuns dele. Não pega uma transformação inventada na hora.
//!
//! Ainda não está ligado: onde ele entra depende da decisão D1 da spec 013.
#![cfg_attr(not(test), allow(dead_code))]

use base64::Engine;
use base64::engine::general_purpose::{STANDARD_NO_PAD, URL_SAFE_NO_PAD};

fn hexa(valor: &str) -> String {
    valor.bytes().map(|b| format!("{b:02x}")).collect()
}

/// Como num endereço: `postgres://usuario:se%40nha@host`.
fn no_endereco(valor: &str) -> String {
    valor
        .bytes()
        .map(|b| if b.is_ascii_alphanumeric() || b"-._~".contains(&b) { char::from(b).to_string() } else { format!("%{b:02X}") })
        .collect()
}

/// O valor e as formas em que ele costuma aparecer.
fn formas(valor: &str) -> Vec<String> {
    let json = serde_json::Value::from(valor).to_string();
    let endereco = no_endereco(valor);
    let hexa = hexa(valor);
    let mut todas = vec![valor.to_string(), json[1..json.len() - 1].to_string(), endereco.to_lowercase(), endereco, hexa.to_uppercase(), hexa];
    for base in [STANDARD_NO_PAD.encode(valor), URL_SAFE_NO_PAD.encode(valor)] {
        // Com o `=` do fim primeiro, para ele não sobrar solto.
        let sobra = (4 - base.len() % 4) % 4;
        todas.push(format!("{base}{}", "=".repeat(sobra)));
        todas.push(base);
    }
    todas
}

/// Troca cada senha por `«NOME oculta»`. `senhas` são pares de nome e valor.
pub fn mascarar(texto: &str, senhas: &[(&str, &str)]) -> String {
    let mut trocas: Vec<(String, &str)> = senhas.iter().filter(|(_, v)| !v.is_empty()).flat_map(|&(nome, valor)| formas(valor).into_iter().map(move |f| (f, nome))).collect();
    // A maior primeiro: uma senha que contém outra não pode sair pela metade.
    trocas.sort_by_key(|(forma, _)| std::cmp::Reverse(forma.len()));
    trocas.iter().fold(texto.to_string(), |t, (forma, nome)| t.replace(forma.as_str(), &format!("«{nome} oculta»")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::engine::general_purpose::STANDARD;

    // Valor inventado, com o que muda de forma num endereço e num JSON.
    const VALOR: &str = "inventada@\"1\\ ç";

    #[test]
    fn tira_o_valor_e_as_formas_comuns() {
        let formas = [
            VALOR.to_string(),
            STANDARD.encode(VALOR),
            hexa(VALOR),
            hexa(VALOR).to_uppercase(),
            no_endereco(VALOR),
            serde_json::Value::from(VALOR).to_string(),
        ];
        for forma in formas {
            let limpo = mascarar(&format!("erro: {forma} fim"), &[("SENHA_DE_EXEMPLO", VALOR)]);
            assert!(limpo.contains("«SENHA_DE_EXEMPLO oculta»") && !limpo.contains(&forma), "{forma} -> {limpo}");
            assert!(!limpo.contains('='), "{limpo}");
        }
    }

    #[test]
    fn a_maior_sai_inteira_e_o_resto_fica() {
        let senhas = [("CURTA", "abcd"), ("LONGA", "abcd-efgh")];
        assert_eq!(mascarar("x abcd-efgh y abcd z", &senhas), "x «LONGA oculta» y «CURTA oculta» z");
        assert_eq!(mascarar("nada aqui", &senhas), "nada aqui");
        assert_eq!(mascarar("texto", &[("VAZIA", "")]), "texto");
    }
}
