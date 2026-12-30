//! Cópias de segurança do que havia neste computador, antes de uma mudança que veio de fora.
//! Ficam em `~/.config/ignis/copias/<conta>/`, separadas por conta, e são as 15 últimas de cada uma.
//!
//! Há duas: uma por dia, antes da primeira mudança vinda da nuvem, e uma a cada vez que algo sairia
//! daqui. A segunda é a que importa: nada some sem ter uma cópia gravada um instante antes.

use super::juntar::Arquivos;
use std::fs;
use std::path::{Path, PathBuf};

const QUANTAS: usize = 15;

fn pasta(base: &Path, conta: &str) -> PathBuf {
    base.join("copias").join(conta)
}

fn agora() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// AAAA-MM-DD a partir dos dias desde 1970.
pub fn data(dias: u64) -> String {
    let z = dias as i64 + 719_468;
    let era = z / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let (d, m) = (doy - (153 * mp + 2) / 5 + 1, if mp < 10 { mp + 3 } else { mp - 9 });
    format!("{:04}-{m:02}-{d:02}", yoe + era * 400 + i64::from(m <= 2))
}

fn gravar(arquivo: &Path, daqui: &Arquivos) -> Result<(), String> {
    fs::create_dir_all(arquivo.parent().ok_or("Caminho inválido")?).map_err(|e| e.to_string())?;
    let tmp = arquivo.with_extension("tmp");
    let texto = serde_json::to_string_pretty(daqui).map_err(|e| e.to_string())?;
    fs::write(&tmp, texto).and_then(|()| fs::rename(&tmp, arquivo)).map_err(|e| format!("{}: {e}", arquivo.display()))
}

/// Deixa só as `QUANTAS` mais novas. O nome começa pela data, então a ordem alfabética é a do tempo.
fn limpar(dir: &Path) {
    let mut velhas: Vec<PathBuf> = fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e == "json")).collect();
    velhas.sort();
    for v in velhas.iter().rev().skip(QUANTAS) {
        let _ = fs::remove_file(v);
    }
}

/// Uma cópia por dia, antes da primeira mudança que vem de fora.
pub fn do_dia(base: &Path, conta: &str, daqui: &Arquivos) -> Result<(), String> {
    let dir = pasta(base, conta);
    let arquivo = dir.join(format!("{}.json", data(agora() / 86_400)));
    if arquivo.exists() || daqui.is_empty() {
        return Ok(());
    }
    gravar(&arquivo, daqui)?;
    limpar(&dir);
    Ok(())
}

/// Uma cópia agora, porque a sincronização vai tirar coisas daqui.
pub fn antes_de_tirar(base: &Path, conta: &str, daqui: &Arquivos) -> Result<(), String> {
    if daqui.is_empty() {
        return Ok(());
    }
    let dir = pasta(base, conta);
    let s = agora();
    let (h, m, seg) = (s % 86_400 / 3600, s % 3600 / 60, s % 60);
    gravar(&dir.join(format!("{} {h:02}-{m:02}-{seg:02}.json", data(s / 86_400))), daqui)?;
    limpar(&dir);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn data_da_copia() {
        assert_eq!((data(0), data(20_815), data(19_782)), ("1970-01-01".into(), "2026-12-28".into(), "2024-02-29".into()));
    }

    #[test]
    fn cada_conta_tem_as_suas_e_ficam_as_quinze_ultimas() {
        let base = std::env::temp_dir().join(format!("ignis-copias-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let daqui: Arquivos = [("notas/a.md".to_string(), "x".to_string())].into();
        do_dia(&base, "ana", &daqui).unwrap();
        do_dia(&base, "beto", &daqui).unwrap();
        for i in 0..20 {
            gravar(&pasta(&base, "ana").join(format!("2026-01-{:02}.json", i + 1)), &daqui).unwrap();
        }
        limpar(&pasta(&base, "ana"));
        assert_eq!(fs::read_dir(pasta(&base, "ana")).unwrap().count(), QUANTAS);
        assert_eq!(fs::read_dir(pasta(&base, "beto")).unwrap().count(), 1);
        // Sem nada aqui, não grava cópia vazia por cima.
        assert!(antes_de_tirar(&base, "ana", &Arquivos::new()).is_ok());
        assert_eq!(fs::read_dir(pasta(&base, "ana")).unwrap().count(), QUANTAS);
        let _ = fs::remove_dir_all(&base);
    }
}
