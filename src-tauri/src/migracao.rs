//! Mudança de nome: os dados saem de `~/.config/minicode` e passam para `~/.config/ignis`.
//!
//! Roda uma vez, no começo de `run()`, antes do amostrador de uso, dos agentes e das janelas,
//! porque tudo isso já grava na pasta. A pasta antiga nunca é alterada: a cópia inteira vai para
//! uma pasta provisória ao lado e só então entra no lugar por um `rename`, mesmo quando já há uma
//! pasta nova (essa sai antes para uma reserva ao lado, e volta se a troca falhar). Assim nunca
//! existe pasta nova pela metade. O marcador `migrado.json` é o que diz que a cópia terminou
//! inteira. Se algo falhar, o app segue esta sessão com a pasta antiga,
//! avisa na tela e tenta de novo na próxima abertura: ele nunca abre vazio em silêncio.
//!
//! Tudo aqui recebe a pasta pessoal por parâmetro, para o teste nunca tocar na pasta de verdade.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// Onde os dados ficavam no Icarus. Nunca é alterada nem apagada.
pub const ANTIGA: &str = ".config/minicode";
/// Onde ficam a partir do IGNIS.
pub const NOVA: &str = ".config/ignis";
/// Gravado na pasta nova quando a cópia terminou inteira.
pub const MARCADOR: &str = "migrado.json";
/// O que dizer quando a cópia parou porque um arquivo estava aberto em outro programa.
const ARQUIVO_ABERTO: &str = "Um arquivo estava aberto em outro programa. Feche o Icarus e o navegador dos bots, e abra o IGNIS de novo.";

/// Pasta de dados desta sessão e, quando a cópia não deu certo, o aviso para a tela.
pub struct Escolha {
    pub pasta: PathBuf,
    pub aviso: Option<String>,
}

/// Refeitos a cada abertura e com caminho absoluto dentro: copiados, apontariam para a pasta antiga.
fn refeito(nome: &str) -> bool {
    // `claude-settings-<conta>.json`: um por conta do Claude, refeito a cada terminal aberto.
    nome == "plugin" || nome.starts_with("claude-settings") || nome.starts_with("statusline.")
}

/// Travas do Chrome dos bots, que ele refaz sozinho. No Mac são os `Singleton...`, atalhos para um
/// endereço e não arquivos: uma cópia simples falharia neles. No Windows é a `lockfile`, que fica
/// presa enquanto o navegador do bot está aberto e derrubaria a cópia inteira.
/// `lockfile` só é pulada na pasta do perfil, onde o Chrome a cria: um arquivo da pessoa com esse
/// nome, em qualquer outro lugar, é copiado como todos os outros.
fn trava_do_chrome(nome: &str, pasta: &Path) -> bool {
    nome.starts_with("Singleton") || (nome == "lockfile" && perfil_de_bot(pasta))
}

/// O que o Chrome de um bot guarda só para andar mais rápido e refaz sozinho. Podem ser centenas de
/// megabytes, e a cópia roda antes de a janela aparecer.
fn cache_do_chrome(nome: &str, pasta: &Path) -> bool {
    let mut partes = pasta.components().map(|c| c.as_os_str().to_string_lossy().into_owned());
    let bots = partes.next().is_some_and(|p| p == "bots" || p == "bots-excluidos");
    let navegador = partes.nth(1).is_some_and(|p| p == "navegador");
    bots && navegador
        && matches!(
            nome,
            "Cache" | "Code Cache" | "GPUCache" | "GrShaderCache" | "ShaderCache" | "GraphiteDawnCache" | "DawnGraphiteCache" | "DawnWebGPUCache"
                | "component_crx_cache" | "extensions_crx_cache" | "Crashpad"
        )
}

/// O que não vai na cópia, nem conta na conferência.
fn de_fora(nome: &str, pasta: &Path) -> bool {
    trava_do_chrome(nome, pasta) || cache_do_chrome(nome, pasta) || (pasta.as_os_str().is_empty() && refeito(nome))
}

/// `bots/<id>/navegador`, a pasta de dados do Chrome de um bot (ver `navegador::profile`).
/// `pasta` é o caminho desde o alto da pasta de dados.
fn perfil_de_bot(pasta: &Path) -> bool {
    let partes: Vec<String> = pasta.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect();
    let nomes: Vec<&str> = partes.iter().map(String::as_str).collect();
    matches!(nomes.as_slice(), ["bots" | "bots-excluidos", _, "navegador"])
}

/// Decide com qual pasta o app trabalha nesta sessão, copiando a antiga se ainda for preciso.
pub fn escolher_pasta(home: &Path) -> Escolha {
    escolher_com(home, &|| {})
}

/// `antes_de_trocar` roda no instante em que a pasta nova entra no lugar. Serve só para o teste
/// simular outra abertura do app terminando a cópia primeiro.
fn escolher_com(home: &Path, antes_de_trocar: &dyn Fn()) -> Escolha {
    // Antes de tudo, inclusive quando não há mais nada a copiar: senão a sobra de uma cópia
    // derrubada no meio ficaria no disco para sempre.
    limpar_sobras(home);
    let antiga = home.join(ANTIGA);
    let nova = home.join(NOVA);
    // Já migrou antes, ou nunca houve pasta antiga: nada a copiar.
    if nova.join(MARCADOR).is_file() || !antiga.is_dir() {
        return Escolha { pasta: nova, aviso: None };
    }
    match migrar(&antiga, &nova, antes_de_trocar) {
        Ok(aviso) => Escolha { pasta: nova, aviso },
        // Outra abertura do app pode ter feito a cópia enquanto esta tentava: se a pasta nova já
        // está pronta e marcada, é nela que se trabalha, e não há o que avisar.
        Err(_) if nova.join(MARCADOR).is_file() => Escolha { pasta: nova, aviso: None },
        Err(falha) => Escolha {
            aviso: Some(format!(
                "Não consegui copiar seus dados de {} para {}: {}. {}O IGNIS está usando a pasta antiga \
                 nesta sessão e tenta de novo na próxima vez que abrir.",
                antiga.display(),
                nova.display(),
                falha.texto,
                if falha.em_uso { format!("{ARQUIVO_ABERTO} ") } else { String::new() }
            )),
            pasta: antiga,
        },
    }
}

/// Apaga pasta provisória que ficou de uma abertura derrubada no meio da cópia. O nome leva o
/// número do processo, então a pasta de hoje nunca seria reaproveitada e a sobra (que pode ter
/// gigabytes) ficaria para sempre.
///
/// Sai só a sobra de um processo que já não existe. Enquanto o número do nome tiver dono, a pasta
/// é de outra abertura copiando agora e não se toca nela; se o sistema já tiver dado aquele número
/// a outro programa qualquer, a sobra fica mais uma vez, que é o lado seguro de errar.
///
/// A reserva `de-antes-<número>` não entra aqui: ela guarda o que havia na pasta nova e só sai
/// quando a conferência diz que está tudo na pasta nova.
fn limpar_sobras(home: &Path) {
    let nova = home.join(NOVA);
    let (Some(pasta), Some(nome)) = (nova.parent(), nova.file_name().and_then(|n| n.to_str())) else { return };
    let prefixo = format!("{nome}.copiando-");
    let Ok(itens) = fs::read_dir(pasta) else { return };
    for item in itens.flatten() {
        let Some(numero) = item.file_name().to_str().and_then(|n| n.strip_prefix(&prefixo)).map(String::from) else { continue };
        // Só algarismos: nome parecido, como `ignis.copiando-antigo` ou `ignis.copiando-12x`, fica.
        if numero.is_empty() || !numero.bytes().all(|b| b.is_ascii_digit()) {
            continue;
        }
        let Ok(pid) = numero.parse::<u32>() else { continue };
        if pid == std::process::id() || crate::platform::processo_existe(pid) {
            continue;
        }
        // Pasta de verdade: um atalho com esse nome é coisa da pessoa e não se toca nele.
        if !fs::symlink_metadata(item.path()).is_ok_and(|m| m.is_dir()) {
            continue;
        }
        // Falhar aqui não pode impedir o app de abrir: na pior das hipóteses, a sobra fica.
        let _ = fs::remove_dir_all(item.path());
    }
}

/// Tudo ou nada: a cópia inteira é montada numa pasta provisória, inclusive o que a pasta nova já
/// tiver, e só entra no lugar por um `rename`. Assim nunca existe uma pasta nova pela metade, que
/// na abertura seguinte faria as versões velhas ganharem das novas.
fn migrar(antiga: &Path, nova: &Path, antes_de_trocar: &dyn Fn()) -> Result<Option<String>, Falha> {
    // Pasta provisória ao lado, com o número deste processo no nome: se outra abertura estiver
    // copiando ao mesmo tempo, cada uma mexe só na sua. A sobra de uma abertura derrubada no meio
    // tem outro número e não serve de nada aqui: quem a apaga é `limpar_sobras`, no começo.
    let provisoria = nova.with_extension(format!("copiando-{}", std::process::id()));
    let _ = fs::remove_dir_all(&provisoria);
    let existia = nova.is_dir();
    let feito = (|| {
        fs::create_dir_all(&provisoria).map_err(|e| erro(&provisoria, &e))?;
        let limites = limites(&[antiga, nova, &provisoria]);
        // O que a pessoa já fez no IGNIS entra primeiro e, por isso, ganha: `copiar` nunca sobrescreve.
        if existia {
            copiar(nova, &provisoria, Path::new(""), &limites)?;
        }
        copiar(antiga, &provisoria, Path::new(""), &limites)?;
        marcar(&provisoria)?;
        antes_de_trocar();
        trocar(nova, &provisoria, existia)
    })();
    if feito.is_err() {
        // Só a provisória que esta abertura criou sai; a antiga fica intacta.
        let _ = fs::remove_dir_all(&provisoria);
    }
    feito
}

/// Põe a provisória no lugar da pasta nova. Quando já havia uma pasta nova, ela sai inteira para
/// uma reserva ao lado antes, e volta se a troca falhar no meio.
fn trocar(nova: &Path, provisoria: &Path, existia: bool) -> Result<Option<String>, Falha> {
    if !existia {
        // Aqui só cabe pasta nenhuma. O Mac recusa pôr uma pasta por cima de um arquivo, mas o
        // Windows, em disco sem `FileRenameInfoEx`, aceita e o arquivo da pessoa sumiria.
        if existe(nova) {
            return Err(Falha { texto: format!("{} já existe", nova.display()), em_uso: false });
        }
        return renomear(provisoria, nova).map(|()| None).map_err(|e| erro(nova, &e));
    }
    let reserva = nova.with_extension(format!("de-antes-{}", std::process::id()));
    if existe(&reserva) {
        return Err(Falha { texto: format!("{} já existe", reserva.display()), em_uso: false });
    }
    renomear(nova, &reserva).map_err(|e| erro(nova, &e))?;
    if let Err(e) = renomear(provisoria, nova) {
        // Desfaz o primeiro rename: a pasta nova volta a ser o que era.
        let _ = renomear(&reserva, nova);
        return Err(erro(nova, &e));
    }
    // A reserva só sai com tudo o que havia nela conferido dentro da pasta nova. Na dúvida, fica.
    if confere(&reserva, nova, Path::new("")) {
        let _ = fs::remove_dir_all(&reserva);
        return Ok(None);
    }
    Ok(Some(format!(
        "Seus dados agora estão em {}. O que já havia lá antes ficou guardado em {}, por segurança: \
         dá para apagar essa pasta quando quiser.",
        nova.display(),
        reserva.display()
    )))
}

/// Está tudo o que havia na reserva dentro da pasta nova? Só então dá para apagar a reserva.
/// O que a cópia deixa de fora de propósito não conta.
fn confere(reserva: &Path, nova: &Path, pasta: &Path) -> bool {
    let Ok(itens) = fs::read_dir(reserva) else { return false };
    for item in itens {
        let Ok(item) = item else { return false };
        let nome = item.file_name();
        let texto = nome.to_string_lossy();
        if de_fora(&texto, pasta) {
            continue;
        }
        let (de, para) = (item.path(), nova.join(&nome));
        let abaixo = pasta.join(&nome);
        let (Ok(aqui), Ok(la)) = (fs::symlink_metadata(&de), fs::symlink_metadata(&para)) else { return false };
        let igual = if aqui.file_type().is_symlink() {
            la.file_type().is_symlink() && fs::read_link(&de).ok() == fs::read_link(&para).ok()
        } else if aqui.is_dir() {
            la.is_dir() && confere(&de, &para, &abaixo)
        } else {
            la.is_file() && aqui.len() == la.len()
        };
        if !igual {
            return false;
        }
    }
    true
}

fn marcar(pasta: &Path) -> Result<(), Falha> {
    let json = format!("{{\"de\": \"{ANTIGA}\", \"versao\": 1}}\n");
    let arquivo = pasta.join(MARCADOR);
    fs::write(&arquivo, json).map_err(|e| erro(&arquivo, &e))
}

/// Copia o conteúdo de `de` para `para`, sem sobrescrever nada que já esteja lá.
/// `pasta` é onde isto está dentro da pasta de dados: vazio no nível de cima, o único onde ficam
/// os arquivos refeitos.
fn copiar(de: &Path, para: &Path, pasta: &Path, limites: &[PathBuf]) -> Result<(), Falha> {
    fs::create_dir_all(para).map_err(|e| erro(para, &e))?;
    for item in fs::read_dir(de).map_err(|e| erro(de, &e))? {
        let item = item.map_err(|e| erro(de, &e))?;
        let nome = item.file_name();
        let texto = nome.to_string_lossy();
        if de_fora(&texto, pasta) {
            continue;
        }
        let origem = item.path();
        let destino = para.join(&nome);
        let abaixo = pasta.join(&nome);
        let tipo = fs::symlink_metadata(&origem).map_err(|e| erro(&origem, &e))?.file_type();
        if tipo.is_symlink() {
            atalho(&origem, &destino, &abaixo, limites)?;
        } else if tipo.is_dir() {
            copiar(&origem, &destino, &abaixo, limites)?;
        } else if existe(&destino) {
            continue;
        } else {
            fs::copy(&origem, &destino).map_err(|e| erro(&origem, &e))?;
        }
    }
    Ok(())
}

/// Um atalho (symlink) vale pelo lugar para onde aponta, e esse lugar costuma ser de outro
/// programa: o Dropbox, um disco externo. Pasta: o atalho é refeito apontando para o mesmo lugar;
/// onde o sistema não deixa criar atalho (Windows sem permissão), vale o conteúdo. Arquivo: vale o
/// conteúdo, e não conseguir copiá-lo é erro. Só atalho quebrado é ignorado: não há o que copiar.
fn atalho(origem: &Path, destino: &Path, pasta: &Path, limites: &[PathBuf]) -> Result<(), Falha> {
    let Ok(alvo) = fs::metadata(origem) else { return Ok(()) };
    if existe(destino) {
        return Ok(());
    }
    if !alvo.is_dir() {
        return fs::copy(origem, destino).map(|_| ()).map_err(|e| erro(origem, &e));
    }
    let para_onde = apontado(origem);
    if atalho_de_pasta(&para_onde, destino).is_ok() {
        return Ok(());
    }
    // Sem poder refazer o atalho, vale o conteúdo. A não ser que ele contenha a própria pasta de
    // dados, porque aí a cópia entraria em si mesma sem fim.
    let real = fs::canonicalize(&para_onde).unwrap_or_else(|_| para_onde.clone());
    if limites.iter().any(|l| l.starts_with(&real)) {
        return Ok(());
    }
    copiar(&para_onde, destino, pasta, limites)
}

/// Para onde o atalho aponta, sempre em caminho absoluto.
fn apontado(atalho: &Path) -> PathBuf {
    let alvo = fs::read_link(atalho).unwrap_or_default();
    if alvo.is_absolute() {
        return alvo;
    }
    let completo = atalho.parent().unwrap_or(Path::new("")).join(alvo);
    fs::canonicalize(&completo).unwrap_or(completo)
}

#[cfg(unix)]
fn atalho_de_pasta(alvo: &Path, destino: &Path) -> std::io::Result<()> {
    std::os::unix::fs::symlink(alvo, destino)
}

#[cfg(windows)]
fn atalho_de_pasta(alvo: &Path, destino: &Path) -> std::io::Result<()> {
    std::os::windows::fs::symlink_dir(alvo, destino)
}

/// As pastas em que a cópia não pode entrar de novo, em caminho real, para barrar um atalho
/// que aponte para cima delas.
fn limites(pastas: &[&Path]) -> Vec<PathBuf> {
    pastas.iter().map(|p| fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf())).collect()
}

/// Há algo neste caminho, nem que seja um atalho quebrado? (`exists` segue o atalho e diria que não.)
fn existe(caminho: &Path) -> bool {
    fs::symlink_metadata(caminho).is_ok()
}

/// O que impediu a cópia. `em_uso` é o caso que a pessoa resolve sozinha: alguém está com o
/// arquivo aberto, e basta fechar tudo e abrir de novo.
struct Falha {
    texto: String,
    em_uso: bool,
}

fn erro(caminho: &Path, e: &std::io::Error) -> Falha {
    Falha { texto: format!("{}: {e}", caminho.display()), em_uso: em_uso(e) }
}

/// Erro de quem só precisa esperar: o arquivo está aberto em outro programa. No Windows são o
/// acesso negado e os códigos 32 e 33, que o antivírus e o Chrome produzem o tempo todo.
fn em_uso(e: &std::io::Error) -> bool {
    e.kind() == std::io::ErrorKind::PermissionDenied || (cfg!(windows) && matches!(e.raw_os_error(), Some(32 | 33)))
}

/// Quanto tempo, no total, vale insistir num `rename` que só esbarrou em arquivo aberto.
const INSISTIR: Duration = Duration::from_secs(2);

/// Renomeia, repetindo enquanto for arquivo em uso. No Windows, uma pasta recém-gravada pode
/// recusar o `rename` por alguns instantes, porque o antivírus ainda está lendo os arquivos dela.
fn renomear(de: &Path, para: &Path) -> std::io::Result<()> {
    insistindo(&mut || fs::rename(de, para), &|espera| std::thread::sleep(espera))
}

/// A repetição em si, separada para o teste não depender do antivírus de ninguém. A espera começa
/// curta e vai dobrando, até somar o limite.
fn insistindo(acao: &mut dyn FnMut() -> std::io::Result<()>, esperar: &dyn Fn(Duration)) -> std::io::Result<()> {
    let mut gasto = Duration::ZERO;
    let mut espera = Duration::from_millis(20);
    loop {
        // Qualquer outro erro é definitivo e vale na hora: insistir só esconderia o motivo.
        match acao() {
            Err(e) if em_uso(&e) && gasto + espera <= INSISTIR => esperar(espera),
            resultado => return resultado,
        }
        gasto += espera;
        espera = (espera * 2).min(Duration::from_millis(250));
    }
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
        escrever(&antiga, "claude-settings-c2.json", "{\"statusLine\": {\"command\": \"/caminho/antigo\"}}");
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
        for fora in ["statusline.sh", "statusline.ps1", "claude-settings.json", "claude-settings-c2.json", "plugin/", "plugin/claude-plugin/plugin.json"] {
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

    /// Um processo de verdade que já saiu, e outro que ainda está rodando. Serve para o teste
    /// das sobras ter números com dono e sem dono, em vez de chutar um número livre.
    /// No Windows quem espera é o `ping`: o `timeout` sai na hora quando não há teclado, como no CI.
    fn processo(dura: bool) -> std::process::Child {
        let (programa, args): (&str, [&str; 2]) =
            if cfg!(windows) { ("cmd", ["/c", if dura { "ping -n 30 127.0.0.1 >nul" } else { "exit" }]) } else { ("/bin/sh", ["-c", if dura { "sleep 30" } else { "exit 0" }]) };
        crate::platform::background(programa).args(args).spawn().unwrap()
    }

    #[test]
    fn sobra_de_abertura_que_morreu_sai_e_a_de_quem_ainda_copia_fica() {
        let home = casa("sobras");
        pasta_cheia(&home);
        let mut morto = processo(false);
        let pid_morto = morto.id();
        morto.wait().unwrap();
        let mut vivo = processo(true);
        let pid_vivo = vivo.id();
        assert!(crate::platform::processo_existe(pid_vivo) && !crate::platform::processo_existe(pid_morto));

        let provisoria = |pid: u32| home.join(NOVA).with_extension(format!("copiando-{pid}"));
        escrever(&provisoria(pid_morto), "kanban.md", "metade de uma cópia de quem já morreu");
        escrever(&provisoria(pid_vivo), "kanban.md", "a cópia que outra abertura está fazendo agora");
        // A reserva não é sobra de cópia: fica, mesmo sendo de um processo que já saiu.
        let reserva = home.join(NOVA).with_extension(format!("de-antes-{pid_morto}"));
        escrever(&reserva, "kanban.md", "o que havia na pasta nova");

        // Nome parecido que não é sobra nenhuma: fica como está.
        let parecido = home.join(NOVA).with_extension("copiando-antigo");
        escrever(&parecido, "kanban.md", "pasta da pessoa, com nome parecido");

        escolher_pasta(&home);
        assert!(!provisoria(pid_morto).exists(), "a sobra do processo que já saiu ficou no disco");
        assert!(provisoria(pid_vivo).is_dir(), "mexeu na pasta de outra abertura que ainda está copiando");
        assert!(reserva.is_dir(), "a reserva de segurança não podia sair daqui");
        assert!(parecido.is_dir(), "apagou uma pasta que só tem nome parecido");
        assert!(home.join(NOVA).join(MARCADOR).is_file(), "a migração desta abertura tinha de terminar");

        // Com a migração já feita (marcador no lugar), a abertura seguinte também limpa.
        escrever(&provisoria(pid_morto), "kanban.md", "outra sobra, agora com a migração já pronta");
        escolher_pasta(&home);
        assert!(!provisoria(pid_morto).exists(), "com o marcador presente a sobra ficou para trás");

        // Depois que esse processo sai, a abertura seguinte limpa a sobra dele também.
        crate::platform::kill_tree(pid_vivo);
        let _ = vivo.wait();
        escolher_pasta(&home);
        assert!(!provisoria(pid_vivo).exists(), "a sobra ficou mesmo depois de o processo sair");
    }

    /// Atalho com cara de sobra: é coisa da pessoa, não se apaga. Só onde dá para criar atalho.
    #[cfg(unix)]
    #[test]
    fn atalho_com_nome_de_sobra_nao_e_apagado() {
        let home = casa("sobra-atalho");
        pasta_cheia(&home);
        let mut morto = processo(false);
        let pid_morto = morto.id();
        morto.wait().unwrap();

        let destino = home.join("coisas-da-pessoa");
        escrever(&destino, "importante.md", "não pode sumir");
        let atalho = home.join(NOVA).with_extension(format!("copiando-{pid_morto}"));
        fs::create_dir_all(atalho.parent().unwrap()).unwrap();
        std::os::unix::fs::symlink(&destino, &atalho).unwrap();

        escolher_pasta(&home);
        assert!(fs::symlink_metadata(&atalho).is_ok(), "o atalho foi apagado");
        assert!(destino.join("importante.md").is_file(), "apagou o que estava do outro lado do atalho");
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
        let aviso = escolha.aviso.clone().unwrap_or_default();
        assert!(!aviso.is_empty(), "devia avisar na tela");
        assert!(!aviso.contains(ARQUIVO_ABERTO), "não é arquivo em uso, não adianta mandar fechar nada: {aviso}");
        assert_eq!(conteudo(&antiga), antes, "a pasta antiga foi mexida");
        let sobras: Vec<_> = fs::read_dir(home.join(".config"))
            .unwrap()
            .flatten()
            .map(|i| i.file_name().to_string_lossy().to_string())
            .filter(|n| n.starts_with("ignis."))
            .collect();
        assert!(sobras.is_empty(), "sobrou pasta de trabalho da migração: {sobras:?}");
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

    /// No Windows a trava do Chrome se chama `lockfile` e fica presa enquanto o navegador do bot
    /// está aberto. Só a da pasta do perfil é pulada: um arquivo da pessoa com esse nome vai junto.
    #[test]
    fn lockfile_fica_de_fora_so_na_pasta_do_navegador_do_bot() {
        let home = casa("lockfile");
        let antiga = pasta_cheia(&home);
        escrever(&antiga, "bots/b1/navegador/lockfile", "trava do Chrome");
        escrever(&antiga, "bots/b1/navegador/Default/Preferences", "{\"perfil\": 1}");
        escrever(&antiga, "bots/b1/lockfile", "arquivo da pessoa");
        escrever(&antiga, "notas/lockfile", "outro arquivo da pessoa");

        let escolha = escolher_pasta(&home);
        assert_eq!(escolha.aviso, None);
        let nova = home.join(NOVA);
        assert!(!nova.join("bots/b1/navegador/lockfile").exists(), "a trava do Chrome foi copiada");
        assert_eq!(fs::read_to_string(nova.join("bots/b1/navegador/Default/Preferences")).unwrap(), "{\"perfil\": 1}");
        assert_eq!(fs::read_to_string(nova.join("bots/b1/lockfile")).unwrap(), "arquivo da pessoa");
        assert_eq!(fs::read_to_string(nova.join("notas/lockfile")).unwrap(), "outro arquivo da pessoa");
        assert!(perfil_de_bot(Path::new("bots-excluidos/b0/navegador")));
        assert!(!perfil_de_bot(Path::new("bots/b1/navegador/Default")) && !perfil_de_bot(Path::new("")));
    }

    /// No Windows o antivírus segura por instantes os arquivos recém-gravados, e o `rename` falha
    /// por acesso negado. Insistir um pouco resolve; qualquer outro erro vale na hora.
    #[test]
    fn rename_preso_por_instantes_e_tentado_de_novo() {
        use std::cell::Cell;
        let preso = || std::io::Error::from(std::io::ErrorKind::PermissionDenied);
        let (tentativas, esperas) = (Cell::new(0u32), Cell::new(Duration::ZERO));
        let somar = |d: Duration| esperas.set(esperas.get() + d);

        // Falha duas vezes, na terceira vai.
        let feito = insistindo(
            &mut || {
                tentativas.set(tentativas.get() + 1);
                if tentativas.get() <= 2 { Err(preso()) } else { Ok(()) }
            },
            &somar,
        );
        assert!(feito.is_ok());
        assert_eq!((tentativas.get(), esperas.get() <= INSISTIR), (3, true));

        // Erro que não é de arquivo em uso: nem tenta de novo.
        tentativas.set(0);
        let outro = insistindo(
            &mut || {
                tentativas.set(tentativas.get() + 1);
                Err(std::io::Error::from(std::io::ErrorKind::NotFound))
            },
            &somar,
        );
        assert!(outro.is_err() && tentativas.get() == 1);

        // Preso o tempo todo: desiste dentro do limite e devolve o erro, sem esconder o motivo.
        (tentativas.set(0), esperas.set(Duration::ZERO));
        let nunca = insistindo(
            &mut || {
                tentativas.set(tentativas.get() + 1);
                Err(preso())
            },
            &somar,
        );
        assert_eq!(nunca.unwrap_err().kind(), std::io::ErrorKind::PermissionDenied);
        assert!(tentativas.get() > 2, "desistiu na primeira: {}", tentativas.get());
        assert!(esperas.get() <= INSISTIR, "esperou demais: {:?}", esperas.get());
    }

    /// A troca que falha no meio não pode deixar a pessoa sem a pasta nova que ela já tinha.
    #[test]
    fn troca_que_falha_devolve_a_pasta_nova_como_estava() {
        let home = casa("desfaz");
        let nova = home.join(NOVA);
        escrever(&nova, "kanban.md", "o que já estava no ignis");
        escrever(&nova, "bots/b1/bot.md", "a função do bot");
        let antes = conteudo(&nova);
        // Uma provisória que não existe: o segundo rename falha depois de a pasta nova já ter saído.
        let falha = trocar(&nova, &home.join(".config/ignis.nao-existe"), true);

        assert!(falha.is_err(), "devia falhar");
        assert_eq!(conteudo(&nova), antes, "a pasta nova não voltou ao que era");
        let sobras: Vec<_> = fs::read_dir(home.join(".config"))
            .unwrap()
            .flatten()
            .map(|i| i.file_name().to_string_lossy().to_string())
            .filter(|n| n.starts_with("ignis."))
            .collect();
        assert!(sobras.is_empty(), "a reserva ficou para trás: {sobras:?}");
    }

    /// Arquivo preso por outro programa: o aviso tem de dizer o que a pessoa pode fazer.
    #[test]
    #[cfg(unix)]
    fn aviso_de_arquivo_em_uso_diz_o_que_fazer() {
        use std::os::unix::fs::PermissionsExt;
        let home = casa("preso");
        let antiga = pasta_cheia(&home);
        // Um arquivo que não dá para ler é, para a cópia, o mesmo que um arquivo aberto no Windows.
        let travado = antiga.join("conta.json");
        fs::set_permissions(&travado, fs::Permissions::from_mode(0o000)).unwrap();
        // O administrador (root) lê tudo: ali não há como simular um arquivo preso.
        if fs::read(&travado).is_ok() {
            return;
        }

        let escolha = escolher_pasta(&home);
        let aviso = escolha.aviso.clone().unwrap_or_default();
        fs::set_permissions(&travado, fs::Permissions::from_mode(0o644)).unwrap();
        assert_eq!(escolha.pasta, antiga);
        assert!(aviso.contains(ARQUIVO_ABERTO), "o aviso não diz o que fazer: {aviso}");
    }

    /// O mesmo no Windows, com o arquivo preso de verdade: é o que acontece com o Icarus aberto.
    #[test]
    #[cfg(windows)]
    fn arquivo_preso_no_windows_avisa_e_a_abertura_seguinte_copia_tudo() {
        use std::os::windows::fs::OpenOptionsExt;
        let home = casa("preso-windows");
        let antiga = pasta_cheia(&home);
        let antes = conteudo(&antiga);
        let preso = fs::OpenOptions::new().read(true).share_mode(0).open(antiga.join("conta.json")).unwrap();

        let escolha = escolher_pasta(&home);
        let aviso = escolha.aviso.unwrap_or_default();
        assert_eq!(escolha.pasta, antiga, "devia seguir na pasta antiga");
        assert!(aviso.contains(ARQUIVO_ABERTO), "o aviso não diz o que fazer: {aviso}");
        assert!(!home.join(NOVA).exists(), "sobrou uma pasta nova pela metade");

        drop(preso);
        let escolha = escolher_pasta(&home);
        assert_eq!((escolha.pasta, escolha.aviso), (home.join(NOVA), None));
        assert_eq!(fs::read_to_string(home.join(NOVA).join("conta.json")).unwrap(), antes["conta.json"]);
        assert_eq!(conteudo(&antiga), antes, "a pasta antiga foi mexida");
    }

    #[test]
    fn cache_do_navegador_do_bot_fica_e_o_login_vai() {
        let home = casa("cache");
        let antiga = pasta_cheia(&home);
        escrever(&antiga, "bots/b1/navegador/Default/Cache/Cache_Data/data_0", "pesado");
        escrever(&antiga, "bots/b1/navegador/ShaderCache/index", "pesado");
        escrever(&antiga, "bots/b1/navegador/Default/Network/Cookies", "o login");
        escrever(&antiga, "bots/b1/navegador/Local State", "a chave do login");
        // Fora do navegador de um bot, uma pasta com esse nome é da pessoa.
        escrever(&antiga, "notas/Cache/x.md", "anotação");
        let escolha = escolher_pasta(&home);
        assert_eq!(escolha.aviso, None);
        let bot = home.join(NOVA).join("bots/b1/navegador");
        assert!(!bot.join("Default/Cache").exists() && !bot.join("ShaderCache").exists());
        assert!(bot.join("Default/Network/Cookies").is_file() && bot.join("Local State").is_file());
        assert!(home.join(NOVA).join("notas/Cache/x.md").is_file());
    }

    /// Um atalho de pasta é comum em quem deixa as anotações no Dropbox ou num disco externo.
    #[test]
    #[cfg(unix)]
    fn atalho_de_pasta_continua_apontando_para_o_mesmo_lugar() {
        use std::os::unix::fs::symlink;
        let home = casa("atalho");
        let antiga = pasta_cheia(&home);
        // As anotações moram fora da pasta de dados; `notas` é só um atalho para lá.
        let fora = home.join("Dropbox/notas");
        fs::create_dir_all(&fora).unwrap();
        fs::write(fora.join("ideias.md"), "uma anotação na nuvem").unwrap();
        fs::remove_dir_all(antiga.join("notas")).unwrap();
        symlink(&fora, antiga.join("notas")).unwrap();
        // Um arquivo também pode ser atalho, e aí vale o conteúdo dele.
        let conta = home.join("Dropbox/conta.json");
        fs::write(&conta, "{\"id\": \"u1\", \"email\": \"x@y.z\"}").unwrap();
        fs::remove_file(antiga.join("conta.json")).unwrap();
        symlink(&conta, antiga.join("conta.json")).unwrap();
        // Atalho quebrado, sem ser trava do Chrome: só ele pode ser ignorado em silêncio.
        symlink(home.join("lugar/que/nao/existe"), antiga.join("perdido.json")).unwrap();

        let escolha = escolher_pasta(&home);
        assert_eq!(escolha.aviso, None);
        let nova = home.join(NOVA);

        let notas = nova.join("notas");
        assert!(fs::symlink_metadata(&notas).unwrap().file_type().is_symlink(), "a pasta virou cópia, e não atalho");
        assert_eq!(fs::read_link(&notas).unwrap(), fora, "o atalho tinha de apontar para o mesmo lugar");
        assert_eq!(fs::read_to_string(notas.join("ideias.md")).unwrap(), "uma anotação na nuvem");

        let copia = nova.join("conta.json");
        assert!(fs::symlink_metadata(&copia).unwrap().file_type().is_file(), "o arquivo devia vir pelo conteúdo");
        assert_eq!(fs::read_to_string(&copia).unwrap(), "{\"id\": \"u1\", \"email\": \"x@y.z\"}");

        assert!(!existe(&nova.join("perdido.json")), "o atalho quebrado não tinha nada para trazer");
        // E nada disso mexeu no que está fora da pasta de dados.
        assert_eq!(fs::read_to_string(fora.join("ideias.md")).unwrap(), "uma anotação na nuvem");
    }

    /// Com a pasta nova já existente, uma cópia que falha no meio não pode deixar metade lá dentro:
    /// na abertura seguinte, os arquivos já copiados fariam a versão velha ganhar da editada.
    #[test]
    #[cfg(unix)]
    fn falha_com_a_pasta_nova_ja_existente_nao_deixa_nada_pela_metade() {
        use std::os::unix::fs::PermissionsExt;
        let home = casa("metade");
        let antiga = pasta_cheia(&home);
        let nova = home.join(NOVA);
        escrever(&nova, "kanban.md", "o que já estava no ignis");
        escrever(&nova, "notas/so-nova.md", "anotação que só existe aqui");
        let nova_antes = conteudo(&nova);
        // Um arquivo da pasta antiga que não dá para ler derruba a cópia no meio.
        let travado = antiga.join("skills/revisar.md");
        fs::set_permissions(&travado, fs::Permissions::from_mode(0o000)).unwrap();
        if fs::read(&travado).is_ok() {
            return;
        }

        let escolha = escolher_pasta(&home);
        assert_eq!(escolha.pasta, antiga, "devia seguir na pasta antiga");
        assert!(escolha.aviso.is_some(), "devia avisar na tela");
        assert_eq!(conteudo(&nova), nova_antes, "a pasta nova ficou pela metade");

        // A sessão seguiu na pasta antiga e a pessoa trabalhou nela.
        fs::set_permissions(&travado, fs::Permissions::from_mode(0o644)).unwrap();
        fs::write(antiga.join("daily/2026-12-28.md"), "o que fiz depois do erro").unwrap();

        let escolha = escolher_pasta(&home);
        assert_eq!(escolha.pasta, nova);
        assert_eq!(
            fs::read_to_string(nova.join("daily/2026-12-28.md")).unwrap(),
            "o que fiz depois do erro",
            "o trabalho feito na pasta antiga depois do erro não chegou"
        );
        assert_eq!(fs::read_to_string(nova.join("kanban.md")).unwrap(), "o que já estava no ignis");
        assert_eq!(fs::read_to_string(nova.join("notas/so-nova.md")).unwrap(), "anotação que só existe aqui");
        assert!(nova.join(MARCADOR).is_file());
    }

    /// Dois cliques no ícone: não há trava de instância única, então as duas aberturas copiam.
    #[test]
    fn duas_aberturas_ao_mesmo_tempo_e_a_que_perde_usa_a_pasta_pronta() {
        let home = casa("corrida");
        pasta_cheia(&home);
        let nova = home.join(NOVA);
        let outra = nova.clone();
        // A outra abertura termina a cópia bem na hora da troca desta.
        let escolha = escolher_com(&home, &move || {
            fs::create_dir_all(&outra).unwrap();
            fs::write(outra.join("kanban.md"), "- [ ] tarefa").unwrap();
            fs::write(outra.join(MARCADOR), "{\"de\": \".config/minicode\", \"versao\": 1}\n").unwrap();
        });

        assert_eq!(escolha.pasta, nova, "devia usar a pasta que a outra abertura deixou pronta");
        assert_eq!(escolha.aviso, None, "não é erro nenhum: a cópia foi feita");
        assert!(nova.join(MARCADOR).is_file());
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
