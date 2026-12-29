//! Diferenças entre macOS, Windows e Linux ficam todas aqui.

use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::OnceLock;
use std::time::Duration;

pub fn home_dir() -> Option<PathBuf> {
    let var = if cfg!(windows) { "USERPROFILE" } else { "HOME" };
    std::env::var_os(var).filter(|v| !v.is_empty()).map(PathBuf::from)
}

/// Caminho para mostrar e para passar a outros programas.
/// No Windows, `canonicalize` devolve `\\?\C:\...`, que o git e o cmd não aceitam.
pub fn plain(p: &Path) -> PathBuf {
    dunce::simplified(p).to_path_buf()
}

/// Caminho como a interface usa: sempre com `/`, que o Windows também aceita.
pub fn shown(p: &Path) -> String {
    let text = p.display().to_string();
    if cfg!(windows) { text.replace('\\', "/") } else { text }
}

/// Variável de ambiente que vale alguma coisa.
fn env_dir(nome: &str) -> Option<PathBuf> {
    std::env::var_os(nome).filter(|v| !v.is_empty()).map(PathBuf::from)
}

/// Pastas onde git, gh e claude costumam estar. Apps abertos pelo Finder têm um PATH curto.
fn extra_dirs() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Some(home) = home_dir() {
        dirs.push(home.join(".local").join("bin"));
    }
    if cfg!(windows) {
        if let Some(appdata) = env_dir("APPDATA") {
            dirs.push(appdata.join("npm"));
        }
    } else {
        dirs.push("/opt/homebrew/bin".into());
        dirs.push("/usr/local/bin".into());
    }
    dirs
}

/// Junta pastas num PATH, sem repetir e sem caminho relativo, que dependeria da pasta atual.
fn join(dirs: impl IntoIterator<Item = PathBuf>) -> OsString {
    let mut out: Vec<PathBuf> = Vec::new();
    for dir in dirs {
        if dir.is_absolute() && !out.contains(&dir) {
            out.push(dir);
        }
    }
    std::env::join_paths(&out).unwrap_or_else(|_| std::env::var_os("PATH").unwrap_or_default())
}

/// PATH do app, mais as pastas extras e o que o shell do usuário já tenha contado.
/// Não pergunta nada a ninguém: pode ser chamado a qualquer hora.
fn basic_path() -> OsString {
    let current = std::env::var_os("PATH").unwrap_or_default();
    let do_shell = SHELL_PATH.get().cloned().flatten().unwrap_or_default();
    join(extra_dirs().into_iter().chain(std::env::split_paths(&current)).chain(std::env::split_paths(&do_shell)))
}

/// PATH para passar aos programas que o IGNIS abre: inclui o Node dos gerenciadores de versão.
pub fn search_path() -> OsString {
    join(std::env::split_paths(&basic_path()).chain(node_dirs().iter().cloned()))
}

/// PATH de quem roda dentro de um projeto: a versão do `.nvmrc` na frente, quando instalada.
pub fn project_path(projeto: &Path) -> OsString {
    join(nvmrc_dir(projeto).into_iter().chain(std::env::split_paths(&search_path())))
}

/// Nome deste computador, para a pessoa saber de onde veio uma versão.
pub fn computador() -> String {
    let saida = |programa: &str, args: &[&str]| {
        let out = background(programa).args(args).output().ok().filter(|o| o.status.success())?;
        Some(String::from_utf8_lossy(&out.stdout).trim().to_string())
    };
    let nome = if cfg!(windows) {
        std::env::var("COMPUTERNAME").ok()
    } else if cfg!(target_os = "macos") {
        saida("scutil", &["--get", "ComputerName"])
    } else {
        std::env::var("IGNIS_COMPUTADOR").ok().or_else(|| saida("hostname", &[]))
    };
    // Vai em nome de arquivo e no cabeçalho dos bots.
    let limpo: String = nome.unwrap_or_default().chars().filter(|c| c.is_alphanumeric() || " -_".contains(*c)).take(40).collect();
    if limpo.trim().is_empty() { "este computador".into() } else { limpo.trim().to_string() }
}

/// Procura um programa, na ordem: PATH do app, PATH do shell do usuário (uma única vez)
/// e, por fim, as pastas conhecidas de nvm, fnm e Volta.
pub fn find(name: &str) -> Option<PathBuf> {
    let achar = |path: &OsString| std::env::split_paths(path).map(|dir| dir.join(name)).find(|p| p.is_file());
    if let Some(found) = achar(&basic_path()) {
        return Some(found);
    }
    if let Some(found) = shell_path().and_then(|p| achar(p)) {
        return Some(found);
    }
    node_dirs().iter().map(|dir| dir.join(name)).find(|p| p.is_file())
}

/// Comando em segundo plano. Fica num grupo de processos só dele, para `kill_tree` encerrar
/// junto tudo o que ele abrir. No Windows, evita que uma janela preta pisque a cada chamada.
pub fn background(program: impl AsRef<std::ffi::OsStr>) -> Command {
    let mut cmd = Command::new(program);
    cmd.env("PATH", search_path());
    // Ler o status não deve disputar o repositório com o git que você usa no terminal.
    cmd.env("GIT_OPTIONAL_LOCKS", "0");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
    }
    cmd
}

/// Programa e primeiros argumentos para abrir o Claude Code.
pub fn claude_command() -> Vec<OsString> {
    let names: &[&str] = if cfg!(windows) { &["claude.exe", "claude.cmd"] } else { &["claude"] };
    for name in names {
        if let Some(found) = find(name) {
            return launch_line(&found);
        }
    }
    vec!["claude".into()]
}

/// A instalação por npm no Windows é um script `.cmd`, que precisa do cmd.exe.
/// O `call` evita que o cmd remova as aspas quando há espaços no caminho.
fn launch_line(program: &Path) -> Vec<OsString> {
    if program.extension().is_some_and(|e| e.eq_ignore_ascii_case("cmd")) {
        ["cmd.exe", "/d", "/c", "call"]
            .into_iter()
            .map(OsString::from)
            .chain([program.as_os_str().to_owned()])
            .collect()
    } else {
        vec![program.as_os_str().to_owned()]
    }
}

// ---------- Node (nvm, fnm e Volta) ----------

/// Uma versão do Node instalada por um gerenciador, e a pasta com o executável.
#[derive(Clone, Debug, PartialEq, Eq)]
struct NodeVersion {
    versao: String,
    bin: PathBuf,
}

/// "v20.11.0" vira (20, 11, 0). Texto como "lts/iron" não é versão.
fn numero(texto: &str) -> Option<(u32, u32, u32)> {
    let limpo = texto.trim().trim_start_matches(['v', 'V']);
    if limpo.is_empty() || limpo.len() > 20 {
        return None;
    }
    let mut partes = limpo.split('.');
    let mut numeros = [0u32; 3];
    for lugar in numeros.iter_mut() {
        match partes.next() {
            Some(p) => *lugar = p.parse::<u32>().ok()?,
            None => break,
        }
    }
    if partes.next().is_some() { None } else { Some((numeros[0], numeros[1], numeros[2])) }
}

/// Versões dentro de uma raiz no formato `<raiz>/<versão>/<dentro>`.
fn versoes_em(raiz: &Path, dentro: &[&str]) -> Vec<NodeVersion> {
    let Ok(itens) = std::fs::read_dir(raiz) else { return Vec::new() };
    itens
        .flatten()
        .filter_map(|item| {
            let nome = item.file_name().to_string_lossy().trim_start_matches(['v', 'V']).to_string();
            numero(&nome)?;
            let bin = dentro.iter().fold(item.path(), |p, parte| p.join(parte));
            bin.is_dir().then_some(NodeVersion { versao: nome, bin })
        })
        .collect()
}

/// Onde cada gerenciador guarda as versões. Só leitura: o IGNIS não baixa nem instala nada.
fn raizes() -> Vec<(PathBuf, &'static [&'static str])> {
    let home = home_dir().unwrap_or_default();
    let mut raizes: Vec<(PathBuf, &'static [&'static str])> = Vec::new();
    if cfg!(windows) {
        // nvm-windows guarda `v20.11.0/node.exe` direto na pasta dele.
        let nvm = env_dir("NVM_HOME").or_else(|| env_dir("APPDATA").map(|a| a.join("nvm")));
        raizes.extend(nvm.map(|p| (p, &[] as &[&str])));
        for base in ["APPDATA", "LOCALAPPDATA"].iter().filter_map(|v| env_dir(v)) {
            raizes.push((base.join("fnm").join("node-versions"), &["installation"]));
        }
        let volta = env_dir("VOLTA_HOME").or_else(|| env_dir("LOCALAPPDATA").map(|a| a.join("Volta")));
        raizes.extend(volta.map(|p| (p.join("tools").join("image").join("node"), &[] as &[&str])));
    } else {
        let nvm = env_dir("NVM_DIR").unwrap_or_else(|| home.join(".nvm"));
        raizes.push((nvm.join("versions").join("node"), &["bin"]));
        let fnm = env_dir("FNM_DIR").into_iter().chain([
            home.join(".local").join("share").join("fnm"),
            home.join("Library").join("Application Support").join("fnm"),
            home.join(".fnm"),
        ]);
        raizes.extend(fnm.map(|p| (p.join("node-versions"), &["installation", "bin"] as &[&str])));
        let volta = env_dir("VOLTA_HOME").unwrap_or_else(|| home.join(".volta"));
        raizes.push((volta.join("tools").join("image").join("node"), &["bin"]));
    }
    raizes
}

/// Pastas que já apontam para um Node pronto, sem passar pela lista de versões.
fn diretas() -> Vec<PathBuf> {
    let home = home_dir().unwrap_or_default();
    if cfg!(windows) {
        let volta = env_dir("VOLTA_HOME").or_else(|| env_dir("LOCALAPPDATA").map(|a| a.join("Volta")));
        // NVM_SYMLINK é a versão que o nvm-windows deixou em uso.
        env_dir("NVM_SYMLINK").into_iter().chain(volta.map(|p| p.join("bin"))).collect()
    } else {
        let volta = env_dir("VOLTA_HOME").unwrap_or_else(|| home.join(".volta"));
        let fnm = env_dir("FNM_DIR").unwrap_or_else(|| home.join(".local").join("share").join("fnm"));
        vec![volta.join("bin"), fnm.join("aliases").join("default").join("bin")]
    }
}

/// Versões instaladas, da mais nova para a mais velha. Olha o disco uma vez só.
fn node_versions() -> &'static [NodeVersion] {
    static CACHE: OnceLock<Vec<NodeVersion>> = OnceLock::new();
    CACHE.get_or_init(|| {
        let mut todas: Vec<NodeVersion> = raizes().iter().flat_map(|(raiz, dentro)| versoes_em(raiz, dentro)).collect();
        todas.sort_by_key(|v| std::cmp::Reverse(numero(&v.versao).unwrap_or_default()));
        todas.dedup_by(|a, b| a.bin == b.bin);
        todas
    })
}

/// Todas as pastas de Node conhecidas, na ordem de preferência.
fn node_dirs() -> &'static [PathBuf] {
    static CACHE: OnceLock<Vec<PathBuf>> = OnceLock::new();
    CACHE.get_or_init(|| {
        let mut dirs: Vec<PathBuf> = diretas().into_iter().filter(|d| d.is_dir()).collect();
        dirs.extend(node_versions().iter().map(|v| v.bin.clone()));
        dirs
    })
}

/// Versão pedida no `.nvmrc`. Apelidos como `lts/iron` não são versão e ficam de fora.
fn pedido_do_nvmrc(texto: &str) -> Option<String> {
    let linha = texto.lines().find(|l| !l.trim().is_empty())?.trim().trim_start_matches(['v', 'V']);
    numero(linha).map(|_| linha.to_string())
}

/// A versão instalada mais nova que começa pela pedida: "20" aceita "20.11.0".
fn combinar(pedido: &str, instaladas: &[NodeVersion]) -> Option<PathBuf> {
    let alvo = numero(pedido)?;
    let partes = pedido.trim().trim_start_matches(['v', 'V']).split('.').count();
    instaladas
        .iter()
        .filter(|v| {
            let Some(tem) = numero(&v.versao) else { return false };
            tem.0 == alvo.0 && (partes < 2 || tem.1 == alvo.1) && (partes < 3 || tem.2 == alvo.2)
        })
        .max_by_key(|v| numero(&v.versao).unwrap_or_default())
        .map(|v| v.bin.clone())
}

/// Pasta do Node que o projeto pede no `.nvmrc`, quando essa versão está instalada aqui.
pub fn nvmrc_dir(projeto: &Path) -> Option<PathBuf> {
    let texto = std::fs::read_to_string(projeto.join(".nvmrc")).ok()?;
    combinar(&pedido_do_nvmrc(&texto)?, node_versions())
}

/// Caminho de `node`, `npm` ou `npx`, respeitando o `.nvmrc` do projeto.
/// Nunca devolve um executável de dentro da pasta do projeto.
pub fn node_tool(name: &str, projeto: Option<&Path>) -> Result<PathBuf, String> {
    let nomes: Vec<String> = if cfg!(windows) {
        [".exe", ".cmd"].iter().map(|ext| format!("{name}{ext}")).collect()
    } else {
        vec![name.to_string()]
    };
    let de_fora = |p: &PathBuf| projeto.is_none_or(|dir| !p.starts_with(dir));
    let do_nvmrc = projeto.and_then(nvmrc_dir);
    for nome in &nomes {
        if let Some(bin) = &do_nvmrc {
            let caminho = bin.join(nome);
            if caminho.is_file() {
                return Ok(caminho);
            }
        }
        if let Some(caminho) = find(nome).filter(de_fora) {
            return Ok(caminho);
        }
    }
    Err(format!(
        "Não encontrei o {name} neste computador. Instale o Node.js 20 ou mais novo (nodejs.org, nvm, fnm ou Volta) e abra o IGNIS de novo."
    ))
}

// ---------- PATH do shell do usuário ----------

/// Separa o PATH do que o shell imprime ao abrir (avisos, boas-vindas, prompt).
const MARCA: &str = "IGNIS-PATH:";
/// Perguntar ao shell não pode segurar a tela: passou disso, o IGNIS segue sem ele.
const ESPERA: Duration = Duration::from_secs(4);

static SHELL_PATH: OnceLock<Option<OsString>> = OnceLock::new();

/// PATH do shell de login do usuário, perguntado uma única vez e só quando faltou alguma coisa.
/// No Windows ninguém abre shell: lá as pastas conhecidas bastam.
fn shell_path() -> Option<&'static OsString> {
    SHELL_PATH
        .get_or_init(|| {
            if cfg!(windows) {
                return None;
            }
            let shell = std::env::var_os("SHELL").map(PathBuf::from).filter(|s| s.is_absolute() && s.is_file())?;
            let fish = shell.file_name().is_some_and(|n| n == "fish");
            // O fish guarda o PATH como lista; os outros, separado por ':'.
            let script = if fish {
                format!("printf '%s%s\\n' '{MARCA}' (string join : $PATH)")
            } else {
                format!("printf '%s%s\\n' '{MARCA}' \"$PATH\"")
            };
            // -l e -i: é no arquivo do shell interativo que nvm, fnm e Volta costumam entrar.
            perguntar_ao_shell(&shell, &["-l", "-i", "-c", &script], ESPERA)
        })
        .as_ref()
}

/// Abre o shell na pasta pessoal (nunca na do projeto) e lê o PATH que ele imprimir.
fn perguntar_ao_shell(shell: &Path, args: &[&str], espera: Duration) -> Option<OsString> {
    let mut cmd = background(shell);
    cmd.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    if let Some(home) = home_dir() {
        cmd.current_dir(home);
    }
    let filho = cmd.spawn().ok()?;
    let pid = filho.id();
    let (manda, recebe) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let _ = manda.send(filho.wait_with_output().ok().map(|o| o.stdout));
    });
    let saida = match recebe.recv_timeout(espera) {
        Ok(Some(saida)) => saida,
        // Demorou ou falhou: o IGNIS segue com o que já sabe.
        Ok(None) => return None,
        Err(_) => {
            kill_tree(pid);
            return None;
        }
    };
    caminhos_do_shell(&String::from_utf8_lossy(&saida))
}

/// Pega o PATH depois da marca e joga fora caminho relativo, que poderia vir da pasta do projeto.
fn caminhos_do_shell(saida: &str) -> Option<OsString> {
    let linha = saida.lines().filter_map(|l| l.split_once(MARCA)).map(|(_, path)| path.trim()).next_back()?;
    let dirs: Vec<PathBuf> = std::env::split_paths(linha).filter(|p| p.is_absolute()).collect();
    if dirs.is_empty() { None } else { std::env::join_paths(&dirs).ok() }
}

// ---------- Encerrar um processo e os filhos dele ----------

/// Encerra um processo e os filhos dele: pede para sair, espera pouco e força.
/// No Mac e no Linux vale para o grupo de processos; no Windows, para a árvore toda.
pub fn kill_tree(pid: u32) {
    if cfg!(windows) {
        let _ = background("taskkill").args(["/PID", &pid.to_string(), "/T", "/F"]).output();
        return;
    }
    #[cfg(unix)]
    unix::kill_tree(pid);
}

#[cfg(unix)]
mod unix {
    use std::time::Duration;

    unsafe extern "C" {
        fn kill(pid: i32, sig: i32) -> i32;
        fn getpgid(pid: i32) -> i32;
        fn getpgrp() -> i32;
    }

    const SIGTERM: i32 = 15;
    const SIGKILL: i32 = 9;
    /// Tempo que um processo educado tem para fechar o que abriu.
    const ESPERA: Duration = Duration::from_millis(800);

    /// Quem receber o sinal: negativo é o grupo inteiro. `None` quando mexer ali seria perigoso.
    pub fn alvo(pid: u32) -> Option<i32> {
        let pid = i32::try_from(pid).ok()?;
        // 0 seria "o meu próprio grupo" e 1 é o processo que segura o sistema.
        if pid <= 1 {
            return None;
        }
        // -1: esse processo já terminou. Sem alvo, ninguém de fora corre risco.
        let grupo = unsafe { getpgid(pid) };
        if grupo <= 1 || grupo == unsafe { getpgrp() } {
            return None;
        }
        // Só o grupo que começou neste pid; se ele não é o líder, vai só o processo.
        Some(if grupo == pid { -pid } else { pid })
    }

    fn sinal(alvo: i32, sig: i32) -> bool {
        unsafe { kill(alvo, sig) == 0 }
    }

    pub fn kill_tree(pid: u32) {
        let Some(alvo) = alvo(pid) else { return };
        if !sinal(alvo, SIGTERM) {
            return;
        }
        let fim = std::time::Instant::now() + ESPERA;
        while std::time::Instant::now() < fim {
            // Sinal 0 não mexe em ninguém: só diz se ainda há alguém ali.
            if !sinal(alvo, 0) {
                return;
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        sinal(alvo, SIGKILL);
    }

    /// Esse processo (ou grupo) ainda existe? Usado pelos testes.
    #[cfg(test)]
    pub fn vivo(pid: u32) -> bool {
        i32::try_from(pid).is_ok_and(|p| sinal(p, 0))
    }

    /// Só o pedido educado de sair, para os testes compararem com o que `kill_tree` faz.
    #[cfg(test)]
    pub fn pedir_para_sair(pid: u32) {
        sinal(pid as i32, SIGTERM);
    }
}

/// PowerShell do Windows: o 7 se estiver instalado, senão o que vem no sistema.
pub fn windows_shell() -> PathBuf {
    std::env::split_paths(&search_path())
        .map(|dir| dir.join("pwsh.exe"))
        .find(|p| p.is_file())
        .unwrap_or_else(|| "powershell.exe".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Pasta temporária com nome só deste teste.
    fn scratch(nome: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ignis-{nome}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    /// Finge um gerenciador com as versões pedidas e devolve as pastas `bin`.
    fn instalar(raiz: &Path, versoes: &[&str]) -> Vec<NodeVersion> {
        for v in versoes {
            std::fs::create_dir_all(raiz.join(v).join("bin")).unwrap();
        }
        versoes_em(raiz, &["bin"])
    }

    #[test]
    fn caminho_simples_nao_tem_prefixo_verbatim() {
        let shown = plain(&std::env::temp_dir().canonicalize().unwrap());
        assert!(!shown.display().to_string().starts_with(r"\\?\"));
        assert!(shown.is_dir());
    }

    #[test]
    fn script_cmd_passa_pelo_cmd_exe() {
        let line = launch_line(Path::new("claude.cmd"));
        assert_eq!(line[0], "cmd.exe");
        assert_eq!(line.last().unwrap(), "claude.cmd");
        assert_eq!(launch_line(Path::new("claude.exe")).len(), 1);
    }

    #[test]
    fn path_nao_repete_pasta_nem_aceita_caminho_relativo() {
        let dir = scratch("path");
        let relativo = PathBuf::from("node_modules/.bin");
        let juntos = join([dir.clone(), relativo, dir.clone()]);
        let lista: Vec<PathBuf> = std::env::split_paths(&juntos).collect();
        assert_eq!(lista, vec![dir.clone()]);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn versao_entende_numero_e_recusa_apelido() {
        assert_eq!(numero("v20.11.0"), Some((20, 11, 0)));
        assert_eq!(numero("22"), Some((22, 0, 0)));
        assert_eq!(numero("lts/iron"), None);
        assert_eq!(numero(""), None);
        assert_eq!(numero("20.11.0.1"), None);
    }

    #[test]
    fn nvmrc_com_versao_instalada_escolhe_a_pasta_dela() {
        let dir = scratch("nvmrc-instalada");
        let instaladas = instalar(&dir.join("versions"), &["v20.11.0", "v20.19.4", "v22.1.0"]);
        assert_eq!(pedido_do_nvmrc("20\n").as_deref(), Some("20"));
        // "20" aceita a 20 mais nova; "20.11" fica presa na 20.11.
        let bin = |v: &str| dir.join("versions").join(v).join("bin");
        assert_eq!(combinar("20", &instaladas), Some(bin("v20.19.4")));
        assert_eq!(combinar("20.11.0", &instaladas), Some(bin("v20.11.0")));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn nvmrc_com_versao_que_falta_ou_texto_invalido_nao_escolhe_nada() {
        let dir = scratch("nvmrc-sem");
        let instaladas = instalar(&dir.join("versions"), &["v20.11.0"]);
        // Versão não instalada: segue a busca normal, sem erro.
        assert_eq!(combinar("18", &instaladas), None);
        assert_eq!(combinar("20.12", &instaladas), None);
        // Texto que não é versão: o arquivo é ignorado.
        assert_eq!(pedido_do_nvmrc("lts/iron\n"), None);
        assert_eq!(pedido_do_nvmrc("  \n"), None);
        assert_eq!(pedido_do_nvmrc("node"), None);

        // E pelo arquivo mesmo, numa pasta de projeto de mentira.
        let projeto = dir.join("projeto");
        std::fs::create_dir_all(&projeto).unwrap();
        std::fs::write(projeto.join(".nvmrc"), "lts/iron\n").unwrap();
        assert_eq!(nvmrc_dir(&projeto), None);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn versoes_so_contam_pastas_que_existem() {
        let dir = scratch("versoes");
        std::fs::create_dir_all(dir.join("v18.0.0")).unwrap(); // sem bin: não vale
        std::fs::create_dir_all(dir.join("lixo").join("bin")).unwrap(); // não é versão
        let achadas = instalar(&dir, &["v20.1.0"]);
        assert_eq!(achadas.len(), 1);
        assert_eq!(achadas[0].versao, "20.1.0");
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Prova com o PATH curto que o Finder dá a um app. Depende do Node deste computador,
    /// por isso só roda quando pedido. Veja `docs/CONTINUAR.md` para o comando.
    #[cfg(unix)]
    #[test]
    #[ignore = "depende do Node instalado neste computador"]
    fn acha_o_node_com_o_path_curto_do_finder() {
        let node = node_tool("node", None).expect("o Node tem de aparecer mesmo com o PATH do Finder");
        println!("PATH recebido: {:?}", std::env::var_os("PATH"));
        println!("node encontrado em: {}", node.display());
        assert!(node.is_file());

        // E o `.nvmrc` com a versão que está instalada aqui manda na escolha.
        let versao = node_versions().first().expect("alguma versão instalada").versao.clone();
        let projeto = scratch("finder-nvmrc");
        std::fs::write(projeto.join(".nvmrc"), format!("{versao}\n")).unwrap();
        let escolhido = node_tool("node", Some(&projeto)).unwrap();
        println!(".nvmrc {versao} -> {}", escolhido.display());
        assert!(escolhido.display().to_string().contains(&versao));
        let _ = std::fs::remove_dir_all(&projeto);
    }

    #[test]
    fn node_que_nao_existe_devolve_erro_em_portugues() {
        let erro = node_tool("node-que-nao-existe", None).unwrap_err();
        assert!(erro.contains("Não encontrei") && erro.contains("Node.js"));
    }

    // ---------- Shell do usuário ----------

    #[test]
    fn path_do_shell_vem_depois_da_marca() {
        let saida = format!("Bem-vindo!\nwarning: algo\n{MARCA}/opt/um:/opt/dois\n");
        let path = caminhos_do_shell(&saida).unwrap();
        let dirs: Vec<PathBuf> = std::env::split_paths(&path).collect();
        assert_eq!(dirs, vec![PathBuf::from("/opt/um"), PathBuf::from("/opt/dois")]);
        // Caminho relativo não entra.
        assert_eq!(caminhos_do_shell(&format!("{MARCA}node_modules/.bin\n")), None);
        // Sem a marca, não há PATH nenhum.
        assert_eq!(caminhos_do_shell("só lixo\n"), None);
    }

    #[cfg(unix)]
    #[test]
    fn shell_lento_que_falha_ou_so_imprime_lixo_nao_atrapalha() {
        let sh = Path::new("/bin/sh");
        let marca = MARCA;
        // Lixo antes do PATH: ainda assim dá certo.
        let bom = format!("echo 'oi, tudo bem?'; printf '%s%s\\n' '{marca}' '/opt/um:/opt/dois'");
        let path = perguntar_ao_shell(sh, &["-c", &bom], Duration::from_secs(10)).unwrap();
        assert_eq!(std::env::split_paths(&path).count(), 2);

        // Demora demais: devolve nada, dentro do tempo combinado.
        let inicio = std::time::Instant::now();
        assert_eq!(perguntar_ao_shell(sh, &["-c", "sleep 30"], Duration::from_millis(300)), None);
        assert!(inicio.elapsed() < Duration::from_secs(5));

        // Falhou: também devolve nada.
        assert_eq!(perguntar_ao_shell(sh, &["-c", "echo erro >&2; exit 1"], Duration::from_secs(10)), None);
        // Só lixo, sem a marca.
        assert_eq!(perguntar_ao_shell(sh, &["-c", "echo lixo"], Duration::from_secs(10)), None);
        // Shell que nem existe.
        assert_eq!(perguntar_ao_shell(Path::new("/bin/nao-existe-mesmo"), &["-c", "echo"], Duration::from_secs(1)), None);
    }

    // ---------- Encerrar processo e filhos ----------

    #[cfg(unix)]
    fn esperar_morrer(pids: &[u32]) -> bool {
        let fim = std::time::Instant::now() + Duration::from_secs(5);
        while std::time::Instant::now() < fim {
            if pids.iter().all(|p| !unix::vivo(*p)) {
                return true;
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        false
    }

    /// Abre `sh` com um filho e um neto; devolve o processo e os pids que ele anotou.
    #[cfg(unix)]
    fn arvore(nome: &str, trap: &str) -> (std::process::Child, PathBuf, PathBuf) {
        let dir = scratch(nome);
        let (filho, neto) = (dir.join("filho.pid"), dir.join("neto.pid"));
        let script = format!(
            "sh -c '{trap} while :; do sleep 0.2; done & echo $! > {neto}; echo $$ > {filho}; wait' & \
             while :; do sleep 0.2; done",
            neto = neto.display(),
            filho = filho.display()
        );
        let pai = background("/bin/sh").arg("-c").arg(script).spawn().unwrap();
        let fim = std::time::Instant::now() + Duration::from_secs(5);
        while std::time::Instant::now() < fim && (!filho.is_file() || !neto.is_file()) {
            std::thread::sleep(Duration::from_millis(20));
        }
        (pai, filho, neto)
    }

    #[cfg(unix)]
    fn ler_pid(arquivo: &Path) -> u32 {
        std::fs::read_to_string(arquivo).unwrap().trim().parse().unwrap()
    }

    #[cfg(unix)]
    #[test]
    fn encerrar_leva_filho_e_neto_junto() {
        let (mut pai, filho, neto) = arvore("arvore", "");
        let (pid_pai, pid_filho, pid_neto) = (pai.id(), ler_pid(&filho), ler_pid(&neto));
        assert!(unix::vivo(pid_neto), "o neto tem de estar vivo antes");

        kill_tree(pid_pai);
        let _ = pai.wait();
        assert!(esperar_morrer(&[pid_pai, pid_filho, pid_neto]), "ninguém pode sobrar");
        let _ = std::fs::remove_dir_all(filho.parent().unwrap());
    }

    #[cfg(unix)]
    #[test]
    fn filho_que_ignora_o_pedido_de_sair_e_forcado() {
        // O neto fica surdo ao SIGTERM: só o SIGKILL resolve.
        let (mut pai, filho, neto) = arvore("teimoso", r#"trap "" TERM;"#);
        let (pid_pai, pid_filho, pid_neto) = (pai.id(), ler_pid(&filho), ler_pid(&neto));

        // Só pedir não resolve com ele: é isso que o SIGKILL do fim tem de cobrir.
        unix::pedir_para_sair(pid_neto);
        std::thread::sleep(Duration::from_millis(300));
        assert!(unix::vivo(pid_neto), "este teste precisa de um filho que ignore o pedido de sair");

        kill_tree(pid_pai);
        let _ = pai.wait();
        assert!(esperar_morrer(&[pid_pai, pid_filho, pid_neto]), "o teimoso tem de ser forçado");
        let _ = std::fs::remove_dir_all(filho.parent().unwrap());
    }

    #[cfg(unix)]
    #[test]
    fn nunca_encerra_o_proprio_ignis_nem_pid_0_ou_1() {
        assert_eq!(unix::alvo(0), None);
        assert_eq!(unix::alvo(1), None);
        assert_eq!(unix::alvo(std::process::id()), None, "o grupo do próprio IGNIS fica de fora");
        // Processo que já terminou: sem alvo, não acerta quem herdou o número.
        let mut morto = background("/bin/sh").arg("-c").arg("exit 0").spawn().unwrap();
        let pid = morto.id();
        let _ = morto.wait();
        assert_eq!(unix::alvo(pid), None);
    }
}
