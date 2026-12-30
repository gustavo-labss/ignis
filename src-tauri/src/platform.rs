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

/// Grava um arquivo que só o dono lê, mesmo quando ele já existia. Para o que leva login,
/// chave ou token: o conteúdo nunca chega a existir no disco com a permissão larga.
///
/// No Unix é modo 0600, apertado antes de o conteúdo entrar. No Windows não há modo: o arquivo
/// herda as permissões da pasta de dados do IGNIS, que fica dentro do perfil da pessoa, onde por
/// padrão só ela e quem administra a máquina entram.
pub fn escrever_so_do_dono(arquivo: &Path, conteudo: &str) -> std::io::Result<()> {
    use std::io::Write;
    let mut abrir = std::fs::OpenOptions::new();
    abrir.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        abrir.mode(0o600);
    }
    let mut f = abrir.open(arquivo)?;
    // `mode` vale só para arquivo novo: o que já existia manteria a permissão antiga.
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        f.set_permissions(std::fs::Permissions::from_mode(0o600))?;
    }
    f.write_all(conteudo.as_bytes())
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

/// Os subcomandos que mostram o conteúdo dos arquivos. Só eles aceitam `--no-ext-diff` e
/// `--no-textconv`.
const MOSTRAM_CONTEUDO: [&str; 8] = ["diff", "diff-files", "diff-index", "diff-tree", "log", "show", "blame", "grep"];

/// Os subcomandos que olham o estado do trabalho e aceitam `--ignore-submodules`.
const OLHAM_O_TRABALHO: [&str; 2] = ["status", "diff"];

/// Onde o git procura hook nas leituras do IGNIS: um lugar sem nada dentro. No Unix `/dev/null`
/// não é pasta, e o git desiste. No Windows não existe `/dev/null`, então vale uma pasta vazia
/// do próprio IGNIS — dentro do perfil da pessoa, e não a temporária, onde qualquer um escreve.
#[cfg(not(windows))]
fn sem_hooks() -> PathBuf {
    PathBuf::from("/dev/null")
}

#[cfg(windows)]
fn sem_hooks() -> PathBuf {
    static PASTA: OnceLock<PathBuf> = OnceLock::new();
    PASTA
        .get_or_init(|| {
            let pasta = crate::status_dir().unwrap_or_else(|_| std::env::temp_dir()).join("sem-hooks");
            let _ = std::fs::create_dir_all(&pasta);
            pasta
        })
        .clone()
}

/// Os valores que o `git lfs install` escreve, com e sem `--skip-smudge`. O Git LFS posto só
/// neste repositório (`--local`) continua trabalhando quando é exatamente ele; qualquer outro
/// valor é desligado, porque aí o comando foi escolhido por quem montou a pasta.
const LFS_COMO_ELE_VEM: [(&str, [&str; 2]); 3] = [
    ("clean", ["git-lfs clean -- %f", "git-lfs clean -- %f"]),
    ("smudge", ["git-lfs smudge -- %f", "git-lfs smudge --skip -- %f"]),
    ("process", ["git-lfs filter-process", "git-lfs filter-process --skip"]),
];

/// O que precisa ser desligado em cada filtro que o IGNIS não reconhece.
const DESLIGAR_O_FILTRO: [(&str, &str); 4] =
    [("clean", ""), ("smudge", ""), ("process", ""), ("required", "false")];

/// A configuração do próprio repositório, lida uma vez. Devolve `(escopo, chave, valor)`.
///
/// `None` quando não dá para ler ou para entender a resposta. Um nome de filtro pode ter byte que
/// não é UTF-8, e trocá-lo pelo sinal de pergunta mandaria a trava para um nome que não existe:
/// nesse caso a leitura não acontece, em vez de acontecer sem trava.
fn config_do_repo(repo: &Path) -> Option<Vec<(String, String, String)>> {
    let mut cmd = background("git");
    cmd.env("LC_ALL", "C").env("GIT_TERMINAL_PROMPT", "0");
    cmd.stdin(Stdio::null());
    cmd.arg("-C").arg(repo);
    // `config` não roda filtro nem hook: dá para perguntar antes de ligar as travas.
    cmd.args(["config", "--show-scope", "-z", "--get-regexp", r"^(filter|hook|lfs)\."]);
    let saida = cmd.output().ok()?;
    let texto = String::from_utf8(saida.stdout).ok()?;
    let mut linhas = texto.split('\0');
    let mut achados = Vec::new();
    while let (Some(escopo), Some(resto)) = (linhas.next(), linhas.next()) {
        if escopo.is_empty() {
            break;
        }
        let (chave, valor) = resto.split_once('\n').unwrap_or((resto, ""));
        achados.push((escopo.to_string(), chave.to_string(), valor.to_string()));
    }
    Some(achados)
}

/// Onde ficam os arquivos de configuração do repositório aberto. `.git` é pasta no clone comum e
/// arquivo com `gitdir:` dentro no worktree; no worktree a configuração `local` continua no lugar
/// apontado por `commondir`.
fn arquivos_de_config(repo: &Path) -> Option<Vec<PathBuf>> {
    let marca = repo.join(".git");
    let pasta = if std::fs::metadata(&marca).ok()?.is_dir() {
        marca
    } else {
        let destino = std::fs::read_to_string(&marca).ok()?;
        let destino = Path::new(destino.strip_prefix("gitdir:")?.trim()).to_path_buf();
        if destino.is_absolute() { destino } else { repo.join(destino) }
    };
    let mut arquivos = vec![pasta.join("config"), pasta.join("config.worktree")];
    if let Ok(comum) = std::fs::read_to_string(pasta.join("commondir")) {
        let comum = Path::new(comum.trim()).to_path_buf();
        arquivos.push(if comum.is_absolute() { comum } else { pasta.join(comum) }.join("config"));
    }
    Some(arquivos)
}

/// Data e tamanho de cada arquivo de configuração do repositório. Muda o arquivo, muda a marca.
///
/// `None` quando a configuração traz outro arquivo com `include`: esse outro não entra na marca.
/// Aí não há lembrança, e cada leitura pergunta de novo.
fn marca_da_config(repo: &Path) -> Option<Vec<Option<(std::time::SystemTime, u64)>>> {
    let mut marcas = Vec::new();
    for arq in arquivos_de_config(repo)? {
        let Ok(dados) = std::fs::read(&arq) else {
            marcas.push(None);
            continue;
        };
        if traz_outro_arquivo(&dados) {
            return None;
        }
        marcas.push(std::fs::metadata(&arq).ok().and_then(|d| Some((d.modified().ok()?, d.len()))));
    }
    Some(marcas)
}

/// A configuração tem seção `[include]` ou `[includeIf ...]`?
fn traz_outro_arquivo(dados: &[u8]) -> bool {
    String::from_utf8_lossy(dados).lines().any(|linha| {
        let linha = linha.trim_start();
        linha.starts_with('[') && linha[1..].trim_start().to_ascii_lowercase().starts_with("include")
    })
}

/// Quanto tempo a configuração lida continua valendo. Uma tela do IGNIS faz várias leituras
/// seguidas — estado, ramos, histórico, diff — e sem isto cada uma pagaria o seu próprio
/// `git config`, que num repositório grande é um terço do tempo da leitura.
const VALIDADE_DA_CONFIG: Duration = Duration::from_millis(500);

type Lembranca = std::collections::HashMap<PathBuf, (std::time::Instant, Vec<Option<(std::time::SystemTime, u64)>>, Vec<(String, String)>)>;

/// O que foi lido da configuração na última leitura da tela.
fn lembranca() -> &'static std::sync::Mutex<Lembranca> {
    static LEMBRANCA: OnceLock<std::sync::Mutex<Lembranca>> = OnceLock::new();
    LEMBRANCA.get_or_init(Default::default)
}

/// Os ajustes que desligam o que o repositório aberto escolheu e viraria programa rodando numa
/// leitura: filtro de conteúdo, hook por configuração e extensão do LFS.
///
/// Só o que está na configuração do próprio repositório (`local` e `worktree`) é desligado: o que
/// a pessoa pôs na configuração dela continua valendo, senão o Git LFS e o proxy dela parariam.
///
/// O que foi lido vale por [`VALIDADE_DA_CONFIG`] e só enquanto os arquivos de configuração
/// estiverem do mesmo jeito: qualquer mudança neles manda ler de novo na hora.
fn travas_do_repo(repo: &Path) -> Option<Vec<(String, String)>> {
    let marca = marca_da_config(repo);
    let agora = std::time::Instant::now();
    if let (Some(marca), Ok(mut lembradas)) = (&marca, lembranca().lock()) {
        lembradas.retain(|_, (quando, _, _)| agora.duration_since(*quando) < VALIDADE_DA_CONFIG);
        if let Some((_, antes, travas)) = lembradas.get(repo) {
            if antes == marca {
                return Some(travas.clone());
            }
        }
    }
    let travas = ler_as_travas(repo)?;
    if let (Some(marca), Ok(mut lembradas)) = (marca, lembranca().lock()) {
        lembradas.insert(repo.to_path_buf(), (agora, marca, travas.clone()));
    }
    Some(travas)
}

/// O repositório aberto tem filtro de conteúdo próprio (git-crypt, nbstripout e parecidos)?
///
/// As leituras do IGNIS não rodam esse filtro, então o que está na pasta pode parecer diferente do
/// que está guardado sem estar: quem mostra o resultado de uma mudança precisa poder dizer isso.
pub fn tem_filtro_do_repo(repo: &Path) -> bool {
    travas_do_repo(repo).is_some_and(|travas| travas.iter().any(|(chave, _)| chave.starts_with("filter.")))
}

fn ler_as_travas(repo: &Path) -> Option<Vec<(String, String)>> {
    use std::collections::{BTreeMap, BTreeSet};
    let mut filtros: BTreeMap<String, BTreeMap<String, String>> = BTreeMap::new();
    let mut hooks: BTreeSet<String> = BTreeSet::new();
    let mut extensoes: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    for (escopo, chave, valor) in config_do_repo(repo)? {
        if escopo != "local" && escopo != "worktree" {
            continue;
        }
        // O nome pode ter ponto dentro (`filter.a.b.clean` é o filtro `a.b`), então o corte é
        // pela direita: o campo é o pedaço depois do último ponto, e todo o resto é o nome.
        if let Some(resto) = chave.strip_prefix("lfs.extension.") {
            if let Some((nome, campo)) = resto.rsplit_once('.') {
                extensoes.entry(nome.to_string()).or_default().insert(campo.to_string());
            }
        } else if let Some(resto) = chave.strip_prefix("filter.") {
            if let Some((nome, campo)) = resto.rsplit_once('.') {
                filtros.entry(nome.to_string()).or_default().insert(campo.to_string(), valor);
            }
        } else if let Some(resto) = chave.strip_prefix("hook.") {
            if let Some((nome, _)) = resto.rsplit_once('.') {
                hooks.insert(nome.to_string());
            }
        }
    }
    // Uma extensão do LFS também é comando escolhido pelo repositório. Com ela à vista, nem o
    // filtro do LFS como ele vem fica de pé.
    let tem_extensao = !extensoes.is_empty();
    let mut travas = Vec::new();
    for (nome, valores) in &filtros {
        let como_ele_vem = nome == "lfs"
            && !tem_extensao
            && LFS_COMO_ELE_VEM
                .iter()
                .all(|(campo, aceitos)| valores.get(*campo).is_some_and(|v| aceitos.contains(&v.as_str())));
        if como_ele_vem {
            continue;
        }
        for (campo, valor) in DESLIGAR_O_FILTRO {
            travas.push((format!("filter.{nome}.{campo}"), valor.to_string()));
        }
    }
    for nome in &hooks {
        travas.push((format!("hook.{nome}.enabled"), "false".into()));
    }
    for (nome, campos) in &extensoes {
        for campo in campos {
            travas.push((format!("lfs.extension.{nome}.{campo}"), String::new()));
        }
    }
    Some(travas)
}

/// O git de toda leitura que o IGNIS faz por conta própria. Num lugar só, sem programa escolhido
/// pelo repositório. O que a pessoa manda fazer não passa por aqui.
///
/// `args` começa pelo subcomando. A saída sai sempre na mesma língua e no mesmo formato, porque é
/// lida aqui dentro.
pub fn git(repo: &Path, args: &[&str]) -> Command {
    let mut cmd = background("git");
    cmd.env("LC_ALL", "C").env("GIT_TERMINAL_PROMPT", "0");
    // Ler não sai à rede: nenhuma leitura do IGNIS busca objeto que falte na pasta.
    cmd.env("GIT_NO_LAZY_FETCH", "1");
    cmd.args(["-c", "core.fsmonitor=false", "-c", "core.quotePath=false", "-c", "i18n.logOutputEncoding=utf-8"]);
    cmd.args(["-c", "log.showSignature=false", "-c", "color.ui=false"]);
    // De um submódulo a leitura mostra o nome do commit, nunca o conteúdo de dentro.
    cmd.args(["-c", "diff.submodule=short", "-c", "status.submoduleSummary=false"]);
    cmd.arg("-c").arg(format!("core.hooksPath={}", plain(&sem_hooks()).display()));
    // Nome de filtro pode ter `=` dentro: estes vão pelo ambiente, onde chave e valor viajam
    // separados, e não por `-c`.
    match travas_do_repo(repo) {
        Some(travas) => {
            cmd.env("GIT_CONFIG_COUNT", travas.len().to_string());
            for (n, (chave, valor)) in travas.iter().enumerate() {
                cmd.env(format!("GIT_CONFIG_KEY_{n}"), chave).env(format!("GIT_CONFIG_VALUE_{n}"), valor);
            }
        }
        // Sem saber o que está na configuração, não há leitura: uma contagem que não é número faz
        // o git recusar o comando em vez de rodá-lo sem trava.
        None => {
            cmd.env("GIT_CONFIG_COUNT", "invalido");
        }
    }
    cmd.arg("-C").arg(repo);
    if let Some((sub, resto)) = args.split_first() {
        cmd.arg(sub);
        if MOSTRAM_CONTEUDO.contains(sub) {
            cmd.args(["--no-ext-diff", "--no-textconv"]);
        }
        // O submódulo tem configuração própria, e olhar dentro dele é abrir outro repositório que
        // o IGNIS não travou. O que já está em commit continua aparecendo.
        if OLHAM_O_TRABALHO.contains(sub) {
            cmd.arg("--ignore-submodules=dirty");
        }
        cmd.args(resto);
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

// ---------- Processador gasto pelos filhos de um processo ----------

/// Enquanto existir, o vigia consegue medir tudo o que o processo abrir. No Mac não precisa de nada.
pub struct Medicao(#[cfg(windows)] u32);

/// Chame logo depois de criar o processo, antes que ele abra os filhos.
pub fn medir_filhos(filho: &std::process::Child) -> Medicao {
    #[cfg(windows)]
    {
        windows::marcar(filho);
        Medicao(filho.id())
    }
    #[cfg(not(windows))]
    {
        let _ = filho;
        Medicao()
    }
}

#[cfg(windows)]
impl Drop for Medicao {
    fn drop(&mut self) {
        windows::soltar(self.0);
    }
}

/// Segundos de processador dos filhos (e netos) de um processo. None: não dá para medir neste sistema.
#[cfg(unix)]
pub fn cpu_dos_filhos(pid: u32) -> Option<f64> {
    let saida = background("ps").args(["-axo", "pid=,ppid=,time="]).output().ok()?;
    saida.status.success().then(|| somar_filhos(&String::from_utf8_lossy(&saida.stdout), pid))
}

/// Segundos de processador de tudo o que o processo abriu. None: não deu para medir.
/// Vale o "Job" do Windows, e não a lista de pais: o Git Bash troca de processo no meio de um
/// `npm run` e a corrente se perde.
#[cfg(windows)]
pub fn cpu_dos_filhos(pid: u32) -> Option<f64> {
    windows::medir(pid)
}

#[cfg(windows)]
mod windows {
    use std::collections::HashMap;
    use std::ffi::c_void;
    use std::os::windows::io::AsRawHandle;
    use std::sync::{Mutex, MutexGuard};

    type Handle = *mut c_void;

    /// JOBOBJECT_BASIC_ACCOUNTING_INFORMATION. Tempos em intervalos de 100 ns, somando quem já saiu.
    #[repr(C)]
    #[derive(Default)]
    struct Conta {
        usuario: u64,
        nucleo: u64,
        usuario_no_periodo: u64,
        nucleo_no_periodo: u64,
        faltas: u32,
        processos: u32,
        ativos: u32,
        encerrados: u32,
    }

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn CreateJobObjectW(atributos: *const c_void, nome: *const u16) -> Handle;
        fn AssignProcessToJobObject(job: Handle, processo: Handle) -> i32;
        fn QueryInformationJobObject(job: Handle, classe: i32, saida: *mut Conta, tamanho: u32, lido: *mut u32) -> i32;
        fn GetProcessTimes(processo: Handle, criado: *mut u64, saiu: *mut u64, nucleo: *mut u64, usuario: *mut u64) -> i32;
        fn DuplicateHandle(de: Handle, objeto: Handle, para: Handle, novo: *mut Handle, acesso: u32, herdar: i32, opcoes: u32) -> i32;
        fn GetCurrentProcess() -> Handle;
        fn CloseHandle(objeto: Handle) -> i32;
    }

    const CONTA_BASICA: i32 = 1;
    const MESMO_ACESSO: u32 = 2;

    /// Pid do processo para (job, processo), como números para poderem ficar num `static`.
    static JOBS: Mutex<Option<HashMap<u32, (usize, usize)>>> = Mutex::new(None);

    fn jobs() -> MutexGuard<'static, Option<HashMap<u32, (usize, usize)>>> {
        JOBS.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Falhou em qualquer passo: fica sem medida, e o vigia pergunta em vez de parar.
    pub fn marcar(filho: &std::process::Child) {
        let processo = filho.as_raw_handle() as Handle;
        // SAFETY: o identificador do processo é válido enquanto `filho` existe; o que é criado aqui é
        // fechado aqui mesmo na falha, ou em `soltar`.
        unsafe {
            let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if job.is_null() {
                return;
            }
            let mut copia: Handle = std::ptr::null_mut();
            let eu = GetCurrentProcess();
            if AssignProcessToJobObject(job, processo) == 0 || DuplicateHandle(eu, processo, eu, &mut copia, 0, 0, MESMO_ACESSO) == 0 {
                CloseHandle(job);
                return;
            }
            jobs().get_or_insert_default().insert(filho.id(), (job as usize, copia as usize));
        }
    }

    pub fn soltar(pid: u32) {
        if let Some((job, processo)) = jobs().as_mut().and_then(|j| j.remove(&pid)) {
            // SAFETY: os dois foram criados em `marcar` e saíram do mapa: ninguém mais os usa.
            unsafe {
                CloseHandle(job as Handle);
                CloseHandle(processo as Handle);
            }
        }
    }

    pub fn medir(pid: u32) -> Option<f64> {
        let guard = jobs();
        let (job, processo) = *guard.as_ref()?.get(&pid)?;
        let mut conta = Conta::default();
        let [mut criado, mut saiu, mut nucleo, mut usuario] = [0u64; 4];
        // SAFETY: os identificadores ficam abertos enquanto a trava está tomada; os ponteiros valem na chamada.
        let ok = unsafe {
            QueryInformationJobObject(job as Handle, CONTA_BASICA, &mut conta, size_of::<Conta>() as u32, std::ptr::null_mut()) != 0
                && GetProcessTimes(processo as Handle, &mut criado, &mut saiu, &mut nucleo, &mut usuario) != 0
        };
        // Sem o próprio processo: o Claude Code gasta um pouco mesmo com o comando parado.
        ok.then(|| (conta.usuario + conta.nucleo).saturating_sub(nucleo + usuario) as f64 / 1e7)
    }
}

/// Soma a coluna de tempo (`[[dias-]horas:]min:seg`) de quem descende de `pai`.
#[cfg(unix)]
fn somar_filhos(lista: &str, pai: u32) -> f64 {
    let linhas: Vec<(u32, u32, f64)> = lista
        .lines()
        .filter_map(|l| {
            let mut c = l.split_whitespace();
            let (pid, ppid, tempo) = (c.next()?.parse().ok()?, c.next()?.parse().ok()?, c.next()?);
            let (dias, resto) = tempo.split_once('-').unwrap_or(("0", tempo));
            let relogio = resto.split(':').try_fold(0.0, |s, p| p.parse::<f64>().ok().map(|p| s * 60.0 + p))?;
            Some((pid, ppid, dias.parse::<f64>().ok()? * 86_400.0 + relogio))
        })
        .collect();
    let mut pais = vec![pai];
    let mut soma = 0.0;
    while let Some(p) = pais.pop() {
        for (pid, _, tempo) in linhas.iter().filter(|(pid, ppid, _)| *ppid == p && *pid != p) {
            soma += tempo;
            pais.push(*pid);
        }
    }
    soma
}

#[cfg(all(test, unix))]
mod testes_do_processador {
    #[test]
    fn soma_filhos_e_netos_sem_o_proprio() {
        let lista = "  10 1 9:00.00\n 11 10 0:01.50\n 12 11 1:00:02\n 13 10 1-00:00:00\n 20 1 5:00.00\n";
        assert_eq!(super::somar_filhos(lista, 10), 1.5 + 3602.0 + 86_400.0);
        assert_eq!(super::somar_filhos(lista, 99), 0.0);
    }
}

// ---------- Encerrar um processo e os filhos dele ----------

/// Tempo que um processo educado tem para fechar o que abriu antes de ser forçado.
pub const ESPERA_PARA_SAIR: Duration = Duration::from_millis(800);

/// Esse processo ainda está de pé? Para os testes de quem encerra processos.
#[cfg(all(test, unix))]
pub fn vivo(pid: u32) -> bool {
    unix::vivo(pid)
}

/// Encerra um processo e os filhos dele: pede para sair, espera pouco e força quem ficar.
pub fn kill_tree(pid: u32) {
    pedir_saida(&[pid], false).forcar_em_ate(ESPERA_PARA_SAIR);
}

/// Pede a saída de vários processos de uma vez e devolve o que ainda é preciso forçar.
/// Separado em dois passos de propósito: ao fechar o app, dez terminais pedem juntos e
/// esperam uma vez só, em vez de virar dez esperas em fila.
///
/// `terminal` manda também o SIGHUP, que é o que um terminal fechado manda: o shell
/// interativo ignora o SIGTERM, mas sai na hora com o SIGHUP e ainda repassa o aviso
/// aos comandos dele.
#[cfg(unix)]
pub fn pedir_saida(pids: &[u32], terminal: bool) -> Encerramento {
    Encerramento { alvos: pids.iter().flat_map(|p| unix::pedir_saida(*p, terminal)).collect() }
}

/// O que foi pedido para sair e ainda pode precisar de força.
#[cfg(unix)]
pub struct Encerramento {
    alvos: Vec<unix::Processo>,
}

#[cfg(unix)]
impl Encerramento {
    /// Espera até o limite e força quem sobrar. O limite vale para o conjunto todo.
    pub fn forcar_em_ate(self, limite: Duration) {
        unix::forcar_em_ate(&self.alvos, limite);
    }
}

/// No Windows o `taskkill /T /F` desce a árvore inteira de uma vez.
#[cfg(windows)]
pub fn pedir_saida(pids: &[u32], _terminal: bool) -> Encerramento {
    // Quem o taskkill não conseguiu encerrar fica guardado para a segunda tentativa.
    Encerramento { sobraram: pids.iter().copied().filter(|pid| !taskkill(*pid)).collect() }
}

#[cfg(windows)]
fn taskkill(pid: u32) -> bool {
    background("taskkill").args(["/PID", &pid.to_string(), "/T", "/F"]).output().is_ok_and(|o| o.status.success())
}

/// No Windows o pedido já encerrou tudo. Só sobra o que o `taskkill` não conseguiu.
#[cfg(windows)]
pub struct Encerramento {
    sobraram: Vec<u32>,
}

#[cfg(windows)]
impl Encerramento {
    /// Rede de segurança: o `taskkill` pode ter falhado porque um filho estava saindo bem na hora.
    /// Tenta de novo depois da espera, e só nos que continuam no sistema.
    pub fn forcar_em_ate(self, limite: Duration) {
        if self.sobraram.is_empty() {
            return;
        }
        std::thread::sleep(limite.min(ESPERA_PARA_SAIR));
        for pid in self.sobraram.iter().copied().filter(|pid| processo_existe(*pid)) {
            taskkill(pid);
        }
    }
}

/// Esse número de processo ainda tem dono? Serve para saber se uma sobra em disco é de uma
/// abertura que ainda está rodando ou de uma que morreu no meio. Na dúvida responde que sim:
/// é melhor deixar uma sobra para trás do que mexer no que ainda está em uso.
#[cfg(unix)]
pub fn processo_existe(pid: u32) -> bool {
    i32::try_from(pid).is_ok_and(unix::tem_dono)
}

/// No Windows, o `tasklist` filtrado pelo número.
#[cfg(windows)]
pub fn processo_existe(pid: u32) -> bool {
    let filtro = format!("PID eq {pid}");
    match background("tasklist").args(["/FI", &filtro, "/NH", "/FO", "CSV"]).output() {
        Ok(saida) => achou_na_lista(saida.status.success(), &String::from_utf8_lossy(&saida.stdout), pid),
        // Nem chegou a rodar: a resposta é "existe".
        Err(_) => true,
    }
}

/// Lê a resposta do `tasklist`. Só uma resposta que veio inteira (`deu_certo`) pode dizer que o
/// processo não existe: o comando também termina com saída vazia quando o acesso é negado ou o
/// serviço está parado, e aí "não existe" apagaria a pasta de uma cópia em andamento.
/// Fica fora da chamada ao sistema para o teste conferir os três casos em qualquer sistema.
#[cfg_attr(not(windows), allow(dead_code))]
fn achou_na_lista(deu_certo: bool, saida: &str, pid: u32) -> bool {
    !deu_certo || saida.contains(&format!("\"{pid}\""))
}

#[cfg(unix)]
mod unix {
    use std::time::{Duration, Instant};

    unsafe extern "C" {
        fn kill(pid: i32, sig: i32) -> i32;
        fn getpgid(pid: i32) -> i32;
        fn getpgrp() -> i32;
        fn getsid(pid: i32) -> i32;
    }

    const SIGHUP: i32 = 1;
    const SIGKILL: i32 = 9;
    const SIGTERM: i32 = 15;

    /// Um processo e a hora em que ele começou. O número sozinho não identifica ninguém:
    /// o sistema reaproveita números, e um SIGKILL atrasado não pode cair sobre o processo
    /// de outra pessoa que tenha herdado o número.
    ///
    /// `inicio` vazio é o alvo da rede de segurança, montado sem o `ps`: a hora de início não dá
    /// para saber, e aí o número (ou o grupo) é tudo o que há.
    #[derive(Clone, PartialEq, Debug)]
    pub struct Processo {
        pub pid: i32,
        inicio: String,
    }

    /// Todos os processos do computador: número, pai, grupo e hora de início.
    fn todos() -> Vec<(i32, i32, i32, String)> {
        let Ok(saida) = super::background("ps").args(["-axo", "pid=,ppid=,pgid=,lstart="]).output() else { return Vec::new() };
        String::from_utf8_lossy(&saida.stdout)
            .lines()
            .filter_map(|linha| {
                let mut campos = linha.split_whitespace();
                let pid = campos.next()?.parse().ok()?;
                let pai = campos.next()?.parse().ok()?;
                let grupo = campos.next()?.parse().ok()?;
                Some((pid, pai, grupo, campos.collect::<Vec<_>>().join(" ")))
            })
            .collect()
    }

    /// Mexer neste processo seria perigoso: o 0 é "o meu próprio grupo", o 1 segura o sistema,
    /// e o grupo do próprio IGNIS não pode levar sinal nenhum.
    fn perigoso(pid: i32) -> bool {
        pid <= 1 || pid == std::process::id() as i32 || unsafe { getpgid(pid) } == unsafe { getpgrp() }
    }

    /// Tudo o que pertence a este processo, montado ANTES de encerrar qualquer coisa: depois
    /// os filhos trocam de pai e o caminho até eles some.
    ///
    /// Entra quem está no grupo dele, quem desce dele de pai em pai e, quando ele é líder de uma
    /// sessão (o shell de um terminal é), todo mundo da mesma sessão, mesmo em outro grupo: o
    /// shell interativo põe cada comando num grupo próprio, então só o grupo deixaria vivo
    /// justamente o que ficou em segundo plano (`npm run dev &`).
    ///
    /// Fica de fora só quem se desligou por completo do terminal, abrindo uma sessão própria com
    /// `setsid` (é o que um serviço faz, como o do tmux ou o do Docker): esse continua rodando
    /// depois que o terminal fecha, como num terminal de verdade. `nohup ... &` não faz isso:
    /// o comando continua na sessão do shell e é encerrado junto, como todos os outros.
    fn familia(pid: i32) -> Vec<Processo> {
        let todos = todos();
        let sessao: Vec<i32> = todos.iter().map(|(p, ..)| unsafe { getsid(*p) }).collect();
        let mut dentro: Vec<i32> = vec![pid];
        // Repete enquanto alguém novo entrar: assim netos e bisnetos também entram.
        loop {
            let antes = dentro.len();
            for (i, (p, pai, grupo, _)) in todos.iter().enumerate() {
                if !dentro.contains(p) && (dentro.contains(pai) || *grupo == pid || sessao[i] == pid) {
                    dentro.push(*p);
                }
            }
            if dentro.len() == antes {
                break;
            }
        }
        todos.into_iter().filter(|(p, ..)| dentro.contains(p) && !perigoso(*p)).map(|(pid, _, _, inicio)| Processo { pid, inicio }).collect()
    }

    fn sinal(pid: i32, sig: i32) -> bool {
        unsafe { kill(pid, sig) == 0 }
    }

    /// Sinal 0 não mexe em ninguém: só diz se o número ainda tem dono.
    fn existe(pid: i32) -> bool {
        sinal(pid, 0)
    }

    /// Como `existe`, mas também conta o processo de outro usuário: aí o sinal 0 falha por falta
    /// de permissão (EPERM), e falta de permissão quer dizer que o número tem dono.
    pub fn tem_dono(pid: i32) -> bool {
        const EPERM: i32 = 1;
        existe(pid) || std::io::Error::last_os_error().raw_os_error() == Some(EPERM)
    }

    /// Rede de segurança para quando o `ps` não responde: sem ele a família sai vazia e ninguém
    /// seria encerrado. Então vale o que o IGNIS fazia antes: o grupo do processo, que ele mesmo
    /// criou em `background()`, e o próprio processo. Não alcança quem trocou de grupo, mas é
    /// melhor do que deixar tudo rodando.
    fn sem_o_ps(pid: i32) -> Vec<Processo> {
        let grupo = unsafe { getpgid(pid) };
        let mut alvos = vec![Processo { pid, inicio: String::new() }];
        // Número negativo quer dizer "o grupo inteiro" para o `kill`.
        if grupo > 1 && grupo != unsafe { getpgrp() } {
            alvos.push(Processo { pid: -grupo, inicio: String::new() });
        }
        alvos
    }

    pub fn pedir_saida(pid: u32, terminal: bool) -> Vec<Processo> {
        let Ok(pid) = i32::try_from(pid) else { return Vec::new() };
        if perigoso(pid) {
            return Vec::new();
        }
        pedir(pid, terminal, familia(pid))
    }

    /// Manda o pedido de saída. Família vazia com o processo de pé quer dizer que o `ps` não
    /// respondeu: aí entra a rede de segurança, para o principal não ficar sem sinal nenhum.
    fn pedir(pid: i32, terminal: bool, alvos: Vec<Processo>) -> Vec<Processo> {
        let alvos = if alvos.is_empty() && existe(pid) { sem_o_ps(pid) } else { alvos };
        for p in &alvos {
            if terminal {
                sinal(p.pid, SIGHUP);
            }
            sinal(p.pid, SIGTERM);
        }
        alvos
    }

    /// O mesmo pedido, como se o `ps` tivesse falhado. Usado pelo teste da rede de segurança.
    #[cfg(test)]
    pub fn pedir_saida_sem_o_ps(pid: u32) -> Vec<Processo> {
        match i32::try_from(pid) {
            Ok(pid) if !perigoso(pid) => pedir(pid, true, Vec::new()),
            _ => Vec::new(),
        }
    }

    pub fn forcar_em_ate(alvos: &[Processo], limite: Duration) {
        let fim = Instant::now() + limite;
        while Instant::now() < fim {
            if !alvos.iter().any(|p| existe(p.pid)) {
                return;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        // Quem sobrou leva SIGKILL, mas só depois de provar que o número ainda é dele:
        // entre o pedido e agora ele pode ter saído e o sistema ter dado o número a outro.
        // Alvo da rede de segurança (sem hora de início) não tem como ser conferido: aí o SIGKILL
        // vai assim mesmo, porque a alternativa é um processo do IGNIS ficar rodando para sempre.
        let agora = todos();
        for p in alvos.iter().filter(|p| existe(p.pid)) {
            let mesmo = agora.iter().any(|(pid, _, _, inicio)| *pid == p.pid && *inicio == p.inicio);
            if mesmo || p.inicio.is_empty() {
                sinal(p.pid, SIGKILL);
            }
        }
    }

    /// Esse processo ainda existe? Usado pelos testes.
    #[cfg(test)]
    pub fn vivo(pid: u32) -> bool {
        i32::try_from(pid).is_ok_and(existe)
    }

    /// Só o pedido educado de sair, para os testes compararem com o que o encerramento faz.
    #[cfg(test)]
    pub fn pedir_para_sair(pid: u32) {
        sinal(pid as i32, SIGTERM);
    }

    /// O que seria encerrado se o pedido fosse agora. Usado pelos testes das proteções.
    #[cfg(test)]
    pub fn alvos_de(pid: u32) -> Vec<i32> {
        match i32::try_from(pid) {
            Ok(pid) if !perigoso(pid) => familia(pid).iter().map(|p| p.pid).collect(),
            _ => Vec::new(),
        }
    }
}

// ---------- Aviso no ícone do aplicativo ----------

/// Lado do selo do Windows, em pontos. Ele é desenhado aqui para não entrar nenhum arquivo novo.
const SELO: u32 = 32;
/// Cor do selo e do algarismo: o tom de atenção do tema IGNIS (`--warning`) com letra quase preta.
const SELO_FUNDO: [u8; 3] = [0xf2, 0xc0, 0x78];
const SELO_LETRA: [u8; 3] = [0x10, 0x12, 0x17];

/// Aviso no ícone do aplicativo, com quantas respostas estão sendo esperadas. Zero tira o aviso.
///
/// No macOS é o contador do Dock, que o sistema desenha. O Windows não tem contador em número:
/// o que a barra de tarefas aceita é um selo pequeno por cima do ícone (overlay icon), então o
/// algarismo é desenhado aqui. De 10 em diante ele não caberia, e fica só o selo.
pub fn marcar_icone(janela: &tauri::WebviewWindow, quantas: u32, subiu: bool) {
    // Uma dúvida nova com o IGNIS atrás de outra janela: pisca no Dock ou na barra de tarefas.
    if subiu && quantas > 0 && !janela.is_focused().unwrap_or(true) {
        let _ = janela.request_user_attention(Some(tauri::UserAttentionType::Informational));
    }
    #[cfg(target_os = "windows")]
    {
        let selo = (quantas > 0).then(|| {
            let (rgba, lado) = selo_de(quantas);
            tauri::image::Image::new_owned(rgba, lado, lado)
        });
        let _ = janela.set_overlay_icon(selo);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = janela.set_badge_count((quantas > 0).then_some(i64::from(quantas)));
    }
}

/// Algarismos de 3 por 5, uma linha de bits por linha do desenho.
const ALGARISMOS: [[u8; 5]; 10] = [
    [0b111, 0b101, 0b101, 0b101, 0b111],
    [0b010, 0b110, 0b010, 0b010, 0b111],
    [0b111, 0b001, 0b111, 0b100, 0b111],
    [0b111, 0b001, 0b111, 0b001, 0b111],
    [0b101, 0b101, 0b111, 0b001, 0b001],
    [0b111, 0b100, 0b111, 0b001, 0b111],
    [0b111, 0b100, 0b111, 0b101, 0b111],
    [0b111, 0b001, 0b010, 0b010, 0b010],
    [0b111, 0b101, 0b111, 0b101, 0b111],
    [0b111, 0b101, 0b111, 0b001, 0b111],
];

/// O selo do Windows em RGBA, linha por linha, e o lado dele. Fora da chamada ao sistema para o
/// teste conferir o desenho em qualquer computador.
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn selo_de(quantas: u32) -> (Vec<u8>, u32) {
    let lado = SELO as i32;
    let raio = lado / 2;
    // O algarismo ocupa 12 por 20 no meio do círculo; cada ponto dele vira um quadrado de 4.
    let ponto = 4;
    let (larg, alt) = (3 * ponto, 5 * ponto);
    let (x0, y0) = ((lado - larg) / 2, (lado - alt) / 2);
    let desenho = (quantas <= 9).then(|| ALGARISMOS[quantas as usize]);
    let mut rgba = vec![0u8; (SELO * SELO * 4) as usize];
    for y in 0..lado {
        for x in 0..lado {
            let (dx, dy) = (x - raio, y - raio);
            if dx * dx + dy * dy > (raio - 1) * (raio - 1) {
                continue;
            }
            let aceso = desenho.is_some_and(|d| {
                let (cx, cy) = (x - x0, y - y0);
                (0..larg).contains(&cx) && (0..alt).contains(&cy) && d[(cy / ponto) as usize] >> (2 - cx / ponto) & 1 == 1
            });
            let cor = if aceso { SELO_LETRA } else { SELO_FUNDO };
            let i = ((y * lado + x) * 4) as usize;
            rgba[i..i + 3].copy_from_slice(&cor);
            rgba[i + 3] = 0xff;
        }
    }
    (rgba, SELO)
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
    #[cfg(unix)]
    use portable_pty::MasterPty;
    // Só os testes de terminal usam o relógio direto, e eles são de Unix.
    #[cfg(unix)]
    use std::time::Instant;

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
    fn selo_do_windows_sai_redondo_e_com_o_algarismo() {
        let opaco = |rgba: &[u8]| rgba.chunks(4).filter(|p| p[3] == 0xff).count();
        let letra = |rgba: &[u8]| rgba.chunks(4).filter(|p| p[3] == 0xff && p[0..3] == SELO_LETRA).count();
        let (um, lado) = selo_de(1);
        assert_eq!(lado, SELO);
        assert_eq!(um.len(), (SELO * SELO * 4) as usize);
        // Um círculo não preenche o quadrado: sobram os cantos transparentes.
        assert!(opaco(&um) > 600 && opaco(&um) < (SELO * SELO) as usize);
        // O canto de cima à esquerda fica de fora do círculo.
        assert_eq!(um[3], 0);
        // Cada ponto aceso do desenho 3x5 vira um quadrado de 4: o 1 acende 8 deles, o 8 acende 13.
        assert_eq!(letra(&um), 8 * 16, "o 1 não pode escapar do retângulo do algarismo");
        assert_eq!(letra(&selo_de(8).0), 13 * 16);
        assert_eq!(letra(&selo_de(10).0), 0, "de 10 em diante vai só o selo");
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

    /// Só onde há shell de login: no Windows ninguém pergunta, e `/opt/um` nem é caminho absoluto.
    #[cfg(unix)]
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

    #[test]
    fn resposta_do_tasklist_so_diz_que_nao_existe_quando_veio_inteira() {
        let linha = "\"ignis.exe\",\"4321\",\"Console\",\"1\",\"80.000 K\"\n";
        assert!(achou_na_lista(true, linha, 4321), "o processo está na lista");
        assert!(!achou_na_lista(true, linha, 999), "esse não está na lista");
        assert!(!achou_na_lista(true, "INFO: No tasks are running which match the specified criteria.\n", 999));
        // Falhou (acesso negado, serviço parado): saída vazia não pode virar "não existe".
        assert!(achou_na_lista(false, "", 999), "comando que falhou tem de responder que existe");
        assert!(achou_na_lista(false, "ERRO: acesso negado\n", 4321));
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

    /// `ps` fora do ar: a família sai vazia e, sem rede de segurança, ninguém receberia sinal.
    /// O processo principal e o grupo dele têm de morrer mesmo assim.
    #[cfg(unix)]
    #[test]
    fn mesmo_sem_o_ps_o_processo_principal_e_encerrado() {
        let (mut pai, filho, neto) = arvore("sem-ps", "");
        let (pid_pai, pid_filho, pid_neto) = (pai.id(), ler_pid(&filho), ler_pid(&neto));
        assert!(unix::vivo(pid_pai) && unix::vivo(pid_neto), "a árvore tem de estar de pé antes");

        let alvos = unix::pedir_saida_sem_o_ps(pid_pai);
        assert!(!alvos.is_empty(), "sem o ps ainda tem de sobrar o principal e o grupo dele");
        unix::forcar_em_ate(&alvos, ESPERA_PARA_SAIR);
        let _ = pai.wait();
        assert!(esperar_morrer(&[pid_pai, pid_filho, pid_neto]), "o processo principal ficou de pé sem o ps");
        let _ = std::fs::remove_dir_all(filho.parent().unwrap());
    }

    #[cfg(unix)]
    #[test]
    fn nunca_encerra_o_proprio_ignis_nem_pid_0_ou_1() {
        assert!(unix::alvos_de(0).is_empty());
        assert!(unix::alvos_de(1).is_empty());
        assert!(unix::alvos_de(std::process::id()).is_empty(), "o grupo do próprio IGNIS fica de fora");
        // Processo que já terminou: sem alvo, não acerta quem herdou o número.
        let mut morto = background("/bin/sh").arg("-c").arg("exit 0").spawn().unwrap();
        let pid = morto.id();
        let _ = morto.wait();
        assert!(unix::alvos_de(pid).is_empty());
    }

    // ---------- Terminal de verdade, com shell interativo ----------

    /// Um terminal aberto como no app, com um comando em segundo plano e outro na frente.
    #[cfg(unix)]
    struct Aberto {
        shell: Box<dyn portable_pty::Child + Send + Sync>,
        /// Enquanto este terminal existir, o lado do app continua aberto.
        _master: Box<dyn MasterPty + Send>,
        pasta: PathBuf,
        /// `sleep &`: o shell interativo põe este num grupo só dele, fora do grupo do shell.
        fundo: u32,
        /// O comando da frente, que morre junto com o terminal mesmo sem ninguém mandar.
        frente: u32,
    }

    /// Shells interativos que existem neste computador. O caso difícil é justamente o
    /// interativo: ele dá um grupo próprio a cada comando.
    #[cfg(unix)]
    fn shells_daqui() -> Vec<PathBuf> {
        ["/bin/zsh", "/bin/bash"].iter().map(PathBuf::from).filter(|p| p.is_file()).collect()
    }

    /// Abre um shell interativo num pty de verdade e digita dois comandos nele.
    #[cfg(unix)]
    fn abrir_terminal(nome: &str, shell: &Path) -> Aberto {
        use portable_pty::{native_pty_system, CommandBuilder, PtySize};
        use std::io::{Read, Write};

        let pasta = scratch(nome);
        let pair = native_pty_system().openpty(PtySize { rows: 24, cols: 80, pixel_width: 0, pixel_height: 0 }).unwrap();
        let mut cmd = CommandBuilder::new(shell);
        // Sem arquivos de configuração do usuário, para o teste não depender da máquina.
        let zsh = shell.file_name().is_some_and(|n| n == "zsh");
        cmd.args(if zsh { ["-f", "-i"] } else { ["--norc", "-i"] });
        cmd.cwd(&pasta);
        cmd.env("HOME", &pasta);
        cmd.env("TERM", "xterm-256color");
        let shell_proc = pair.slave.spawn_command(cmd).unwrap();
        drop(pair.slave);

        // Alguém tem de ler a saída, senão o shell trava quando o terminal enche.
        let mut leitor = pair.master.try_clone_reader().unwrap();
        std::thread::spawn(move || {
            let mut buf = [0u8; 4096];
            while leitor.read(&mut buf).is_ok_and(|n| n > 0) {}
        });
        let mut escritor = pair.master.take_writer().unwrap();
        std::thread::sleep(Duration::from_millis(500));

        let (fundo, frente) = (pasta.join("fundo.pid"), pasta.join("frente.pid"));
        // `\r` é o que a tecla Enter manda.
        let _ = escritor.write_all(format!("sleep 97 & echo $! > {}\r", fundo.display()).as_bytes());
        let _ = escritor.flush();
        std::thread::sleep(Duration::from_millis(400));
        let _ = escritor.write_all(format!("sh -c 'echo $$ > {}; exec sleep 98'\r", frente.display()).as_bytes());
        let _ = escritor.flush();

        let fim = Instant::now() + Duration::from_secs(10);
        while Instant::now() < fim && (!fundo.is_file() || !frente.is_file()) {
            std::thread::sleep(Duration::from_millis(20));
        }
        assert!(fundo.is_file() && frente.is_file(), "o shell {} não chegou a rodar os comandos", shell.display());
        Aberto { shell: shell_proc, _master: pair.master, fundo: ler_pid(&fundo), frente: ler_pid(&frente), pasta }
    }

    /// Fecha os terminais como o app faz: pede a saída de todos juntos, recolhe os shells
    /// numa thread à parte e força quem sobrar. Devolve quanto tempo levou.
    #[cfg(unix)]
    fn fechar(terminais: Vec<Aberto>, limite: Duration) -> (Duration, Vec<u32>) {
        let pids: Vec<u32> = terminais.iter().filter_map(|t| t.shell.process_id()).collect();
        let mut todos: Vec<u32> = pids.clone();
        todos.extend(terminais.iter().flat_map(|t| [t.fundo, t.frente]));
        let pastas: Vec<PathBuf> = terminais.iter().map(|t| t.pasta.clone()).collect();

        let inicio = Instant::now();
        let pedido = pedir_saida(&pids, true);
        for mut t in terminais {
            std::thread::spawn(move || {
                let _ = t.shell.wait();
            });
        }
        pedido.forcar_em_ate(limite);
        let levou = inicio.elapsed();
        for pasta in pastas {
            let _ = std::fs::remove_dir_all(pasta);
        }
        (levou, todos)
    }

    #[cfg(unix)]
    #[test]
    fn fechar_o_terminal_leva_o_comando_do_fundo_e_o_da_frente() {
        for shell in shells_daqui() {
            let nome = shell.file_name().unwrap().to_string_lossy().to_string();
            let aberto = abrir_terminal(&format!("terminal-{nome}"), &shell);
            let (fundo, frente) = (aberto.fundo, aberto.frente);
            assert!(unix::vivo(fundo), "o comando do fundo tem de estar vivo antes");
            assert!(unix::vivo(frente), "o comando da frente tem de estar vivo antes");

            let (levou, pids) = fechar(vec![aberto], ESPERA_PARA_SAIR);
            println!("{nome}: um terminal fechado em {levou:?}");
            assert!(esperar_morrer(&pids), "no {nome}, alguém continuou vivo depois de fechar o terminal");
        }
    }

    #[cfg(unix)]
    #[test]
    fn fechar_cinco_terminais_de_uma_vez_cabe_no_limite() {
        let Some(shell) = shells_daqui().into_iter().next() else { return };
        let limite = Duration::from_secs(1);
        let terminais: Vec<Aberto> = (0..5).map(|i| abrir_terminal(&format!("cinco-{i}"), &shell)).collect();

        let (levou, pids) = fechar(terminais, limite);
        println!("cinco terminais fechados em {levou:?}");
        // Em fila, cada um esperaria o seu limite; juntos, o limite é um só.
        assert!(levou < limite + Duration::from_millis(300), "fechar cinco terminais levou {levou:?}");
        assert!(esperar_morrer(&pids), "alguém continuou vivo depois de fechar os cinco");
    }
}

#[cfg(all(test, windows))]
mod testes_do_processador_no_windows {
    use std::os::windows::process::CommandExt;
    use std::process::Stdio;
    use std::time::Duration;

    #[test]
    fn mede_o_neto_cujo_pai_ja_saiu() {
        // Como no `npm run` pelo Git Bash: quem abriu o comando sai e a corrente de pais se perde.
        // O primeiro `ping` faz o papel do Claude: a medição começa antes de o comando abrir. E numa
        // máquina ocupada o PowerShell demora: por isso se espera contar, não um tempo fixo.
        let ocupado = r#"powershell -NoProfile -NonInteractive -Command "$f=(Get-Date).AddSeconds(40); while((Get-Date) -lt $f){}""#;
        let mut filho = super::background("cmd")
            .raw_arg(format!(r#"/s /c "ping -n 3 127.0.0.1 >nul & cmd /c start /b {ocupado} & ping -n 40 127.0.0.1 >nul""#))
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap();
        let marca = super::medir_filhos(&filho);
        std::thread::sleep(Duration::from_secs(3));
        let antes = super::cpu_dos_filhos(filho.id()).unwrap();
        let limite = std::time::Instant::now() + Duration::from_secs(30);
        let mut depois = antes;
        while depois - antes <= 0.5 && std::time::Instant::now() < limite {
            std::thread::sleep(Duration::from_millis(500));
            depois = super::cpu_dos_filhos(filho.id()).unwrap();
        }
        let _ = filho.kill();
        let _ = filho.wait();
        assert!(depois - antes > 0.5, "{antes} -> {depois}");
        drop(marca);
        assert_eq!(super::cpu_dos_filhos(filho.id()), None);
    }
}
