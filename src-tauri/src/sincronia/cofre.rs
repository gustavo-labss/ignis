//! O que mantém a pessoa conectada fica no cofre do sistema, nunca num arquivo de texto nem na interface.
//!
//! Mudança de nome: a entrada chamava-se "Icarus" e passa a ser "IGNIS". Quem já estava conectado
//! continua conectado: a leitura procura a nova, e só então a antiga, copiando-a uma vez. Sair da
//! conta apaga as duas, senão o login encerrado voltaria à vida na abertura seguinte.

/// Nome da entrada no cofre do sistema.
const SERVICO: &str = "IGNIS";
/// Como se chamava no Icarus. Só é lida, nunca gravada.
const SERVICO_ANTIGO: &str = "Icarus";

#[cfg(any(windows, target_os = "macos"))]
pub(crate) mod sistema {
    use keyring::{Entry, Error};

    fn entrada(servico: &str, conta: &str) -> Result<Entry, String> {
        Entry::new(servico, conta).map_err(|e| e.to_string())
    }
    pub fn guardar(servico: &str, conta: &str, segredo: &str) -> Result<(), String> {
        entrada(servico, conta)?.set_password(segredo).map_err(|e| format!("Não consegui usar o cofre do sistema: {e}"))
    }
    pub fn ler(servico: &str, conta: &str) -> Option<String> {
        // No Mac, ler a entrada antiga pode abrir um pedido de permissão do sistema. Negado, a
        // leitura falha e a pessoa só precisa entrar de novo: nada é perdido.
        entrada(servico, conta).ok()?.get_password().ok()
    }
    pub fn apagar(servico: &str, conta: &str) -> Result<(), String> {
        match entrada(servico, conta)?.delete_credential() {
            Ok(()) | Err(Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}

/// No Linux, usado só no desenvolvimento, um arquivo que só o dono lê.
#[cfg(not(any(windows, target_os = "macos")))]
pub(crate) mod sistema {
    use std::fs;
    use std::io::Write;
    use std::os::unix::fs::OpenOptionsExt;
    use std::path::PathBuf;

    fn arquivo(servico: &str, conta: &str) -> Result<PathBuf, String> {
        // No Icarus o arquivo não tinha o nome do serviço: esse é o nome da entrada antiga.
        let nome = match servico {
            super::SERVICO_ANTIGO => format!("{conta}.cofre"),
            outro => format!("{conta}.{}.cofre", outro.to_lowercase()),
        };
        Ok(crate::status_dir()?.join("sincronia").join(nome))
    }
    pub fn guardar(servico: &str, conta: &str, segredo: &str) -> Result<(), String> {
        let a = arquivo(servico, conta)?;
        fs::create_dir_all(a.parent().ok_or("Caminho inválido")?).map_err(|e| e.to_string())?;
        let mut f = fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(a).map_err(|e| e.to_string())?;
        f.write_all(segredo.as_bytes()).map_err(|e| e.to_string())
    }
    pub fn ler(servico: &str, conta: &str) -> Option<String> {
        fs::read_to_string(arquivo(servico, conta).ok()?).ok()
    }
    pub fn apagar(servico: &str, conta: &str) -> Result<(), String> {
        let _ = fs::remove_file(arquivo(servico, conta)?);
        Ok(())
    }
}

/// Lê o segredo da conta, trazendo a entrada antiga para a nova na primeira vez.
/// `ler_do_sistema` e `guardar_no_sistema` entram por parâmetro para o teste não tocar no cofre real.
fn ler_com(
    conta: &str,
    ler_do_sistema: impl Fn(&str, &str) -> Option<String>,
    guardar_no_sistema: impl Fn(&str, &str, &str) -> Result<(), String>,
) -> Option<String> {
    if let Some(segredo) = ler_do_sistema(SERVICO, conta) {
        return Some(segredo);
    }
    let antigo = ler_do_sistema(SERVICO_ANTIGO, conta)?;
    // Copiar pode falhar (cofre bloqueado, permissão negada): a sessão vale do mesmo jeito
    // e a cópia é tentada de novo na próxima leitura. A entrada antiga não é apagada aqui.
    let _ = guardar_no_sistema(SERVICO, conta, &antigo);
    Some(antigo)
}

/// Apaga as duas entradas: com a antiga de pé, o login encerrado voltaria na abertura seguinte.
fn apagar_com(conta: &str, apagar_do_sistema: impl Fn(&str, &str) -> Result<(), String>) -> Result<(), String> {
    let nova = apagar_do_sistema(SERVICO, conta);
    let antiga = apagar_do_sistema(SERVICO_ANTIGO, conta);
    nova.and(antiga)
}

pub fn guardar(conta: &str, segredo: &str) -> Result<(), String> {
    sistema::guardar(SERVICO, conta, segredo)
}

pub fn ler(conta: &str) -> Option<String> {
    ler_com(conta, sistema::ler, sistema::guardar)
}

pub fn apagar(conta: &str) -> Result<(), String> {
    apagar_com(conta, sistema::apagar)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;
    use std::sync::Mutex;

    /// Um cofre de mentira: nome do serviço e conta para o segredo. O cofre real não é tocado.
    #[derive(Default)]
    struct Falso {
        dados: Mutex<HashMap<(String, String), String>>,
        /// Nomes de serviço cuja leitura o sistema recusa (permissão negada no Mac).
        negados: Vec<String>,
        /// Nomes de serviço em que não dá para gravar.
        travados: Vec<String>,
    }

    impl Falso {
        fn com(pares: &[(&str, &str, &str)]) -> Self {
            let dados = pares.iter().map(|(s, c, v)| ((s.to_string(), c.to_string()), v.to_string())).collect();
            Falso { dados: Mutex::new(dados), ..Default::default() }
        }
        fn ler(&self, servico: &str, conta: &str) -> Option<String> {
            if self.negados.iter().any(|n| n == servico) {
                return None;
            }
            self.dados.lock().unwrap().get(&(servico.into(), conta.into())).cloned()
        }
        fn guardar(&self, servico: &str, conta: &str, segredo: &str) -> Result<(), String> {
            if self.travados.iter().any(|n| n == servico) {
                return Err("cofre travado".into());
            }
            self.dados.lock().unwrap().insert((servico.into(), conta.into()), segredo.into());
            Ok(())
        }
        fn apagar(&self, servico: &str, conta: &str) -> Result<(), String> {
            self.dados.lock().unwrap().remove(&(servico.into(), conta.into()));
            Ok(())
        }
        fn tem(&self, servico: &str, conta: &str) -> bool {
            self.dados.lock().unwrap().contains_key(&(servico.into(), conta.into()))
        }
    }

    fn ler_do(cofre: &Falso, conta: &str) -> Option<String> {
        ler_com(conta, |s, c| cofre.ler(s, c), |s, c, v| cofre.guardar(s, c, v))
    }

    #[test]
    fn so_a_entrada_antiga_vira_a_nova_sem_apagar_a_velha() {
        let cofre = Falso::com(&[(SERVICO_ANTIGO, "u1", "segredo-antigo")]);
        assert_eq!(ler_do(&cofre, "u1").as_deref(), Some("segredo-antigo"));
        assert!(cofre.tem(SERVICO, "u1"), "devia ter copiado para a entrada nova");
        assert!(cofre.tem(SERVICO_ANTIGO, "u1"), "a entrada antiga não é apagada na leitura");
    }

    #[test]
    fn so_a_entrada_nova_e_lida_direto() {
        let cofre = Falso::com(&[(SERVICO, "u1", "segredo-novo")]);
        assert_eq!(ler_do(&cofre, "u1").as_deref(), Some("segredo-novo"));
        assert!(!cofre.tem(SERVICO_ANTIGO, "u1"));
    }

    #[test]
    fn com_as_duas_vale_a_nova() {
        let cofre = Falso::com(&[(SERVICO, "u1", "segredo-novo"), (SERVICO_ANTIGO, "u1", "segredo-antigo")]);
        assert_eq!(ler_do(&cofre, "u1").as_deref(), Some("segredo-novo"));
    }

    #[test]
    fn sem_nenhuma_entrada_nao_ha_sessao() {
        let cofre = Falso::default();
        assert_eq!(ler_do(&cofre, "u1"), None);
        assert!(!cofre.tem(SERVICO, "u1"));
    }

    #[test]
    fn sair_apaga_as_duas_e_o_login_nao_ressuscita() {
        let cofre = Falso::com(&[(SERVICO, "u1", "novo"), (SERVICO_ANTIGO, "u1", "antigo")]);
        apagar_com("u1", |s, c| cofre.apagar(s, c)).unwrap();
        assert!(!cofre.tem(SERVICO, "u1"));
        assert!(!cofre.tem(SERVICO_ANTIGO, "u1"));
        assert_eq!(ler_do(&cofre, "u1"), None);
    }

    #[test]
    fn permissao_negada_na_entrada_antiga_so_pede_para_entrar_de_novo() {
        let mut cofre = Falso::com(&[(SERVICO_ANTIGO, "u1", "segredo-antigo")]);
        cofre.negados = vec![SERVICO_ANTIGO.into()];
        assert_eq!(ler_do(&cofre, "u1"), None, "sem permissão, não há sessão");
        assert!(cofre.tem(SERVICO_ANTIGO, "u1"), "e nada foi perdido");
    }

    #[test]
    fn sem_poder_gravar_a_nova_a_sessao_antiga_ainda_vale() {
        let mut cofre = Falso::com(&[(SERVICO_ANTIGO, "u1", "segredo-antigo")]);
        cofre.travados = vec![SERVICO.into()];
        assert_eq!(ler_do(&cofre, "u1").as_deref(), Some("segredo-antigo"));
        assert!(!cofre.tem(SERVICO, "u1"));
    }
}

#[cfg(all(test, windows))]
mod testes_do_windows {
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

    #[test]
    fn quem_estava_conectado_no_icarus_continua_no_ignis() {
        let conta = format!("teste-antigo-{}", std::process::id());
        super::sistema::guardar(super::SERVICO_ANTIGO, &conta, "antigo").unwrap();
        assert_eq!(super::ler(&conta).as_deref(), Some("antigo"));
        assert_eq!(super::sistema::ler(super::SERVICO, &conta).as_deref(), Some("antigo"), "devia ter copiado");
        super::apagar(&conta).unwrap();
        assert_eq!(super::ler(&conta), None, "o login encerrado voltou");
        assert_eq!(super::sistema::ler(super::SERVICO_ANTIGO, &conta), None);
    }
}
