//! Texto dos arquivos: descobre a codificação ao ler e devolve a mesma ao gravar.
//! Projetos antigos no Windows misturam UTF-8 com marcador (BOM), UTF-16 e a codificação ANSI.

use encoding_rs::{UTF_16BE, UTF_16LE, WINDOWS_1252};

const BOM: &[u8] = b"\xef\xbb\xbf";

#[derive(Debug, PartialEq, Clone, Copy)]
pub enum Encoding {
    Utf8,
    Utf8Bom,
    Utf16Le,
    Utf16Be,
    Ansi,
}

/// Texto sem o marcador e a codificação dele. None quando não é texto.
pub fn decode(bytes: &[u8]) -> Option<(String, Encoding)> {
    if let Some(rest) = bytes.strip_prefix(BOM) {
        return Some((std::str::from_utf8(rest).ok()?.to_string(), Encoding::Utf8Bom));
    }
    let utf16 = match bytes {
        [0xff, 0xfe, ..] => Some((UTF_16LE, Encoding::Utf16Le)),
        [0xfe, 0xff, ..] => Some((UTF_16BE, Encoding::Utf16Be)),
        _ => None,
    };
    if let Some((codec, encoding)) = utf16 {
        let (text, bad) = codec.decode_without_bom_handling(&bytes[2..]);
        return (!bad).then(|| (text.into_owned(), encoding));
    }
    // Um byte zero só aparece em arquivo binário.
    if bytes.contains(&0) {
        return None;
    }
    match std::str::from_utf8(bytes) {
        Ok(text) => Some((text.to_string(), Encoding::Utf8)),
        Err(_) => Some((WINDOWS_1252.decode_without_bom_handling(bytes).0.into_owned(), Encoding::Ansi)),
    }
}

pub fn encode(text: &str, encoding: Encoding) -> Result<Vec<u8>, String> {
    let utf16 = |mark: [u8; 2], unit: fn(u16) -> [u8; 2]| mark.into_iter().chain(text.encode_utf16().flat_map(unit)).collect();
    Ok(match encoding {
        Encoding::Utf8 => text.as_bytes().to_vec(),
        Encoding::Utf8Bom => [BOM, text.as_bytes()].concat(),
        Encoding::Utf16Le => utf16([0xff, 0xfe], u16::to_le_bytes),
        Encoding::Utf16Be => utf16([0xfe, 0xff], u16::to_be_bytes),
        Encoding::Ansi => {
            let (bytes, _, bad) = WINDOWS_1252.encode(text);
            if bad {
                return Err("Este arquivo usa a codificação ANSI, que não aceita algum dos caracteres digitados (um emoji, por exemplo)".into());
            }
            bytes.into_owned()
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ida_e_volta_em_cada_codificacao() {
        let text = "// Situação do benefício: ação\r\nclass A {}\r\n";
        for e in [Encoding::Utf8, Encoding::Utf8Bom, Encoding::Utf16Le, Encoding::Utf16Be, Encoding::Ansi] {
            let bytes = encode(text, e).unwrap();
            assert_eq!(decode(&bytes), Some((text.to_string(), e)));
        }
        assert!(encode("ok 🙂", Encoding::Ansi).is_err());
        assert_eq!(decode(b"MZ\x00\x01"), None);
        assert_eq!(decode(b""), Some((String::new(), Encoding::Utf8)));
    }
}
