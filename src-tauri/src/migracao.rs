//! Mudança de nome: os dados saem de `~/.config/minicode` e passam para `~/.config/ignis`.
//!
//! Roda uma vez, no começo de `run()`, antes do amostrador de uso, dos agentes e das janelas,
//! porque tudo isso já grava na pasta. A pasta antiga nunca é alterada: a cópia vai para uma
//! pasta provisória ao lado e só então é renomeada, e o marcador `migrado.json` é o que diz
//! que a cópia terminou inteira. Se algo falhar, o app segue esta sessão com a pasta antiga,
//! avisa na tela e tenta de novo na próxima abertura: ele nunca abre vazio em silêncio.
//!
//! Tudo aqui recebe a pasta pessoal por parâmetro, para o teste nunca tocar na pasta de verdade.

use std::fs;
use std::path::{Path, PathBuf};

/// Onde os dados ficavam no Icarus. Nunca é alterada nem apagada.
pub const ANTIGA: &str = ".config/minicode";
/// Onde ficam a partir do IGNIS.
pub const NOVA: &str = ".config/ignis";
/// Gravado na pasta nova quando a cópia terminou inteira.
pub const MARCADOR: &str = "migrado.json";

/// Pasta de dados desta sessão e, quando a cópia não deu certo, o aviso para a tela.
pub struct Escolha {
    pub pasta: PathBuf,
    pub aviso: Option<String>,
}

/// Refeitos a cada abertura e com caminho absoluto dentro: copiados, apontariam para a pasta antiga.
fn refeito(nome: &str) -> bool {
    nome == "plugin" || nome == "claude-settings.json" || nome.starts_with("statusline.")
}

/// Travas do Chrome dos bots. No Mac são atalhos para um endereço, não arquivos: uma cópia simples
/// falharia neles. O Chrome os refaz sozinho.
fn trava_do_chrome(nome: &str) -> bool {
    nome.starts_with("Singleton")
}

/// Decide com qual pasta o app trabalha nesta sessão, copiando a antiga se ainda for preciso.
pub fn escolher_pasta(home: &Path) -> Escolha {
    let antiga = home.join(ANTIGA);
    let nova = home.join(NOVA);
    // Já migrou antes, ou nunca houve pasta antiga: nada a copiar.
    if nova.join(MARCADOR).is_file() || !antiga.is_dir() {
        return Escolha { pasta: nova, aviso: None };
    }
    match migrar(&antiga, &nova) {
        Ok(()) => Escolha { pasta: nova, aviso: None },
        Err(e) => Escolha {
            aviso: Some(format!(
                "Não consegui copiar seus dados de {} para {}: {e}. O IGNIS está usando a pasta antiga \
                 nesta sessão e tenta de novo na próxima vez que abrir.",
                antiga.display(),
                nova.display()
            )),
            pasta: antiga,
        },
    }
}

fn migrar(antiga: &Path, nova: &Path) -> Result<(), String> {
    if nova.is_dir() {
        // A pasta nova já existe sem o marcador: completa o que falta, sem sobrescrever nada.
        copiar(antiga, nova, true)?;
        return marcar(nova);
    }
    // Pasta provisória ao lado, com o número deste processo no nome: se outra abertura estiver
    // copiando ao mesmo tempo, cada uma mexe só na sua. Uma sobra de tentativa interrompida
    // tem o mesmo nome e é refeita do zero.
    let provisoria = nova.with_extension(format!("copiando-{}", std::process::id()));
    let _ = fs::remove_dir_all(&provisoria);
    let feito = copiar(antiga, &provisoria, true)
        .and_then(|()| marcar(&provisoria))
        .and_then(|()| fs::rename(&provisoria, nova).map_err(|e| erro(nova, &e)));
    if feito.is_err() {
        // Só a provisória que esta abertura criou sai; a antiga fica intacta.
        let _ = fs::remove_dir_all(&provisoria);
    }
    feito
}

fn marcar(pasta: &Path) -> Result<(), String> {
    let json = format!("{{\"de\": \"{ANTIGA}\", \"versao\": 1}}\n");
    let arquivo = pasta.join(MARCADOR);
    fs::write(&arquivo, json).map_err(|e| erro(&arquivo, &e))
}

/// Copia o conteúdo de `de` para `para`, sem sobrescrever nada que já esteja lá.
/// `raiz` é o nível de cima da pasta de dados, o único onde ficam os arquivos refeitos.
fn copiar(de: &Path, para: &Path, raiz: bool) -> Result<(), String> {
    fs::create_dir_all(para).map_err(|e| erro(para, &e))?;
    for item in fs::read_dir(de).map_err(|e| erro(de, &e))? {
        let item = item.map_err(|e| erro(de, &e))?;
        let nome = item.file_name();
        let texto = nome.to_string_lossy();
        if trava_do_chrome(&texto) || (raiz && refeito(&texto)) {
            continue;
        }
        let origem = item.path();
        let destino = para.join(&nome);
        let tipo = fs::symlink_metadata(&origem).map_err(|e| erro(&origem, &e))?.file_type();
        if tipo.is_dir() {
            copiar(&origem, &destino, false)?;
        } else if destino.exists() {
            continue;
        } else if tipo.is_symlink() {
            // Atalho: vale o conteúdo apontado. Quebrado, não há o que copiar e ele não faz falta.
            let _ = fs::copy(&origem, &destino);
        } else {
            fs::copy(&origem, &destino).map_err(|e| erro(&origem, &e))?;
        }
    }
    Ok(())
}

fn erro(caminho: &Path, e: &std::io::Error) -> String {
    format!("{}: {e}", caminho.display())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;
    use std::sync::atomic::{AtomicU32, Ordering};

    static N: AtomicU32 = AtomicU32::new(0);

    /// Uma pasta pessoal de mentira, só deste teste.
    fn casa(nome: &str) -> PathBuf {
        let n = N.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!("ignis-migracao-{nome}-{}-{n}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn escrever(base: &Path, caminho: &str, texto: &str) {
        let p = base.join(caminho);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, texto).unwrap();
    }

    /// Tudo o que há dentro da pasta, caminho relativo e conteúdo, para comparar duas pastas.
    fn conteudo(base: &Path) -> BTreeMap<String, String> {
        fn andar(base: &Path, dir: &Path, saida: &mut BTreeMap<String, String>) {
            let Ok(itens) = fs::read_dir(dir) else { return };
            for item in itens.flatten() {
                let p = item.path();
                let rel = p.strip_prefix(base).unwrap().to_string_lossy().to_string();
                let tipo = fs::symlink_metadata(&p).unwrap().file_type();
                if tipo.is_dir() {
                    saida.insert(format!("{rel}/"), String::new());
                    andar(base, &p, saida);
                } else if tipo.is_symlink() {
                    saida.insert(rel, format!("-> {}", fs::read_link(&p).unwrap().display()));
                } else {
                    saida.insert(rel, fs::read_to_string(&p).unwrap_or_default());
                }
            }
        }
        let mut saida = BTreeMap::new();
        andar(base, base, &mut saida);
        saida
    }

    /// Uma pasta antiga com um pedaço de cada coisa que o app guarda.
    fn pasta_cheia(home: &Path) -> PathBuf {
        let antiga = home.join(ANTIGA);
        escrever(&antiga, "notas/ideias.md", "uma anotação");
        escrever(&antiga, "notas/arquivadas/velha.md", "anotação arquivada");
        escrever(&antiga, "kanban.md", "- [ ] tarefa");
        escrever(&antiga, "daily/2026-12-28.md", "o que fiz hoje");
        escrever(&antiga, "skills/revisar.md", "uma skill");
        escrever(&antiga, "perfis.json", "{\"perfis\": []}");
        escrever(&antiga, "conta.json", "{\"id\": \"u1\", \"email\": \"x@y.z\"}");
        escrever(&antiga, "nuvem.json", "{\"api_key\": \"k\", \"project_id\": \"p\"}");
        escrever(&antiga, "sincronia/u1.json", "{\"indice\": {}}");
        escrever(&antiga, "sincronia/u1/preferencias", "{\"termFonte\": 13}");
        escrever(&antiga, "copias/2026-12-28/kanban.md", "cópia de segurança");
        escrever(&antiga, "bots/b1/bot.md", "a função do bot");
        escrever(&antiga, "bots/b1/memoria.md", "o que o bot lembra");
        escrever(&antiga, "bots/b1/chrome/Default/Preferences", "{\"perfil\": 1}");
        escrever(&antiga, "bots-excluidos/b0/bot.md", "bot apagado");
        escrever(&antiga, "importados.txt", "um projeto já importado");
        escrever(&antiga, "claude-usage.json", "{\"uso\": 1}");
        escrever(&antiga, "claude-usage-history.jsonl", "{\"amostra\": 1}\n");
        // Refeitos na abertura, com caminho absoluto dentro: não vão.
        escrever(&antiga, "statusline.sh", "#!/bin/sh\n# caminho antigo aqui");
        escrever(&antiga, "statusline.ps1", "# caminho antigo aqui");
        escrever(&antiga, "claude-settings.json", "{\"statusLine\": {\"command\": \"/caminho/antigo\"}}");
        escrever(&antiga, "plugin/claude-plugin/plugin.json", "{\"name\": \"icarus\"}");
        antiga
    }

    #[test]
    fn copia_tudo_o_que_e_do_usuario_e_deixa_de_fora_o_que_e_refeito() {
        let home = casa("completa");
        pasta_cheia(&home);
        let antes = conteudo(&home.join(ANTIGA));

        let escolha = escolher_pasta(&home);
        assert_eq!(escolha.aviso, None);
        assert_eq!(escolha.pasta, home.join(NOVA));

        let nova = conteudo(&home.join(NOVA));
        for esperado in [
            "notas/ideias.md",
            "notas/arquivadas/velha.md",
            "kanban.md",
            "daily/2026-12-28.md",
            "skills/revisar.md",
            "perfis.json",
            "conta.json",
            "nuvem.json",
            "sincronia/u1.json",
            "sincronia/u1/preferencias",
            "copias/2026-12-28/kanban.md",
            "bots/b1/bot.md",
            "bots/b1/memoria.md",
            "bots/b1/chrome/Default/Preferences",
            "bots-excluidos/b0/bot.md",
            "importados.txt",
            "claude-usage.json",
            "claude-usage-history.jsonl",
        ] {
            assert_eq!(nova.get(esperado), antes.get(esperado), "faltou ou mudou: {esperado}");
        }
        for fora in ["statusline.sh", "statusline.ps1", "claude-settings.json", "plugin/", "plugin/claude-plugin/plugin.json"] {
            assert!(!nova.contains_key(fora), "não devia ter copiado: {fora}");
        }
        assert!(nova.contains_key(MARCADOR), "faltou o marcador");
        // A pasta antiga fica exatamente como estava.
        assert_eq!(conteudo(&home.join(ANTIGA)), antes);
    }

    #[test]
    fn a_segunda_abertura_nao_mexe_em_nada() {
        let home = casa("segunda");
        pasta_cheia(&home);
        escolher_pasta(&home);
        let depois_da_primeira = conteudo(&home.join(NOVA));

        let escolha = escolher_pasta(&home);
        assert_eq!(escolha.aviso, None);
        assert_eq!(conteudo(&home.join(NOVA)), depois_da_primeira);
    }

    #[test]
    fn o_que_o_usuario_mudou_ou_apagou_no_ignis_nao_volta() {
        let home = casa("mexida");
        pasta_cheia(&home);
        escolher_pasta(&home);
        let nova = home.join(NOVA);
        fs::write(nova.join("kanban.md"), "- [x] tarefa feita").unwrap();
        fs::remove_file(nova.join("notas/ideias.md")).unwrap();
        fs::remove_dir_all(nova.join("bots/b1")).unwrap();

        let escolha = escolher_pasta(&home);
        assert_eq!(escolha.aviso, None);
        assert_eq!(fs::read_to_string(nova.join("kanban.md")).unwrap(), "- [x] tarefa feita");
        assert!(!nova.join("notas/ideias.md").exists(), "a anotação apagada voltou");
        assert!(!nova.join("bots/b1").exists(), "o bot apagado voltou");
    }

    #[test]
    fn copia_interrompida_no_meio_e_refeita_do_zero() {
        let home = casa("interrompida");
        pasta_cheia(&home);
        // O que uma abertura derrubada no meio deixaria para trás.
        let provisoria = home.join(NOVA).with_extension(format!("copiando-{}", std::process::id()));
        escrever(&provisoria, "kanban.md", "metade de uma cópia");
        escrever(&provisoria, "lixo.md", "arquivo que nem existe na antiga");

        let escolha = escolher_pasta(&home);
        assert_eq!(escolha.aviso, None);
        assert!(!provisoria.exists(), "a provisória ficou para trás");
        let nova = home.join(NOVA);
        assert_eq!(fs::read_to_string(nova.join("kanban.md")).unwrap(), "- [ ] tarefa");
        assert!(!nova.join("lixo.md").exists(), "o lixo da cópia interrompida entrou");
    }

    #[test]
    fn pasta_ignis_ja_existente_e_completada_sem_sobrescrever() {
        let home = casa("ja-existe");
        pasta_cheia(&home);
        let nova = home.join(NOVA);
        escrever(&nova, "kanban.md", "o que já estava no ignis");
        escrever(&nova, "notas/so-nova.md", "anotação que só existe aqui");

        let escolha = escolher_pasta(&home);
        assert_eq!(escolha.aviso, None);
        assert_eq!(fs::read_to_string(nova.join("kanban.md")).unwrap(), "o que já estava no ignis");
        assert_eq!(fs::read_to_string(nova.join("notas/so-nova.md")).unwrap(), "anotação que só existe aqui");
        assert_eq!(fs::read_to_string(nova.join("notas/ideias.md")).unwrap(), "uma anotação");
        assert!(nova.join(MARCADOR).is_file(), "faltou o marcador");
    }

    #[test]
    fn falha_na_copia_usa_a_pasta_antiga_e_nao_perde_nada() {
        let home = casa("falha");
        let antiga = pasta_cheia(&home);
        let antes = conteudo(&antiga);
        // Um arquivo no lugar da pasta nova: a cópia não tem para onde ir.
        fs::write(home.join(NOVA), "não sou pasta").unwrap();

        let escolha = escolher_pasta(&home);
        assert_eq!(escolha.pasta, antiga, "devia seguir na pasta antiga");
        assert!(escolha.aviso.is_some(), "devia avisar na tela");
        assert_eq!(conteudo(&antiga), antes, "a pasta antiga foi mexida");
        let sobras: Vec<_> = fs::read_dir(home.join(".config"))
            .unwrap()
            .flatten()
            .map(|i| i.file_name().to_string_lossy().to_string())
            .filter(|n| n.starts_with("ignis.copiando"))
            .collect();
        assert!(sobras.is_empty(), "a provisória ficou para trás: {sobras:?}");
    }

    #[test]
    fn atalho_quebrado_do_chrome_nao_derruba_a_copia() {
        let home = casa("singleton");
        let antiga = pasta_cheia(&home);
        let perfil = antiga.join("bots/b1/chrome");
        #[cfg(unix)]
        std::os::unix::fs::symlink("lugar/que/nao/existe", perfil.join("SingletonLock")).unwrap();
        #[cfg(not(unix))]
        fs::write(perfil.join("SingletonLock"), "trava").unwrap();

        let escolha = escolher_pasta(&home);
        assert_eq!(escolha.aviso, None);
        let nova = home.join(NOVA);
        assert!(!nova.join("bots/b1/chrome/SingletonLock").exists(), "a trava do Chrome foi copiada");
        assert_eq!(fs::read_to_string(nova.join("bots/b1/chrome/Default/Preferences")).unwrap(), "{\"perfil\": 1}");
    }

    #[test]
    fn sem_pasta_antiga_o_app_ja_comeca_na_nova() {
        let home = casa("limpa");
        let escolha = escolher_pasta(&home);
        assert_eq!(escolha.pasta, home.join(NOVA));
        assert_eq!(escolha.aviso, None);
        assert!(!home.join(NOVA).exists(), "não precisa criar a pasta antes da hora");
    }
}
