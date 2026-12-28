//! O que mantém a pessoa conectada fica no cofre do sistema, nunca num arquivo de texto nem na interface.

#[cfg(any(windows, target_os = "macos"))]
mod sistema {
    use keyring::{Entry, Error};

    fn entrada(conta: &str) -> Result<Entry, String> {
        Entry::new("Icarus", conta).map_err(|e| e.to_string())
    }
    pub fn guardar(conta: &str, segredo: &str) -> Result<(), String> {
        entrada(conta)?.set_password(segredo).map_err(|e| format!("Não consegui usar o cofre do sistema: {e}"))
    }
    pub fn ler(conta: &str) -> Option<String> {
        entrada(conta).ok()?.get_password().ok()
    }
    pub fn apagar(conta: &str) -> Result<(), String> {
        match entrada(conta)?.delete_credential() {
            Ok(()) | Err(Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}

/// No Linux, usado só no desenvolvimento, um arquivo que só o dono lê.
#[cfg(not(any(windows, target_os = "macos")))]
mod sistema {
    use std::fs;
    use std::io::Write;
    use std::os::unix::fs::OpenOptionsExt;
    use std::path::PathBuf;

    fn arquivo(conta: &str) -> Result<PathBuf, String> {
        Ok(crate::status_dir()?.join("sincronia").join(format!("{conta}.cofre")))
    }
    pub fn guardar(conta: &str, segredo: &str) -> Result<(), String> {
        let a = arquivo(conta)?;
        fs::create_dir_all(a.parent().ok_or("Caminho inválido")?).map_err(|e| e.to_string())?;
        let mut f = fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(a).map_err(|e| e.to_string())?;
        f.write_all(segredo.as_bytes()).map_err(|e| e.to_string())
    }
    pub fn ler(conta: &str) -> Option<String> {
        fs::read_to_string(arquivo(conta).ok()?).ok()
    }
    pub fn apagar(conta: &str) -> Result<(), String> {
        let _ = fs::remove_file(arquivo(conta)?);
        Ok(())
    }
}

pub use sistema::{apagar, guardar, ler};

#[cfg(all(test, windows))]
mod tests {
    #[test]
    fn guarda_le_e_apaga_nas_credenciais_do_windows() {
        let conta = format!("teste-{}", std::process::id());
        super::guardar(&conta, "um").unwrap();
        super::guardar(&conta, &"x".repeat(1200)).unwrap();
        assert_eq!(super::ler(&conta).map(|s| s.len()), Some(1200));
        super::apagar(&conta).unwrap();
        super::apagar(&conta).unwrap();
        assert_eq!(super::ler(&conta), None);
    }
}
