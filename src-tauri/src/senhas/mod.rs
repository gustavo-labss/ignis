//! Cofre de senhas (specs/013-cofre-de-senhas). O valor fica só no cofre do sistema; em disco fica só a
//! lista de nomes, que não vai para a nuvem. Nenhum comando devolve o valor à interface.

mod mascara;
mod nomes;

use crate::sincronia::cofre::sistema;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::ErrorKind;
use std::path::Path;
use std::sync::Mutex;

const LISTA: &str = "senhas.json";
/// Curta demais, o filtro trocaria pedaços de texto comum.
const MINIMO: usize = 4;
/// As Credenciais do Windows guardam até 2560 bytes, em UTF-16.
const MAXIMO: usize = 1000;

/// Uma gravação por vez: duas juntas perderiam um dos nomes.
static TRAVA: Mutex<()> = Mutex::new(());

#[derive(Default, Serialize, Deserialize)]
struct Lista {
    nomes: Vec<String>,
}

/// Nome da entrada no cofre. Com dados de teste (`npm run provar`), as senhas de verdade não são tocadas.
fn servico() -> &'static str {
    if std::env::var_os("IGNIS_DADOS").is_some_and(|v| !v.is_empty()) { "IGNIS Senhas (teste)" } else { "IGNIS Senhas" }
}

fn ler(base: &Path) -> Result<Lista, String> {
    let erro = |e: String| format!("Não consegui ler a lista de senhas ({LISTA}): {e}");
    match fs::read(base.join(LISTA)) {
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(Lista::default()),
        Err(e) => Err(erro(e.to_string())),
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|e| erro(e.to_string())),
    }
}

fn gravar(base: &Path, lista: &Lista) -> Result<(), String> {
    fs::create_dir_all(base).map_err(|e| e.to_string())?;
    let tmp = base.join(format!("{LISTA}.tmp"));
    let texto = serde_json::to_string_pretty(lista).map_err(|e| e.to_string())?;
    fs::write(&tmp, texto).map_err(|e| e.to_string())?;
    fs::rename(&tmp, base.join(LISTA)).map_err(|e| e.to_string())
}

/// `no_cofre` entra por parâmetro para o teste não tocar no cofre real.
fn guardar_com(base: &Path, nome: &str, valor: &str, no_cofre: impl Fn(&str, &str) -> Result<(), String>) -> Result<(), String> {
    nomes::conferir(nome)?;
    let letras = valor.chars().count();
    if !(MINIMO..=MAXIMO).contains(&letras) {
        return Err(format!("A senha precisa ter de {MINIMO} a {MAXIMO} caracteres."));
    }
    // Uma variável de ambiente não leva o caractere nulo.
    if valor.contains('\0') {
        return Err("A senha tem um caractere que não pode ir numa variável.".into());
    }
    // Antes do cofre: com a lista ilegível, nada muda.
    let mut lista = ler(base)?;
    no_cofre(nome, valor)?;
    if !lista.nomes.iter().any(|n| n == nome) {
        lista.nomes.push(nome.to_string());
        lista.nomes.sort();
    }
    gravar(base, &lista)
}

fn apagar_com(base: &Path, nome: &str, do_cofre: impl Fn(&str) -> Result<(), String>) -> Result<(), String> {
    let mut lista = ler(base)?;
    // Só o que está na lista: um nome qualquer não apaga entradas do cofre.
    if !lista.nomes.iter().any(|n| n == nome) {
        return Ok(());
    }
    do_cofre(nome)?;
    lista.nomes.retain(|n| n != nome);
    gravar(base, &lista)
}

/// Só os nomes.
#[tauri::command(async)]
pub fn senhas_listar() -> Result<Vec<String>, String> {
    Ok(ler(&crate::status_dir()?)?.nomes)
}

#[tauri::command(async)]
pub fn senha_guardar(nome: String, valor: String) -> Result<(), String> {
    let _vez = TRAVA.lock().unwrap_or_else(|e| e.into_inner());
    guardar_com(&crate::status_dir()?, &nome, &valor, |n, v| sistema::guardar(servico(), n, v))
}

#[tauri::command(async)]
pub fn senha_apagar(nome: String) -> Result<(), String> {
    let _vez = TRAVA.lock().unwrap_or_else(|e| e.into_inner());
    apagar_com(&crate::status_dir()?, &nome, |n| sistema::apagar(servico(), n))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::path::PathBuf;

    fn pasta(nome: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("ignis-senhas-{nome}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        p
    }

    #[test]
    fn em_disco_fica_so_o_nome() {
        let base = pasta("nome");
        let cofre = RefCell::new(Vec::new());
        let no_cofre = |n: &str, v: &str| {
            cofre.borrow_mut().push((n.to_string(), v.to_string()));
            Ok(())
        };
        guardar_com(&base, "BANCO_DE_EXEMPLO", "valor-inventado-123", no_cofre).unwrap();
        guardar_com(&base, "BANCO_DE_EXEMPLO", "outro-inventado-456", no_cofre).unwrap();
        let disco = fs::read_to_string(base.join(LISTA)).unwrap();
        assert!(!disco.contains("inventado"), "{disco}");
        assert_eq!(ler(&base).unwrap().nomes, ["BANCO_DE_EXEMPLO"]);
        assert_eq!(cofre.borrow().len(), 2);
        apagar_com(&base, "BANCO_DE_EXEMPLO", |_| Ok(())).unwrap();
        assert!(ler(&base).unwrap().nomes.is_empty());
        apagar_com(&base, "NAO_EXISTE", |_| panic!("nome fora da lista não vai ao cofre")).unwrap();
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn cofre_que_recusa_nao_muda_a_lista() {
        let base = pasta("recusa");
        let recusa = |_: &str, _: &str| Err("cofre travado".to_string());
        assert_eq!(guardar_com(&base, "API_DE_EXEMPLO", "inventado", recusa), Err("cofre travado".into()));
        assert!(ler(&base).unwrap().nomes.is_empty());
        guardar_com(&base, "API_DE_EXEMPLO", "inventado", |_, _| Ok(())).unwrap();
        assert!(apagar_com(&base, "API_DE_EXEMPLO", |_| Err("cofre travado".into())).is_err());
        assert_eq!(ler(&base).unwrap().nomes, ["API_DE_EXEMPLO"]);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn lista_ilegivel_nao_e_sobrescrita() {
        let base = pasta("ilegivel");
        fs::create_dir_all(&base).unwrap();
        fs::write(base.join(LISTA), "{quebrado").unwrap();
        let cofre = |_: &str, _: &str| -> Result<(), String> { panic!("com a lista ilegível o cofre não é tocado") };
        assert!(guardar_com(&base, "API_DE_EXEMPLO", "inventado", cofre).is_err());
        assert_eq!(fs::read_to_string(base.join(LISTA)).unwrap(), "{quebrado");
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn senha_curta_longa_ou_com_nulo_e_recusada() {
        let base = pasta("tamanho");
        for ruim in ["", "abc", "ab\0cd", &"x".repeat(MAXIMO + 1)] {
            assert!(guardar_com(&base, "API_DE_EXEMPLO", ruim, |_, _| panic!("não vai ao cofre")).is_err());
        }
    }
}
