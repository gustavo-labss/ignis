//! Imagens das mensagens aos bots, em `~/.config/ignis/bots/<id>/anexos/`, e das tarefas do Kanban,
//! em `~/.config/ignis/anexos-kanban/`.
//! Ficam só neste computador: a sincronização leva apenas os arquivos listados em sincronia/dados.rs.

use crate::bot::{bot_dir, bots_dir};
use crate::{platform, status_dir};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

const PASTA: &str = "anexos";
/// Imagens dos cartões do Kanban, ao lado do kanban.json.
const PASTA_KANBAN: &str = "anexos-kanban";
const MAX_BYTES: usize = 5 * 1024 * 1024;
const GRANDE: &str = "A imagem passa de 5 MB. Escolha uma menor.";
const TIPO: &str = "Só dá para anexar imagem PNG, JPG, GIF ou WebP.";

/// Onde ficam os anexos de um bot. É também a única pasta a mais que o Claude Code dele enxerga.
pub(crate) fn pasta(bot: &Path) -> PathBuf {
    bot.join(PASTA)
}

/// A extensão pelo começo do arquivo: o nome sozinho não garante que é imagem.
pub(crate) fn formato(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("png")
    } else if bytes.starts_with(b"\xff\xd8\xff") {
        Some("jpg")
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some("gif")
    } else if bytes.len() >= 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        Some("webp")
    } else {
        None
    }
}

/// O que sobra do nome que veio de fora: só letra, número, `-` e `_`, sem pasta nem extensão.
fn apelido(nome: &str) -> String {
    let arquivo = nome.rsplit(['/', '\\']).next().unwrap_or_default();
    let sem_extensao = arquivo.rsplit_once('.').map_or(arquivo, |(antes, _)| antes);
    let limpo: String = sem_extensao.chars().map(|c| if c.is_ascii_alphanumeric() || c == '_' { c } else { '-' }).take(40).collect();
    let limpo = limpo.trim_matches('-');
    if limpo.is_empty() { "imagem".into() } else { limpo.into() }
}

fn gravar(base: &Path, id: &str, nome: &str, texto: &str) -> Result<PathBuf, String> {
    let bot = bot_dir(base, id)?;
    if !bot.join("bot.md").is_file() {
        return Err("Bot não encontrado".into());
    }
    gravar_em(&pasta(&bot), nome, texto)
}

fn gravar_em(dir: &Path, nome: &str, texto: &str) -> Result<PathBuf, String> {
    let extensao = nome.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default();
    if !["png", "jpg", "jpeg", "gif", "webp"].contains(&extensao.as_str()) {
        return Err(TIPO.into());
    }
    // Antes de decodificar: um texto enorme não chega a ocupar a memória duas vezes.
    if texto.len() > MAX_BYTES.div_ceil(3) * 4 {
        return Err(GRANDE.into());
    }
    let bytes = STANDARD.decode(texto).map_err(|_| "Não consegui ler a imagem. Anexe de novo.".to_string())?;
    if bytes.len() > MAX_BYTES {
        return Err(GRANDE.into());
    }
    // Vale o conteúdo: um JPG chamado .png é guardado como .jpg.
    let formato = formato(&bytes).ok_or(TIPO)?;

    static SEQUENCIA: AtomicU32 = AtomicU32::new(0);
    let erro = |e: std::io::Error| format!("Não consegui guardar a imagem: {e}");
    fs::create_dir_all(dir).map_err(erro)?;
    let agora = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis());
    let apelido = apelido(nome);
    // O relógio separa uma execução da outra; a sequência, duas imagens no mesmo instante.
    let destino = loop {
        let n = SEQUENCIA.fetch_add(1, Ordering::Relaxed);
        let destino = dir.join(format!("{agora}-{n}-{apelido}.{formato}"));
        if !destino.exists() {
            break destino;
        }
    };
    let tmp = destino.with_extension("tmp");
    let gravado = fs::File::create_new(&tmp)
        .and_then(|mut f| f.write_all(&bytes))
        .and_then(|()| fs::rename(&tmp, &destino));
    if let Err(e) = gravado {
        let _ = fs::remove_file(&tmp);
        return Err(erro(e));
    }
    Ok(destino)
}

/// Guarda a imagem e devolve o caminho dela, para o front citar na mensagem ao bot.
#[tauri::command(async)]
pub fn bot_anexo_gravar(id: String, nome: String, base64: String) -> Result<String, String> {
    let caminho = gravar(&bots_dir()?, &id, &nome, &base64)?;
    Ok(platform::shown(&platform::plain(&caminho)))
}

/// A imagem de um cartão em "data:", para a miniatura. Do caminho vale só o nome: nada fora da pasta é lido.
fn ler_em(dir: &Path, caminho: &str) -> Result<String, String> {
    let nome = caminho.rsplit(['/', '\\']).next().unwrap_or_default();
    let erro = |e: std::io::Error| format!("Não consegui abrir a imagem: {e}");
    let arquivo = dir.join(nome);
    if fs::metadata(&arquivo).map_err(erro)?.len() > MAX_BYTES as u64 {
        return Err(GRANDE.into());
    }
    let bytes = fs::read(&arquivo).map_err(erro)?;
    let tipo = match formato(&bytes).ok_or(TIPO)? {
        "jpg" => "jpeg",
        outro => outro,
    };
    Ok(format!("data:image/{tipo};base64,{}", STANDARD.encode(&bytes)))
}

/// Guarda a imagem de uma tarefa e devolve o caminho dela, que vai no cartão para os agentes abrirem.
#[tauri::command(async)]
pub fn kanban_anexo_gravar(nome: String, base64: String) -> Result<String, String> {
    let caminho = gravar_em(&status_dir()?.join(PASTA_KANBAN), &nome, &base64)?;
    Ok(platform::shown(&platform::plain(&caminho)))
}

#[tauri::command(async)]
pub fn kanban_anexo_ler(caminho: String) -> Result<String, String> {
    ler_em(&status_dir()?.join(PASTA_KANBAN), &caminho)
}

#[cfg(test)]
mod tests {
    use super::*;

    const PNG: &[u8] = b"\x89PNG\r\n\x1a\nresto";

    /// Uma pasta de bots com o bot `b1`.
    fn base(nome: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("ignis-anexos-{nome}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join("b1")).unwrap();
        fs::write(d.join("b1/bot.md"), "função").unwrap();
        d
    }

    #[test]
    fn grava_com_nome_proprio_dentro_dos_anexos() {
        let d = base("grava");
        let texto = STANDARD.encode(PNG);
        let um = gravar(&d, "b1", r"..\..\minha foto é.png", &texto).unwrap();
        let dois = gravar(&d, "b1", r"..\..\minha foto é.png", &texto).unwrap();
        assert_ne!(um, dois);
        for caminho in [&um, &dois] {
            assert_eq!(caminho.parent().unwrap(), pasta(&d.join("b1")));
            assert_eq!(fs::read(caminho).unwrap(), PNG);
            assert!(caminho.file_name().unwrap().to_str().unwrap().ends_with("-minha-foto.png"), "{}", caminho.display());
        }
        // Nenhum temporário fica para trás.
        assert_eq!(fs::read_dir(pasta(&d.join("b1"))).unwrap().count(), 2);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn reconhece_as_quatro_imagens_pelo_comeco() {
        let casos: [(&[u8], &str); 5] = [(PNG, "png"), (b"\xff\xd8\xff\xe0", "jpg"), (b"GIF87a.", "gif"), (b"GIF89a.", "gif"), (b"RIFF0000WEBPVP8 ", "webp")];
        for (bytes, esperado) in casos {
            assert_eq!(formato(bytes), Some(esperado));
        }
        for ruim in [&b""[..], b"RIFF0000WAVE", b"RIFF", b"<svg>", b"MZ\x90"] {
            assert_eq!(formato(ruim), None);
        }
        let d = base("conteudo");
        let trocado = gravar(&d, "b1", "a.PNG", &STANDARD.encode(b"\xff\xd8\xff\xe0")).unwrap();
        assert_eq!(trocado.extension().unwrap(), "jpg");
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn recusa_o_que_nao_e_imagem_de_um_bot() {
        let d = base("recusa");
        let png = STANDARD.encode(PNG);
        for (id, nome, texto) in [
            ("..", "a.png", png.as_str()),
            ("b1/..", "a.png", png.as_str()),
            ("sumido", "a.png", png.as_str()),
            ("b1", "a.svg", png.as_str()),
            ("b1", "sem-extensao", png.as_str()),
            ("b1", "a.png", "não é base64"),
            ("b1", "a.png", "b2k="),
            ("b1", "a.png", ""),
        ] {
            assert!(gravar(&d, id, nome, texto).is_err(), "{id} {nome} {texto}");
        }
        assert!(!pasta(&d.join("b1")).exists() && !d.join("sumido").exists());
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn imagem_de_cartao_e_lida_so_da_pasta_dela() {
        let d = base("cartao");
        let dir = d.join(PASTA_KANBAN);
        let gravada = gravar_em(&dir, "tela.png", &STANDARD.encode(PNG)).unwrap();
        let esperado = format!("data:image/png;base64,{}", STANDARD.encode(PNG));
        assert_eq!(ler_em(&dir, gravada.to_str().unwrap()), Ok(esperado));
        fs::write(d.join("fora.png"), PNG).unwrap();
        for ruim in ["", "..", "../fora.png", r"..\fora.png", "sumida.png"] {
            assert!(ler_em(&dir, ruim).is_err(), "{ruim}");
        }
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn o_limite_e_de_5_mb() {
        let d = base("limite");
        let mut bytes = PNG.to_vec();
        bytes.resize(MAX_BYTES, 0);
        assert!(gravar(&d, "b1", "a.png", &STANDARD.encode(&bytes)).is_ok());
        bytes.push(0);
        assert_eq!(gravar(&d, "b1", "a.png", &STANDARD.encode(&bytes)), Err(GRANDE.to_string()));
        let _ = fs::remove_dir_all(&d);
    }
}
