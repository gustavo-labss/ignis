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
    let pasta = arquivo.parent().ok_or("Caminho inválido")?;
    fs::create_dir_all(pasta).map_err(|e| e.to_string())?;
    // A cópia tem anotações, memória e conversas: a pasta e o arquivo ficam só para o dono.
    super::so_do_dono(pasta, 0o700);
    if let Some(copias) = pasta.parent() {
        super::so_do_dono(copias, 0o700);
    }
    let tmp = arquivo.with_extension("tmp");
    let texto = serde_json::to_string_pretty(daqui).map_err(|e| e.to_string())?;
    fs::write(&tmp, texto).map_err(|e| format!("{}: {e}", arquivo.display()))?;
    super::so_do_dono(&tmp, 0o600);
    fs::rename(&tmp, arquivo).map_err(|e| format!("{}: {e}", arquivo.display()))
}

/// A cópia de antes de tirar tem a hora no nome; a do dia tem só a data.
fn de_antes_de_tirar(arquivo: &Path) -> bool {
    arquivo.file_stem().and_then(|s| s.to_str()).is_some_and(|s| s.contains(' '))
}

/// Deixa só as `QUANTAS` mais novas de cada tipo. O nome começa pela data, então a ordem alfabética é a do
/// tempo. Os dois tipos contam separado: um dia de muitas mudanças vindas de fora enche a lista de cópias
/// de antes de tirar, e as do dia, que guardam o estado de dias atrás, sumiriam todas junto.
fn limpar(dir: &Path) {
    let todas: Vec<PathBuf> = fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e == "json")).collect();
    for tipo in [false, true] {
        let mut velhas: Vec<&PathBuf> = todas.iter().filter(|p| de_antes_de_tirar(p) == tipo).collect();
        velhas.sort();
        for v in velhas.iter().rev().skip(QUANTAS) {
            let _ = fs::remove_file(v);
        }
    }
}

/// Um nome que ainda não existe: duas cópias feitas no mesmo segundo são duas, e nenhuma apaga a outra.
fn livre(dir: &Path, nome: &str) -> PathBuf {
    let primeiro = dir.join(format!("{nome}.json"));
    if !primeiro.exists() {
        return primeiro;
    }
    (2..100).map(|i| dir.join(format!("{nome}-{i}.json"))).find(|p| !p.exists()).unwrap_or(primeiro)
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
    gravar(&livre(&dir, &format!("{} {h:02}-{m:02}-{seg:02}", data(s / 86_400))), daqui)?;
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

    #[test]
    fn as_de_antes_de_tirar_nao_empurram_as_do_dia_e_duas_no_mesmo_segundo_sao_duas() {
        let base = std::env::temp_dir().join(format!("ignis-copias-tipos-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let dir = pasta(&base, "ana");
        let daqui: Arquivos = [("notas/a.md".to_string(), "o que estava aqui".to_string())].into();
        // Quinze dias de uso, cada um com a sua cópia do dia.
        for i in 0..QUANTAS {
            gravar(&dir.join(format!("2026-01-{:02}.json", i + 1)), &daqui).unwrap();
        }
        // E um dia em que a nuvem tirou coisas daqui muitas vezes.
        for _ in 0..20 {
            antes_de_tirar(&base, "ana", &daqui).unwrap();
        }
        let nomes = |t: bool| {
            let mut v: Vec<String> = fs::read_dir(&dir).unwrap().flatten().map(|e| e.file_name().into_string().unwrap()).filter(|n| n.contains(' ') == t).collect();
            v.sort();
            v
        };
        assert_eq!(nomes(false).len(), QUANTAS, "as cópias do dia continuam todas: {:?}", nomes(false));
        assert_eq!(nomes(false)[0], "2026-01-01.json");
        assert_eq!(nomes(true).len(), QUANTAS, "{:?}", nomes(true));
        // Mesmo no mesmo segundo, uma cópia não apaga a outra: cada uma guarda o que havia na sua hora.
        let primeira = fs::read_to_string(dir.join(&nomes(true)[0])).unwrap();
        assert!(primeira.contains("o que estava aqui"), "{primeira}");
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    #[cfg(unix)]
    fn a_copia_fica_so_para_o_dono() {
        use std::os::unix::fs::PermissionsExt;
        let base = std::env::temp_dir().join(format!("ignis-copias-dono-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let daqui: Arquivos = [("notas/a.md".to_string(), "a senha que o usuário digitou".to_string())].into();
        do_dia(&base, "ana", &daqui).unwrap();
        let modo = |p: PathBuf| fs::metadata(p).unwrap().permissions().mode() & 0o777;
        let arquivo = fs::read_dir(pasta(&base, "ana")).unwrap().next().unwrap().unwrap().path();
        assert_eq!(modo(arquivo), 0o600);
        assert_eq!(modo(pasta(&base, "ana")), 0o700);
        assert_eq!(modo(base.join("copias")), 0o700);
        let _ = fs::remove_dir_all(&base);
    }
}
