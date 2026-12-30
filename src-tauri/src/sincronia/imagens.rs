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
use crate::{anexos::formato, arquivos_md::safe_name, bot::bot_dir, platform, safe_token};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

/// Imagens das tarefas, ao lado do kanban.json.
pub const KANBAN: &str = "anexos-kanban";
/// Letras de base64 por pedaço.
const PEDACO: usize = 900_000;
/// O mesmo limite de anexos.rs: acima disto a imagem não vai, e o usuário fica sabendo.
pub const MAX_BYTES: u64 = 5 * 1024 * 1024;
/// Pedaços de uma imagem do tamanho máximo (base64 cresce 4 letras a cada 3 bytes). O que chega tem o mesmo
/// limite do que sai: assim nada que subiu daqui é recusado do outro lado.
const PEDACOS: usize = ((MAX_BYTES as usize).div_ceil(3) * 4).div_ceil(PEDACO);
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
    // `safe_name` recusa também os nomes reservados do Windows (CON, NUL, COM1): um deles, vindo da conta,
    // faria a gravação falhar lá e parar a sincronização inteira.
    safe_token(nome, 80) && safe_name(nome) && !nome.starts_with('.') && TIPOS.iter().any(|t| tipo.eq_ignore_ascii_case(t))
}

/// Uma pasta de imagens que este IGNIS conhece.
fn pasta_serve(pasta: &str) -> bool {
    match pasta.split('/').collect::<Vec<_>>()[..] {
        [KANBAN] => true,
        ["bots", id, "anexos"] => safe_name(id) && bot_dir(Path::new(""), id).is_ok(),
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
/// O `:` conta: `C:/Users/g/.config/ignis/anexos-kanban/` é um caminho do Windows mesmo quando o que vem
/// depois da letra do disco é igualzinho à pasta deste Mac.
fn dentro_de_caminho(antes: &str) -> bool {
    antes.ends_with(['/', '\\', ':'])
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

/// A mesma pasta nas formas em que ela pode estar escrita num arquivo daqui. No Windows o caminho também
/// aparece com `\` (de uma versão antiga ou de quem copiou o caminho do Explorador), e esse caminho é
/// deste computador do mesmo jeito: sem isto a imagem nunca sairia daqui para a conta.
fn pastas_daqui(base: &Path, pasta: &str) -> Vec<String> {
    let barra = pasta_daqui(base, pasta);
    let contra = escapado(&format!("{}/", platform::shown(&platform::plain(&base.join(pasta)))).replace('/', "\\"));
    if contra == barra { vec![barra] } else { vec![barra, contra] }
}

/// O arquivo como vai para a conta: sem a pasta deste computador nos caminhos.
pub fn portatil(base: &Path, arquivo: &str, texto: &str) -> String {
    match pasta_de(arquivo) {
        Some(p) => pastas_daqui(base, &p).iter().fold(texto.to_string(), |t, de| trocar(&t, de, &format!("{p}/"))),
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
        if anexo_serve(caminho) && i >= 1 && i <= n && n <= PEDACOS {
            achados.entry(caminho.to_string()).or_insert((n, BTreeMap::new())).1.insert(i, chave.clone());
        }
    }
    // Um envio interrompido deixa pedaços soltos: eles não contam, e a imagem sobe de novo.
    achados.into_iter().filter(|(_, (n, p))| p.len() == *n).map(|(nome, (_, p))| (nome, p.into_values().collect())).collect()
}

fn arquivo(base: &Path, nome: &str) -> PathBuf {
    nome.split('/').fold(base.to_path_buf(), |p, parte| p.join(parte))
}

/// O arquivo de uma imagem anexada, se ele está mesmo aqui dentro: um arquivo comum (ligação simbólica não
/// vale) numa pasta que, resolvida, continua dentro da pasta de dados. Senão, um nome de imagem apontaria
/// para um arquivo de fora, que iria para a conta sem o usuário saber.
fn anexo_aqui(base: &Path, nome: &str) -> Option<PathBuf> {
    let caminho = arquivo(base, nome);
    if !fs::symlink_metadata(&caminho).ok()?.is_file() {
        return None;
    }
    let pasta = fs::canonicalize(caminho.parent()?).ok()?;
    pasta.starts_with(fs::canonicalize(base).ok()?).then_some(caminho)
}

/// O começo do arquivo, que diz o formato de verdade. O nome acabar em `.png` não basta.
/// `Err`: o arquivo está aqui, mas nem abrir deu — e isso é diferente de não ser imagem.
fn e_imagem(caminho: &Path) -> Result<bool, std::io::Error> {
    let mut cabeca = Vec::new();
    fs::File::open(caminho)?.take(12).read_to_end(&mut cabeca)?;
    Ok(formato(&cabeca).is_some())
}

/// Tamanho da imagem, se ela existe aqui e é mesmo uma imagem.
fn tamanho(base: &Path, nome: &str) -> Option<u64> {
    let caminho = anexo_aqui(base, nome)?;
    let tamanho = fs::symlink_metadata(&caminho).ok()?.len();
    e_imagem(&caminho).unwrap_or(false).then_some(tamanho)
}

/// Imagens citadas que existem aqui, cabem e ainda não estão na conta.
pub fn falta_subir<'a>(base: &Path, citadas: &BTreeSet<String>, na_conta: impl IntoIterator<Item = &'a String>) -> Vec<String> {
    let ja: BTreeSet<&String> = na_conta.into_iter().collect();
    citadas.iter().filter(|n| !ja.contains(*n) && tamanho(base, n).is_some_and(|t| t <= MAX_BYTES)).cloned().collect()
}

/// Imagens citadas que estão aqui e não deram nem para abrir (sem permissão de leitura, disco com erro).
/// Elas não sobem, e sem aviso quem anexou nunca fica sabendo: no outro computador o cartão aparece com
/// "a imagem não está em lugar nenhum", que não é o motivo.
pub fn nao_deu_para_ler<'a>(base: &Path, citadas: &BTreeSet<String>, na_conta: impl IntoIterator<Item = &'a String>) -> Vec<String> {
    let ja: BTreeSet<&String> = na_conta.into_iter().collect();
    citadas
        .iter()
        .filter(|n| !ja.contains(*n))
        .filter_map(|n| {
            let erro = e_imagem(&anexo_aqui(base, n)?).err()?;
            Some(format!("Não consegui ler a imagem {n}: {erro} Ela continua neste computador e não foi para a conta."))
        })
        .collect()
}

/// Imagens citadas que existem aqui e passam do limite: elas ficam, mas o usuário precisa saber.
pub fn grandes(base: &Path, citadas: &BTreeSet<String>) -> Vec<String> {
    citadas.iter().filter(|n| tamanho(base, n).is_some_and(|t| t > MAX_BYTES)).cloned().collect()
}

/// Os pedaços de uma imagem, do jeito que ela vai para a conta. Uma de cada vez: nunca todas as imagens
/// juntas na memória. `None`: não está mais aqui, não é imagem ou não cabe — e aí não há o que enviar.
pub fn pedacos(base: &Path, nome: &str) -> Result<Option<Arquivos>, String> {
    let Some(caminho) = anexo_aqui(base, nome) else { return Ok(None) };
    let bytes = fs::read(caminho).map_err(|e| format!("Não consegui ler a imagem {nome}: {e}"))?;
    // Conferido de novo com o arquivo na mão: só vai para a conta o que é imagem e cabe no limite.
    if bytes.len() as u64 > MAX_BYTES || formato(&bytes).is_none() {
        return Ok(None);
    }
    let texto = STANDARD.encode(bytes);
    let n = texto.len().div_ceil(PEDACO).max(1);
    Ok(Some(texto.as_bytes().chunks(PEDACO).enumerate().map(|(i, p)| (format!("{nome}.{}de{n}", i + 1), String::from_utf8_lossy(p).into_owned())).collect()))
}

/// Guarda aqui uma imagem que veio da conta. Um pedaço que não chegou não vira arquivo pela metade.
fn guardar_imagem(destino: &Path, nome: &str, pedacos: &[String], conteudo: &Arquivos) -> Result<(), String> {
    let texto: String = pedacos.iter().filter_map(|p| conteudo.get(p)).map(String::as_str).collect();
    if texto.len() > PEDACOS * PEDACO {
        return Ok(());
    }
    let Ok(bytes) = STANDARD.decode(texto) else { return Ok(()) };
    // O que chega passa pelo mesmo limite do que sai, e precisa ser mesmo uma imagem.
    if bytes.len() as u64 > MAX_BYTES || formato(&bytes).is_none() {
        return Ok(());
    }
    let erro = |e: std::io::Error| format!("Não consegui guardar a imagem {nome}: {e}");
    let pasta = destino.parent().ok_or("Caminho inválido")?;
    fs::create_dir_all(pasta).map_err(erro)?;
    let tmp = pasta.join(format!("{}.tmp", std::process::id()));
    fs::write(&tmp, bytes).and_then(|()| fs::rename(&tmp, destino)).map_err(erro)
}

/// Baixa as imagens citadas que faltam aqui, uma por uma. A que não puder ser gravada vira aviso e fica
/// para a próxima vez: uma imagem com problema não segura o texto nem as outras imagens.
/// Erro de rede, esse sim, para a volta inteira: não é problema de uma imagem.
pub fn trazer(base: &Path, citadas: &BTreeSet<String>, indice: &BTreeMap<String, String>, baixar: impl Fn(&[&String]) -> Result<Arquivos, String>) -> Result<Vec<String>, String> {
    let la = na_nuvem(indice);
    let mut avisos = Vec::new();
    for nome in citadas {
        let destino = arquivo(base, nome);
        let Some(pedacos) = la.get(nome).filter(|_| !destino.exists()) else { continue };
        let conteudo = match baixar(&pedacos.iter().collect::<Vec<_>>()) {
            // Imagem nunca muda: se o conteúdo não bate com o índice, é ela que está estragada na conta.
            Err(e) if e == super::MUDOU => {
                avisos.push(format!("A imagem {nome} está incompleta na conta e não chegou aqui."));
                continue;
            }
            r => r?,
        };
        if let Err(e) = guardar_imagem(&destino, nome, pedacos, &conteudo) {
            avisos.push(e);
        }
    }
    Ok(avisos)
}

/// As imagens que os arquivos citam e que não estão aqui nem inteiras na conta. Quem recebe o cartão vê o
/// motivo em vez de um espaço vazio: a imagem que passa do limite não entra na conta e fica só no computador
/// onde ela foi anexada. Vale também para a imagem que ainda está subindo lá: aí o aviso some sozinho na
/// sincronização seguinte, quando ela chegar.
pub fn nao_chegaram(base: &Path, citadas: &BTreeSet<String>, indice: &BTreeMap<String, String>) -> Vec<String> {
    let la = na_nuvem(indice);
    let limite = MAX_BYTES / 1024 / 1024;
    citadas
        .iter()
        .filter(|n| !la.contains_key(*n) && !arquivo(base, n).exists())
        .map(|n| format!("A imagem {n} não está neste computador nem na conta. Se ela tiver mais de {limite} MB, ela fica só no computador onde foi anexada."))
        .collect()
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
    fn caminho_vai_e_volta_entre_windows_e_mac() {
        // Os dois computadores da mesma conta. O caminho de cada um só vale lá; na conta vai o nome curto.
        let win = Path::new("C:/Users/g/.config/ignis");
        let mac = Path::new("/Users/g/.config/ignis");
        let cartao = |pasta: &str| format!(r#"{{"cards":[{{"id":"a","anexos":["{pasta}/anexos-kanban/1-0-x.png"]}}]}}"#);

        // Do Windows para o Mac: sai o caminho de lá, entra o daqui, e a imagem é a mesma na conta.
        let la = cartao(&platform::shown(win));
        let na_conta = portatil(win, "kanban.json", &la);
        assert!(na_conta.contains(r#"["anexos-kanban/1-0-x.png"]"#), "{na_conta}");
        let aqui = local(mac, "kanban.json", &na_conta);
        assert_eq!(aqui, cartao(&platform::shown(mac)));
        assert_eq!(citadas(&arqs(&[("kanban.json", &na_conta)])).into_iter().collect::<Vec<_>>(), ["anexos-kanban/1-0-x.png"]);

        // E do Mac para o Windows: o cartão volta com o caminho de lá, igual ao que começou.
        assert_eq!(portatil(mac, "kanban.json", &aqui), na_conta);
        assert_eq!(local(win, "kanban.json", &portatil(mac, "kanban.json", &aqui)), la);

        // No Mac, o caminho do Windows fica inteiro: depois da letra do disco vem uma pasta igual à daqui,
        // e mesmo assim ele é de lá.
        assert_eq!(portatil(mac, "kanban.json", &la), la);
        assert!(citadas(&arqs(&[("kanban.json", &la)])).is_empty());

        // O mesmo caminho do Windows escrito com `\`: continua sendo o daquele computador.
        let com_contra = r#"{"cards":[{"id":"a","anexos":["C:\\Users\\g\\.config\\ignis\\anexos-kanban\\1-0-x.png"]}]}"#;
        assert_eq!(portatil(win, "kanban.json", com_contra), na_conta);
        // No Mac ele é caminho de outro computador: fica como está, e não vira imagem desta conta.
        assert_eq!(local(mac, "kanban.json", com_contra), com_contra);
        assert_eq!(portatil(mac, "kanban.json", com_contra), com_contra);
        assert!(citadas(&arqs(&[("kanban.json", com_contra)])).is_empty());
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

    /// O começo de um PNG: é o que `formato` lê para saber que o arquivo é mesmo uma imagem.
    const PNG: &[u8] = b"\x89PNG\r\n\x1a\n\0\0\0\r";

    fn png_com(bytes: usize) -> Vec<u8> {
        let mut v = PNG.to_vec();
        v.resize(bytes.max(PNG.len()), 0);
        v
    }

    #[test]
    fn imagem_grande_demais_nao_sobe_e_e_avisada() {
        let base = std::env::temp_dir().join(format!("ignis-imagens-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(base.join(KANBAN)).unwrap();
        fs::write(base.join(KANBAN).join("1-0-ok.png"), PNG).unwrap();
        fs::write(base.join(KANBAN).join("1-1-enorme.png"), png_com(MAX_BYTES as usize + 1)).unwrap();
        let citadas: BTreeSet<String> = ["anexos-kanban/1-0-ok.png", "anexos-kanban/1-1-enorme.png", "anexos-kanban/1-2-sumida.png"].iter().map(|s| (*s).to_string()).collect();
        assert_eq!(falta_subir(&base, &citadas, &[]), ["anexos-kanban/1-0-ok.png"]);
        assert_eq!(grandes(&base, &citadas), ["anexos-kanban/1-1-enorme.png"]);
        // A que já está na conta não sobe de novo.
        assert!(falta_subir(&base, &citadas, [&"anexos-kanban/1-0-ok.png".to_string()]).is_empty());
        let _ = fs::remove_dir_all(&base);
    }

    /// A imagem está aqui, mas o IGNIS não consegue abri-la: ela não sobe, e quem a anexou precisa saber
    /// o motivo. Sem o aviso, o outro computador só diz que a imagem não está em lugar nenhum.
    #[cfg(unix)]
    #[test]
    fn imagem_que_nao_da_para_abrir_vira_aviso_com_o_motivo() {
        use std::os::unix::fs::PermissionsExt;
        let base = pasta_de_teste("sem-permissao");
        let fechada = base.join(KANBAN).join("1-0-fechada.png");
        fs::write(&fechada, PNG).unwrap();
        fs::write(base.join(KANBAN).join("1-1-boa.png"), PNG).unwrap();
        fs::set_permissions(&fechada, fs::Permissions::from_mode(0o000)).unwrap();
        let citadas: BTreeSet<String> = ["anexos-kanban/1-0-fechada.png", "anexos-kanban/1-1-boa.png"].iter().map(|s| (*s).to_string()).collect();
        // A que não abre fica de fora do envio, e a outra sobe do mesmo jeito.
        assert_eq!(falta_subir(&base, &citadas, &[]), ["anexos-kanban/1-1-boa.png"]);
        let avisos = nao_deu_para_ler(&base, &citadas, &[]);
        assert_eq!(avisos.len(), 1, "{avisos:?}");
        assert!(avisos[0].contains("1-0-fechada.png") && avisos[0].contains("não foi para a conta"), "{avisos:?}");
        // Já na conta, não há o que avisar: ela chegou lá antes de a permissão mudar.
        assert!(nao_deu_para_ler(&base, &citadas, [&"anexos-kanban/1-0-fechada.png".to_string()]).is_empty());
        let _ = fs::set_permissions(&fechada, fs::Permissions::from_mode(0o600));
        let _ = fs::remove_dir_all(&base);
    }

    fn pasta_de_teste(qual: &str) -> PathBuf {
        let base = std::env::temp_dir().join(format!("ignis-imagens-{qual}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(base.join(KANBAN)).unwrap();
        base
    }

    #[test]
    fn so_arquivo_de_imagem_que_mora_aqui_sobe() {
        let base = pasta_de_teste("mora-aqui");
        let fora = std::env::temp_dir().join(format!("ignis-fora-{}", std::process::id()));
        let _ = fs::remove_dir_all(&fora);
        fs::create_dir_all(&fora).unwrap();
        fs::write(fora.join("segredo.png"), PNG).unwrap();
        fs::write(base.join(KANBAN).join("1-0-boa.png"), PNG).unwrap();
        // Um arquivo de texto com nome de imagem.
        fs::write(base.join(KANBAN).join("1-1-texto.png"), b"isto aqui e um texto, nao uma imagem").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(fora.join("segredo.png"), base.join(KANBAN).join("1-2-ligacao.png")).unwrap();

        let nomes = ["anexos-kanban/1-0-boa.png", "anexos-kanban/1-1-texto.png", "anexos-kanban/1-2-ligacao.png"];
        let citadas: BTreeSet<String> = nomes.iter().map(|s| (*s).to_string()).collect();
        assert_eq!(falta_subir(&base, &citadas, &[]), ["anexos-kanban/1-0-boa.png"]);
        assert!(grandes(&base, &citadas).is_empty());

        // E nem pelo envio: o que vai para a conta é só a imagem de verdade.
        let subiram: Vec<String> = nomes.iter().filter_map(|n| pedacos(&base, n).unwrap()).flat_map(|p| p.into_keys()).collect();
        assert_eq!(subiram, ["anexos-kanban/1-0-boa.png.1de1"], "só a imagem de verdade vai para a conta");
        let _ = fs::remove_dir_all(&base);
        let _ = fs::remove_dir_all(&fora);
    }

    #[test]
    #[cfg(unix)]
    fn pasta_de_imagens_que_aponta_para_fora_nao_sobe() {
        let base = pasta_de_teste("pasta-ligada");
        let fora = std::env::temp_dir().join(format!("ignis-fora-pasta-{}", std::process::id()));
        let _ = fs::remove_dir_all(&fora);
        fs::create_dir_all(&fora).unwrap();
        fs::write(fora.join("1-0-alheia.png"), PNG).unwrap();
        // A pasta de anexos trocada por uma ligação para outro lugar do disco.
        fs::remove_dir_all(base.join(KANBAN)).unwrap();
        std::os::unix::fs::symlink(&fora, base.join(KANBAN)).unwrap();
        let citadas: BTreeSet<String> = ["anexos-kanban/1-0-alheia.png".to_string()].into_iter().collect();
        assert!(falta_subir(&base, &citadas, &[]).is_empty(), "a pasta resolvida fica fora da pasta de dados");
        let _ = fs::remove_file(base.join(KANBAN));
        let _ = fs::remove_dir_all(&base);
        let _ = fs::remove_dir_all(&fora);
    }

    #[test]
    fn a_chegada_tem_o_mesmo_limite_do_envio() {
        // O limite de pedaços é o da maior imagem que este computador envia: nada que sobe é recusado lá.
        assert_eq!(STANDARD.encode(vec![0u8; MAX_BYTES as usize]).len().div_ceil(PEDACO), PEDACOS);
        let mut indice: BTreeMap<String, String> = BTreeMap::new();
        for i in 1..=PEDACOS + 1 {
            indice.insert(format!("anexos-kanban/grande.png.{i}de{}", PEDACOS + 1), String::new());
        }
        assert!(na_nuvem(&indice).is_empty(), "mais pedaços do que o limite: a imagem não é baixada");
    }

    #[test]
    fn o_que_chega_precisa_ser_imagem_e_caber() {
        let base = pasta_de_teste("chegada");
        let pedacos = [("anexos-kanban/boa.png.1de1", STANDARD.encode(PNG)), ("anexos-kanban/falsa.png.1de1", STANDARD.encode(b"nao sou imagem"))];
        let indice: BTreeMap<String, String> = pedacos.iter().map(|(k, _)| ((*k).to_string(), String::new())).collect();
        let conteudo: Arquivos = pedacos.iter().map(|(k, v)| ((*k).to_string(), v.clone())).collect();
        let citadas: BTreeSet<String> = ["anexos-kanban/boa.png".to_string(), "anexos-kanban/falsa.png".to_string()].into_iter().collect();
        trazer(&base, &citadas, &indice, |p| Ok(p.iter().filter_map(|n| Some(((*n).clone(), conteudo.get(*n)?.clone()))).collect())).unwrap();
        assert!(base.join(KANBAN).join("boa.png").exists());
        assert!(!base.join(KANBAN).join("falsa.png").exists(), "o que não é imagem não vira arquivo aqui");
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn imagem_vai_uma_de_cada_vez_e_a_que_nao_abre_vira_erro() {
        let base = pasta_de_teste("pedacos");
        // Grande o bastante para ir em mais de um pedaço.
        fs::write(base.join(KANBAN).join("1-0-boa.png"), png_com(1_000_000)).unwrap();
        let p = pedacos(&base, "anexos-kanban/1-0-boa.png").unwrap().expect("é imagem e cabe");
        assert_eq!(p.keys().collect::<Vec<_>>(), ["anexos-kanban/1-0-boa.png.1de2", "anexos-kanban/1-0-boa.png.2de2"]);
        // O que não está aqui, ou não é imagem, simplesmente não tem o que enviar.
        assert!(pedacos(&base, "anexos-kanban/1-1-sumida.png").unwrap().is_none());
        fs::write(base.join(KANBAN).join("1-2-texto.png"), b"isto aqui e um texto").unwrap();
        assert!(pedacos(&base, "anexos-kanban/1-2-texto.png").unwrap().is_none());

        // Já um arquivo que existe e não abre é um problema para contar ao usuário.
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let fechada = base.join(KANBAN).join("1-3-fechada.png");
            fs::write(&fechada, PNG).unwrap();
            fs::set_permissions(&fechada, fs::Permissions::from_mode(0o000)).unwrap();
            let e = pedacos(&base, "anexos-kanban/1-3-fechada.png").unwrap_err();
            assert!(e.contains("1-3-fechada.png"), "{e}");
            fs::set_permissions(&fechada, fs::Permissions::from_mode(0o600)).unwrap();
        }
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn imagem_que_nao_pode_ser_gravada_vira_aviso_e_as_outras_chegam() {
        let base = pasta_de_teste("chegada-com-problema");
        // A pasta de anexos de um bot é um arquivo: a imagem dele não tem onde ser gravada.
        fs::create_dir_all(base.join("bots").join("b1")).unwrap();
        fs::write(base.join("bots").join("b1").join("anexos"), b"nao sou pasta").unwrap();
        let nomes = ["anexos-kanban/boa.png", "bots/b1/anexos/ruim.png", "bots/b2/anexos/outra.png"];
        let conteudo: Arquivos = nomes.iter().map(|n| (format!("{n}.1de1"), STANDARD.encode(PNG))).collect();
        let indice: BTreeMap<String, String> = conteudo.keys().map(|k| (k.clone(), String::new())).collect();
        let citadas: BTreeSet<String> = nomes.iter().map(|s| (*s).to_string()).collect();

        let avisos = trazer(&base, &citadas, &indice, |p| Ok(p.iter().filter_map(|n| Some(((*n).clone(), conteudo.get(*n)?.clone()))).collect())).unwrap();
        assert_eq!(avisos.len(), 1, "{avisos:?}");
        assert!(avisos[0].contains("bots/b1/anexos/ruim.png"), "{}", avisos[0]);
        // As outras duas chegaram inteiras, inclusive a que vinha depois da que deu errado.
        assert!(base.join(KANBAN).join("boa.png").exists());
        assert!(base.join("bots").join("b2").join("anexos").join("outra.png").exists());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn nome_reservado_do_windows_nao_e_anexo() {
        assert!(nome_serve("1-0-foto.png"));
        for ruim in ["CON.png", "nul.png", "COM1.png", "LPT9.png"] {
            assert!(!nome_serve(ruim), "deveria recusar {ruim}");
        }
        // Nem pelo caminho citado num cartão: ele fica como está e não entra na conta.
        let texto = r#"{"anexos":["anexos-kanban/CON.png"]}"#;
        assert!(citadas(&arqs(&[("kanban.json", texto)])).is_empty());
        assert!(na_nuvem(&[("anexos-kanban/CON.png.1de1".to_string(), String::new())].into_iter().collect()).is_empty());
    }
}
