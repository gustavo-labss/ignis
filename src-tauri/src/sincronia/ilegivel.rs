//! Um lugar só para dizer se um JSON que a sincronização carrega está quebrado. A junção do Kanban
//! (marcas dos cartões) usa a mesma função, para os dois lados pensarem igual.
//!
//! Quebrado é mais do que "não abre": um arquivo que abre mas tem outra cara (um `null`, uma lista
//! onde cabe um objeto, um quadro sem a lista de cartões) some da tela do mesmo jeito. O lado que
//! não dá para ler não conta na junção, e o que está aqui nunca sobe por cima da versão boa da conta.

use serde_json::Value;

/// A cara que cada arquivo precisa ter para a tela conseguir abri-lo.
enum Cara {
    /// Uma lista.
    Lista,
    /// Uma lista em que todo item tem `id` em texto: é o que `perfis.rs` exige.
    ComIds,
    /// Um objeto. Vazio vale: é o que sobra das barras quando só `aberta` estava guardada.
    Objeto,
    /// Um objeto com `itens` em forma de lista, como `quadros/modelo.ts` exige.
    ComItens,
    /// Um objeto com `cards` em forma de lista, como `board.ts` exige.
    ComCartoes,
    /// Um objeto com `dias` em forma de objeto, como `consumo.rs` grava.
    ComDias,
    /// Qualquer valor serve, menos nada.
    Qualquer,
}

fn cara(nome: &str) -> Cara {
    // As marcas têm regra própria em `dados.rs` e `juntar.rs` (`marcas_servem`); a cara é a mesma do quadro.
    match nome.rsplit('/').next().unwrap_or(nome) {
        "kanban.json" | "kanban-marcas.json" => Cara::ComCartoes,
        "perfis.json" => Cara::ComIds,
        "historico.json" => Cara::Lista,
        _ if nome.starts_with("quadros/") => Cara::ComItens,
        _ if nome.starts_with("consumo/") => Cara::ComDias,
        _ if nome.starts_with("preferencias/") => Cara::Objeto,
        _ => Cara::Qualquer,
    }
}

/// O arquivo é JSON e não dá para usar o que está escrito nele?
pub fn quebrado(nome: &str, texto: &str) -> bool {
    // Sem cabeçalho não é bot: a tela o abriria sem nome e sem função.
    if nome.ends_with("/bot.md") {
        return super::juntar::partes_do_bot(texto).0.is_empty();
    }
    if !nome.ends_with(".json") {
        return false;
    }
    let Ok(v) = serde_json::from_str::<Value>(texto) else {
        return true;
    };
    match cara(nome) {
        Cara::Lista => !v.is_array(),
        Cara::ComIds => !v.as_array().is_some_and(|l| l.iter().all(|p| p["id"].is_string())),
        Cara::Objeto => !v.is_object(),
        Cara::ComItens => !v["itens"].is_array(),
        Cara::ComCartoes => !v["cards"].is_array(),
        Cara::ComDias => !v["dias"].is_object(),
        Cara::Qualquer => v.is_null(),
    }
}

#[cfg(test)]
mod testes {
    use super::quebrado;

    #[test]
    fn so_o_json_e_conferido() {
        assert!(!quebrado("notas/a.md", "{"));
        assert!(!quebrado("bots/b1/memoria.md", "null"));
    }

    #[test]
    fn json_que_nao_abre_esta_quebrado() {
        assert!(quebrado("kanban.json", "{\"version\":1,\"cards\":[{"));
        assert!(quebrado("perfis.json", ""));
    }

    #[test]
    fn json_que_abre_com_a_cara_errada_tambem_esta_quebrado() {
        // O que a tela do Kanban precisa: um objeto com a lista de cartões.
        assert!(quebrado("kanban.json", "null"));
        assert!(quebrado("kanban.json", "[]"));
        assert!(quebrado("kanban.json", "{}"));
        assert!(quebrado("kanban.json", "{\"version\":1,\"cards\":{}}"));
        assert!(quebrado("kanban.json", "{\"version\":1,\"cards\":5}"));
        // Mas o que esta versão não conhece continua valendo: o quadro abre, e o campo novo fica.
        assert!(!quebrado("kanban.json", "{\"version\":9,\"cards\":[],\"do-futuro\":{\"x\":1}}"));
        assert!(quebrado("kanban.json", "{\"colunas\":[]}"), "a tela recusa um quadro sem `cards`");
        assert!(!quebrado("kanban.json", "{\"version\":1,\"cards\":[]}"));
        // A mesma cara vale para as marcas do Kanban.
        assert!(quebrado("kanban-marcas.json", "{}"));
        assert!(!quebrado("kanban-marcas.json", "{\"cards\":[]}"));
        // Listas e objetos trocados.
        assert!(quebrado("perfis.json", "{}"));
        assert!(!quebrado("perfis.json", "[]"));
        assert!(quebrado("bots/b1/historico.json", "{}"));
        assert!(!quebrado("bots/b1/historico.json", "[]"));
        assert!(quebrado("quadros/q1.json", "[]"));
        assert!(!quebrado("quadros/q1.json", "{\"itens\":[]}"));
        // O resto guarda o que a versão do IGNIS quiser, menos nada.
        assert!(quebrado("preferencias/tema.json", "null"));
        assert!(!quebrado("preferencias/barras.json", "{}"));
    }
}
