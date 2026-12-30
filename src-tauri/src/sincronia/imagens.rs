//! As imagens anexadas: às tarefas do Kanban (`anexos-kanban/`) e às mensagens dos bots (`bots/<id>/anexos/`).
//! Elas não são texto, então vão para a conta em pedaços de base64, porque um documento da nuvem tem no máximo 1 MB.
//! Uma imagem nunca muda (o nome já vem com a hora e um número) e a sincronização nunca apaga imagem.
//!
//! No índice da nuvem cada pedaço é `<pasta>/<nome>.<i>de<n>`. Uma versão mais antiga do IGNIS não conhece esse
//! nome: ela o deixa como está no índice e nada se perde.
//!
//! O caminho que o cartão e a conversa guardam é o deste computador. Aqui ele vai e volta: para a conta vai só
//! `<pasta>/<nome>`, e cada computador completa com a pasta dele.

use super::juntar::Arquivos;
use crate::{bot::bot_dir, platform, safe_token};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};

/// Imagens das tarefas, ao lado do kanban.json.
pub const KANBAN: &str = "anexos-kanban";
/// Letras de base64 por pedaço.
const PEDACO: usize = 900_000;
/// O mesmo limite de anexos.rs: acima disto a imagem não vai, e o usuário fica sabendo.
pub const MAX_BYTES: u64 = 5 * 1024 * 1024;
const TIPOS: [&str; 5] = ["png", "jpg", "jpeg", "gif", "webp"];

/// A pasta de imagens de um arquivo que viaja, quando ele tem uma.
pub fn pasta_de(arquivo: &str) -> Option<String> {
    match arquivo {
        "kanban.json" => Some(KANBAN.to_string()),
        n => n.strip_suffix("/historico.json").map(|bot| format!("{bot}/anexos")),
    }
}

fn nome_serve(nome: &str) -> bool {
    let tipo = nome.rsplit_once('.').map(|(_, e)| e).unwrap_or_default();
    safe_token(nome, 80) && !nome.starts_with('.') && TIPOS.iter().any(|t| tipo.eq_ignore_ascii_case(t))
}

/// Uma pasta de imagens que este IGNIS conhece.
fn pasta_serve(pasta: &str) -> bool {
    match pasta.split('/').collect::<Vec<_>>()[..] {
        [KANBAN] => true,
        ["bots", id, "anexos"] => bot_dir(Path::new(""), id).is_ok(),
        _ => false,
    }
}

/// `anexos-kanban/foto.png` ou `bots/b1/anexos/foto.png`, e nada mais.
fn anexo_serve(caminho: &str) -> bool {
    caminho.rsplit_once('/').is_some_and(|(pasta, nome)| pasta_serve(pasta) && nome_serve(nome))
}

/// O nome de imagem que começa aqui, se houver um.
fn nome_em(resto: &str) -> Option<&str> {
    let corrido = &resto[..resto.find(|c: char| !(c.is_ascii_alphanumeric() || "-._".contains(c))).unwrap_or(resto.len())];
    // O nome acaba na primeira extensão de imagem: `foto.png.tmp` é `foto.png`.
    let fim = corrido.match_indices('.').find_map(|(i, _)| {
        let depois = &corrido[i + 1..];
        let tipo = &depois[..depois.find('.').unwrap_or(depois.len())];
        TIPOS.iter().any(|t| tipo.eq_ignore_ascii_case(t)).then_some(i + 1 + tipo.len())
    })?;
    Some(&corrido[..fim]).filter(|n| nome_serve(n))
}

/// Um texto como ele aparece dentro do JSON, sem as aspas.
fn escapado(texto: &str) -> String {
    let json = Value::String(texto.to_string()).to_string();
    json[1..json.len() - 1].to_string()
}

/// A pasta aparece no meio de um caminho maior (`/Users/outra pessoa/.../anexos-kanban/`, gravado por
/// outro computador ou por uma versão antiga): não é a pasta daqui, e esse caminho fica como está.
fn dentro_de_caminho(antes: &str) -> bool {
    antes.ends_with('/') || antes.ends_with('\\')
}

/// Troca o começo do caminho de cada imagem citada. O resto do arquivo fica como está.
fn trocar(texto: &str, de: &str, para: &str) -> String {
    if de == para || !texto.contains(de) {
        return texto.to_string();
    }
    let mut out = String::with_capacity(texto.len());
    let mut resto = texto;
    while let Some(i) = resto.find(de) {
        out.push_str(&resto[..i]);
        resto = &resto[i + de.len()..];
        out.push_str(if !dentro_de_caminho(&out) && nome_em(resto).is_some() { para } else { de });
    }
    out.push_str(resto);
    out
}

/// A pasta das imagens como o cartão e a conversa a escrevem neste computador.
fn pasta_daqui(base: &Path, pasta: &str) -> String {
    escapado(&format!("{}/", platform::shown(&platform::plain(&base.join(pasta)))))
}

/// O arquivo como vai para a conta: sem a pasta deste computador nos caminhos.
pub fn portatil(base: &Path, arquivo: &str, texto: &str) -> String {
    match pasta_de(arquivo) {
        Some(p) => trocar(texto, &pasta_daqui(base, &p), &format!("{p}/")),
        None => texto.to_string(),
    }
}

/// O arquivo como fica aqui: o caminho completo, que os agentes abrem.
pub fn local(base: &Path, arquivo: &str, texto: &str) -> String {
    match pasta_de(arquivo) {
        Some(p) => trocar(texto, &format!("{p}/"), &pasta_daqui(base, &p)),
        None => texto.to_string(),
    }
}

/// As imagens que os arquivos (já no formato da conta) citam.
pub fn citadas(arquivos: &Arquivos) -> BTreeSet<String> {
    let mut out = BTreeSet::new();
    for (arquivo, texto) in arquivos {
        let Some(pasta) = pasta_de(arquivo).filter(|p| pasta_serve(p)) else { continue };
        let marca = format!("{pasta}/");
        for (i, _) in texto.match_indices(marca.as_str()) {
            if dentro_de_caminho(&texto[..i]) {
                continue;
            }
            if let Some(n) = nome_em(&texto[i + marca.len()..]) {
                out.insert(format!("{marca}{n}"));
            }
        }
    }
    out
}

/// Imagens que estão inteiras na nuvem, com o nome de cada pedaço na ordem.
pub fn na_nuvem(indice: &BTreeMap<String, String>) -> BTreeMap<String, Vec<String>> {
    let mut achados: BTreeMap<String, (usize, BTreeMap<usize, String>)> = BTreeMap::new();
    for chave in indice.keys() {
        let Some((caminho, parte)) = chave.rsplit_once('.') else { continue };
        let Some((i, n)) = parte.split_once("de").and_then(|(i, n)| Some((i.parse::<usize>().ok()?, n.parse::<usize>().ok()?))) else { continue };
        if anexo_serve(caminho) && i >= 1 && i <= n {
            achados.entry(caminho.to_string()).or_insert((n, BTreeMap::new())).1.insert(i, chave.clone());
        }
    }
    // Um envio interrompido deixa pedaços soltos: eles não contam, e a imagem sobe de novo.
    achados.into_iter().filter(|(_, (n, p))| p.len() == *n).map(|(nome, (_, p))| (nome, p.into_values().collect())).collect()
}

fn arquivo(base: &Path, nome: &str) -> PathBuf {
    nome.split('/').fold(base.to_path_buf(), |p, parte| p.join(parte))
}

/// Tamanho da imagem, se ela existe aqui.
fn tamanho(base: &Path, nome: &str) -> Option<u64> {
    fs::metadata(arquivo(base, nome)).ok().filter(std::fs::Metadata::is_file).map(|m| m.len())
}

/// Imagens citadas que existem aqui, cabem e ainda não estão na conta.
pub fn falta_subir<'a>(base: &Path, citadas: &BTreeSet<String>, na_conta: impl IntoIterator<Item = &'a String>) -> Vec<String> {
    let ja: BTreeSet<&String> = na_conta.into_iter().collect();
    citadas.iter().filter(|n| !ja.contains(*n) && tamanho(base, n).is_some_and(|t| t <= MAX_BYTES)).cloned().collect()
}

/// Imagens citadas que existem aqui e passam do limite: elas ficam, mas o usuário precisa saber.
pub fn grandes(base: &Path, citadas: &BTreeSet<String>) -> Vec<String> {
    citadas.iter().filter(|n| tamanho(base, n).is_some_and(|t| t > MAX_BYTES)).cloned().collect()
}

/// O que vai ser enviado: os textos e, junto, os pedaços das imagens que faltam na nuvem.
pub fn com_pedacos(base: &Path, depois: &Arquivos, indice: &BTreeMap<String, String>) -> Result<Arquivos, String> {
    let mut para = depois.clone();
    for nome in falta_subir(base, &citadas(depois), na_nuvem(indice).keys()) {
        let bytes = fs::read(arquivo(base, &nome)).map_err(|e| format!("Não consegui ler a imagem {nome}: {e}"))?;
        let texto = STANDARD.encode(bytes);
        let n = texto.len().div_ceil(PEDACO).max(1);
        for (i, pedaco) in texto.as_bytes().chunks(PEDACO).enumerate() {
            para.insert(format!("{nome}.{}de{n}", i + 1), String::from_utf8_lossy(pedaco).into_owned());
        }
    }
    Ok(para)
}

/// Baixa as imagens citadas que faltam aqui. Um pedaço que não chegou não vira arquivo pela metade.
pub fn trazer(base: &Path, citadas: &BTreeSet<String>, indice: &BTreeMap<String, String>, baixar: impl Fn(&[&String]) -> Result<Arquivos, String>) -> Result<(), String> {
    let la = na_nuvem(indice);
    for nome in citadas {
        let destino = arquivo(base, nome);
        let Some(pedacos) = la.get(nome).filter(|_| !destino.exists()) else { continue };
        let conteudo = baixar(&pedacos.iter().collect::<Vec<_>>())?;
        let texto: String = pedacos.iter().filter_map(|p| conteudo.get(p)).map(String::as_str).collect();
        let Ok(bytes) = STANDARD.decode(texto) else { continue };
        let erro = |e: std::io::Error| format!("Não consegui guardar a imagem {nome}: {e}");
        let pasta = destino.parent().ok_or("Caminho inválido")?;
        fs::create_dir_all(pasta).map_err(erro)?;
        let tmp = pasta.join(format!("{}.tmp", std::process::id()));
        fs::write(&tmp, bytes).and_then(|()| fs::rename(&tmp, &destino)).map_err(erro)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn arqs(pares: &[(&str, &str)]) -> Arquivos {
        pares.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect()
    }

    #[test]
    fn caminho_vai_sem_a_pasta_e_volta_com_a_daqui() {
        let base = Path::new("/dados do José");
        let cheio = format!("{}/anexos-kanban/1-0-foto.png", platform::shown(base));
        let quadro = format!(r#"{{"cards":[{{"id":"a","description":"ver {cheio}","anexos":["{cheio}"]}}]}}"#);
        let fora = portatil(base, "kanban.json", &quadro);
        assert!(fora.contains(r#""anexos":["anexos-kanban/1-0-foto.png"]"#), "{fora}");
        // O caminho citado no texto também viaja: no outro computador ele abre.
        assert!(fora.contains("ver anexos-kanban/1-0-foto.png"), "{fora}");
        assert_eq!(local(base, "kanban.json", &fora), quadro);
        assert_eq!(citadas(&arqs(&[("kanban.json", &fora)])).into_iter().collect::<Vec<_>>(), ["anexos-kanban/1-0-foto.png"]);
    }

    #[test]
    fn anexo_de_bot_tambem_viaja() {
        let base = Path::new("/casa");
        let cheio = "/casa/bots/b1/anexos/1-0-tela.png";
        let conversa = format!(r#"[{{"pedido":"olhe\nImagens:\n{cheio}\n"}}]"#);
        let fora = portatil(base, "bots/b1/historico.json", &conversa);
        assert!(fora.contains(r"bots/b1/anexos/1-0-tela.png\n"), "{fora}");
        assert_eq!(local(base, "bots/b1/historico.json", &fora), conversa);
        assert_eq!(citadas(&arqs(&[("bots/b1/historico.json", &fora)])).len(), 1);
        // Um arquivo sem pasta de imagens fica igual.
        assert_eq!(portatil(base, "notas/a.md", cheio), cheio);
    }

    #[test]
    fn so_nome_de_imagem_e_trocado() {
        let base = Path::new("/casa");
        let texto = r#"{"a":"/casa/anexos-kanban/","b":"/casa/anexos-kanban/x.exe","c":"/casa/anexos-kanban/../fora.png","d":"/casa/anexos-kanban/1-0-a.png.tmp"}"#;
        let fora = portatil(base, "kanban.json", texto);
        assert!(fora.contains(r#""a":"/casa/anexos-kanban/""#) && fora.contains("x.exe") && fora.contains("../fora.png"), "{fora}");
        // O nome acaba na extensão da imagem; o resto do texto continua.
        assert!(fora.contains(r#""d":"anexos-kanban/1-0-a.png.tmp""#), "{fora}");
        assert_eq!(citadas(&arqs(&[("kanban.json", &fora)])).into_iter().collect::<Vec<_>>(), ["anexos-kanban/1-0-a.png"]);
    }

    #[test]
    fn caminho_de_outro_computador_fica_como_esta() {
        let base = Path::new("/casa");
        // Um cartão antigo, gravado por outro computador, com o caminho completo de lá.
        let de_la = "/Users/pessoa/.config/ignis/anexos-kanban/9-0-antiga.png";
        let quadro = format!(r#"{{"cards":[{{"id":"velho","anexos":["{de_la}"]}}]}}"#);
        assert_eq!(local(base, "kanban.json", &quadro), quadro);
        assert_eq!(portatil(base, "kanban.json", &quadro), quadro);
        // E nem entra na conta como imagem daqui: a pasta não é a deste computador.
        assert!(citadas(&arqs(&[("kanban.json", &quadro)])).is_empty());
    }

    #[test]
    fn so_conta_imagem_com_todos_os_pedacos() {
        let indice: BTreeMap<String, String> = [
            "anexos-kanban/a.png.1de2",
            "anexos-kanban/a.png.2de2",
            "anexos-kanban/b.png.1de2",
            "bots/b1/anexos/c.png.1de1",
            "bots/../anexos/d.png.1de1",
            "notas/x.md",
        ]
        .map(|k| (k.to_string(), String::new()))
        .into();
        let la = na_nuvem(&indice);
        assert_eq!(la.keys().collect::<Vec<_>>(), ["anexos-kanban/a.png", "bots/b1/anexos/c.png"]);
        assert_eq!(la["anexos-kanban/a.png"], ["anexos-kanban/a.png.1de2", "anexos-kanban/a.png.2de2"]);
    }

    #[test]
    fn imagem_grande_demais_nao_sobe_e_e_avisada() {
        let base = std::env::temp_dir().join(format!("ignis-imagens-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(base.join(KANBAN)).unwrap();
        fs::write(base.join(KANBAN).join("1-0-ok.png"), b"x").unwrap();
        fs::write(base.join(KANBAN).join("1-1-enorme.png"), vec![0u8; MAX_BYTES as usize + 1]).unwrap();
        let citadas: BTreeSet<String> = ["anexos-kanban/1-0-ok.png", "anexos-kanban/1-1-enorme.png", "anexos-kanban/1-2-sumida.png"].iter().map(|s| (*s).to_string()).collect();
        assert_eq!(falta_subir(&base, &citadas, &[]), ["anexos-kanban/1-0-ok.png"]);
        assert_eq!(grandes(&base, &citadas), ["anexos-kanban/1-1-enorme.png"]);
        // A que já está na conta não sobe de novo.
        assert!(falta_subir(&base, &citadas, [&"anexos-kanban/1-0-ok.png".to_string()]).is_empty());
        let _ = fs::remove_dir_all(&base);
    }
}
