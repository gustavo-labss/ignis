use notify::{Event, RecommendedWatcher, RecursiveMode, Watcher};
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::ffi::OsStr;
use std::fs;
use std::io::{ErrorKind, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex, OnceLock};
use tauri::{AppHandle, Emitter, Manager, State};
#[cfg(target_os = "macos")]
use tauri::menu::{Menu, MenuEvent, MenuItem, MenuItemKind};

mod agentes;
mod ambientes;
mod anexos;
mod arquivos_md;
mod avanco;
mod board;
mod bot;
mod chrome;
mod contas;
mod git;
mod guarda;
mod janelas;
mod migracao;
mod navegador;
mod perfis;
mod platform;
mod pr;
mod quadros;
mod simbolos;
mod sincronia;
mod texto;
mod usage;
mod verificar;
mod atualizar;

/// Ficam sempre de fora da árvore e das atualizações. As pastas geradas por cada tipo de projeto
/// (bin, obj, dist, target) vêm dos perfis: ver perfis.rs.
const IGNORED: &[&str] = &[".git", "node_modules", ".DS_Store", ".vs"];
/// Limite para abrir um arquivo no editor (evita travar com arquivos enormes).
const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;
/// Respostas de `write_file` quando o disco não é mais o que foi lido; a interface as reconhece.
const CONFLITO_ALTERADO: &str = "conflito:alterado";
const CONFLITO_APAGADO: &str = "conflito:apagado";
#[cfg(target_os = "macos")]
const MENU_SAIR: &str = "sair";

#[derive(Default)]
pub struct AppState {
    root: Mutex<Option<PathBuf>>,
    watcher: Mutex<Option<RecommendedWatcher>>,
    terms: Mutex<HashMap<String, TermSession>>,
    /// Recados para a janela de terminais: o que abrir, perguntar ou receber.
    pending_terms: Mutex<Vec<serde_json::Value>>,
    /// Repositório escolhido, quando a pasta aberta tem repositórios dentro dela.
    repo: Mutex<Option<PathBuf>>,
    /// Pedidos de texto da tela esperando a interface responder (ver agentes.rs).
    telas: Mutex<HashMap<u64, std::sync::mpsc::Sender<String>>>,
}

/// Quanto da saída de cada terminal fica guardado, para outra janela poder mostrá-lo.
const MAX_HISTORY: usize = 1024 * 1024;

/// Saída recente de um terminal. `end` conta todos os bytes desde o começo.
#[derive(Default)]
struct TermHistory {
    data: Vec<u8>,
    end: u64,
    /// Quando escreveu pela última vez.
    last: Option<std::time::Instant>,
}

impl TermHistory {
    /// Guarda mais um pedaço e devolve a posição em que ele começa.
    fn push(&mut self, chunk: &[u8]) -> u64 {
        let start = self.end;
        self.data.extend_from_slice(chunk);
        self.end += chunk.len() as u64;
        self.last = Some(std::time::Instant::now());
        // Corta com folga, para não mover a memória a cada pedaço.
        if self.data.len() > MAX_HISTORY * 2 {
            self.data.drain(..self.data.len() - MAX_HISTORY);
        }
        start
    }
}

/// Um terminal real (PTY) rodando o Claude Code.
pub struct TermSession {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
    /// Pasta em que o terminal foi aberto (usada para ligar terminal e worktree).
    cwd: PathBuf,
    history: Arc<Mutex<TermHistory>>,
    model: String,
    /// Nome dado por quem abriu o terminal.
    nome: Option<String>,
    /// Terminal que abriu este; `None` quando foi a pessoa.
    pai: Option<String>,
    /// Conta do Claude em que ele abriu. Trocar de conta no IGNIS não mexe num terminal já aberto.
    conta: String,
}

#[derive(Serialize, Clone)]
struct TermData {
    id: String,
    data: Vec<u8>,
    /// Posição do primeiro byte na saída inteira.
    start: u64,
}

/// Fim de um terminal: `ok` é verdadeiro quando o processo saiu com código 0.
#[derive(Serialize, Clone)]
struct TermStatus {
    id: String,
    ok: bool,
}

#[derive(Serialize)]
pub struct Entry {
    name: String,
    path: String,
    is_dir: bool,
}

fn root_of(state: &AppState) -> Result<PathBuf, String> {
    state
        .root
        .lock()
        .map_err(|e| e.to_string())?
        .clone()
        .ok_or_else(|| "Nenhuma pasta aberta".to_string())
}

/// Confere um caminho já resolvido contra a pasta aberta e o devolve na forma simples.
fn dentro(root: &Path, resolved: &Path) -> Result<PathBuf, String> {
    let real_root = root.canonicalize().map_err(|e| e.to_string())?;
    if resolved.starts_with(real_root) {
        Ok(platform::plain(resolved))
    } else {
        Err("Caminho fora da pasta aberta".into())
    }
}

/// Garante que o caminho fica dentro da pasta aberta (funciona também para arquivos novos).
fn inside_root(root: &Path, p: &str) -> Result<PathBuf, String> {
    let candidate = PathBuf::from(p);
    let resolved = if candidate.exists() {
        candidate.canonicalize().map_err(|e| e.to_string())?
    } else {
        let parent = candidate.parent().ok_or("Caminho inválido")?;
        let name = candidate.file_name().ok_or("Caminho inválido")?;
        parent.canonicalize().map_err(|e| e.to_string())?.join(name)
    };
    dentro(root, &resolved)
}

/// Pastas e arquivos que não aparecem na árvore nem contam como mudança. `p` fica dentro de `root`.
fn is_ignored(root: &Path, p: &Path) -> bool {
    let mut at = root.to_path_buf();
    p.strip_prefix(root).unwrap_or(p).components().any(|c| {
        let name = c.as_os_str();
        let ignored = IGNORED.iter().any(|i| name == OsStr::new(*i))
            || perfis::is_generated(&at, &name.to_string_lossy());
        at.push(name);
        ignored
    })
}

fn run_cmd(cmd: &mut Command) -> Result<String, String> {
    let out = cmd
        .output()
        .map_err(|e| format!("Falha ao executar o comando: {e}"))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    } else {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        Err(if err.is_empty() { "O comando falhou".into() } else { err })
    }
}

/// Junta as mudanças que chegam em rajada (um build, um checkout) num aviso só: espera 300 ms de
/// calma, por no máximo 1,5 s. Devolve None quando a pasta deixa de ser vigiada.
fn next_batch(rx: &std::sync::mpsc::Receiver<PathBuf>) -> Option<Vec<String>> {
    use std::time::{Duration, Instant};
    let mut seen = HashSet::from([rx.recv().ok()?]);
    let end = Instant::now() + Duration::from_millis(1500);
    while let Ok(p) = rx.recv_timeout(Duration::from_millis(300).min(end.saturating_duration_since(Instant::now()))) {
        seen.insert(p);
    }
    Some(seen.iter().map(|p| platform::shown(p)).collect())
}

#[tauri::command]
fn open_workspace(path: String, app: AppHandle, state: State<AppState>) -> Result<String, String> {
    let root = PathBuf::from(&path)
        .canonicalize()
        .map(|p| platform::plain(&p))
        .map_err(|e| e.to_string())?;
    if !root.is_dir() {
        return Err("Escolha uma pasta, não um arquivo".into());
    }
    perfis::reload();
    let before = state.root.lock().map_err(|e| e.to_string())?.replace(root.clone());
    // Recarregar a mesma pasta mantém o repositório escolhido: a tela pode ler o Git no meio disso.
    if before.as_ref() != Some(&root) {
        *state.repo.lock().map_err(|e| e.to_string())? = None;
    }

    // Vigia a pasta: qualquer mudança (sua ou de um agente) avisa a interface.
    let (tx, rx) = std::sync::mpsc::channel::<PathBuf>();
    let handle = app.clone();
    std::thread::spawn(move || {
        while let Some(changed) = next_batch(&rx) {
            let _ = handle.emit("fs-changed", changed);
        }
    });
    let vigiada = root.clone();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
        // Abrir ou ler um arquivo não é mudança: sem este filtro, o próprio git faria a tela reler tudo.
        if let Some(event) = res.ok().filter(|e| !e.kind.is_access()) {
            for p in event.paths {
                if !is_ignored(&vigiada, &p) {
                    let _ = tx.send(p);
                }
            }
        }
    })
    .map_err(|e| e.to_string())?;
    watcher
        .watch(&root, RecursiveMode::Recursive)
        .map_err(|e| e.to_string())?;
    *state.watcher.lock().map_err(|e| e.to_string())? = Some(watcher);

    // A janela de terminais acompanha a pasta aberta na principal.
    let _ = app.emit("workspace-changed", platform::shown(&root));
    Ok(platform::shown(&root))
}

/// Pasta aberta agora, para uma janela que acabou de nascer.
#[tauri::command]
fn current_workspace(state: State<AppState>) -> Option<String> {
    root_of(&state).ok().map(|r| platform::shown(&r))
}

/// Primeira pasta passada na linha de comando (ex.: `open -a IGNIS --args <pasta>`).
#[tauri::command]
fn startup_folder() -> Option<String> {
    std::env::args().skip(1).find(|a| Path::new(a).is_dir())
}

#[tauri::command]
fn list_dir(path: String, state: State<AppState>) -> Result<Vec<Entry>, String> {
    let root = root_of(&state)?;
    let dir = inside_root(&root, &path)?;
    let mut entries: Vec<Entry> = fs::read_dir(&dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok())
        .filter(|e| !is_ignored(&dir, &e.path()))
        .map(|e| {
            let p = e.path();
            Entry {
                name: e.file_name().to_string_lossy().into_owned(),
                path: platform::shown(&p),
                is_dir: p.is_dir(),
            }
        })
        .collect();
    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then(a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(entries)
}

#[tauri::command]
fn read_file(path: String, state: State<AppState>) -> Result<String, String> {
    let root = root_of(&state)?;
    let file = inside_root(&root, &path)?;
    let size = fs::metadata(&file).map_err(|e| e.to_string())?.len();
    if size > MAX_FILE_BYTES {
        return Err("Arquivo grande demais para o editor (limite de 2 MB)".into());
    }
    let bytes = fs::read(&file).map_err(|e| e.to_string())?;
    texto::decode(&bytes).map(|(text, _)| text).ok_or_else(|| "Este arquivo não é de texto".to_string())
}

/// Como `inside_root`, mas aceita que pastas do caminho tenham sido apagadas.
fn destino_de_gravacao(root: &Path, p: &str) -> Result<PathBuf, String> {
    let candidate = Path::new(p);
    // Atalho (symlink) sem destino: gravar nele criaria o arquivo onde ele aponta, talvez fora da pasta.
    let atalho = fs::symlink_metadata(candidate).is_ok_and(|m| m.file_type().is_symlink());
    if atalho && !candidate.exists() {
        return Err("O arquivo virou um atalho quebrado".into());
    }
    let base = candidate.ancestors().find(|a| a.exists()).ok_or("Caminho inválido")?;
    let resto = candidate.strip_prefix(base).map_err(|e| e.to_string())?;
    if !resto.components().all(|c| matches!(c, Component::Normal(_))) {
        return Err("Caminho inválido".into());
    }
    let mut destino = base.canonicalize().map_err(|e| e.to_string())?;
    if !resto.as_os_str().is_empty() {
        destino.push(resto);
    }
    dentro(root, &destino)
}

/// Grava só se o disco ainda é o que a interface viu: `expected` é o conteúdo visto, e sem ele
/// o arquivo não pode existir (só cria). Nenhuma gravação passa sem conferir.
fn gravar(root: &Path, p: &str, content: &str, expected: Option<&str>) -> Result<(), String> {
    let file = destino_de_gravacao(root, p)?;
    let Some(expected) = expected else {
        return criar(&file, content);
    };
    match fs::read(&file) {
        Ok(bytes) => match texto::decode(&bytes) {
            // Grava na mesma codificação em que o arquivo já estava.
            Some((atual, codificacao)) if atual == expected => {
                substituir(&file, &texto::encode(content, codificacao)?)
            }
            // O disco já tem o que seria gravado (Cmd+S repetido): nada a perder.
            Some((atual, _)) if atual == content => Ok(()),
            _ => Err(CONFLITO_ALTERADO.into()),
        },
        Err(e) if matches!(e.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory) => Err(CONFLITO_APAGADO.into()),
        Err(e) => Err(e.to_string()),
    }
}

/// Troca o conteúdo por inteiro: grava ao lado e põe no lugar. Se faltar disco ou energia no meio, o arquivo de antes continua lá.
fn substituir(file: &Path, bytes: &[u8]) -> Result<(), String> {
    let nome = file.file_name().ok_or("Caminho inválido")?.to_string_lossy();
    let tmp = file.with_file_name(format!(".{nome}.{}.ignis-tmp", std::process::id()));
    let ao_lado = || -> std::io::Result<()> {
        let antes = fs::metadata(file)?;
        // Arquivo só para leitura: a troca passaria por cima disso, e a gravação direta falha com o aviso certo.
        if antes.permissions().readonly() {
            return Err(ErrorKind::PermissionDenied.into());
        }
        let mut novo = fs::OpenOptions::new().write(true).create_new(true).open(&tmp)?;
        novo.write_all(bytes)?;
        novo.set_permissions(antes.permissions())?;
        novo.sync_all()?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            // Com outro dono ou outro nome para o mesmo arquivo, a troca desfaria essa ligação.
            if antes.nlink() > 1 || antes.uid() != novo.metadata()?.uid() {
                return Err(ErrorKind::Unsupported.into());
            }
        }
        drop(novo);
        fs::rename(&tmp, file)
    };
    match ao_lado() {
        Ok(()) => Ok(()),
        // Sem espaço, gravar por cima estragaria o que está lá.
        Err(e) if matches!(e.kind(), ErrorKind::StorageFull | ErrorKind::QuotaExceeded) => {
            let _ = fs::remove_file(&tmp);
            Err(format!("Sem espaço no disco. O arquivo continua como estava: {e}"))
        }
        // Pasta sem permissão de criar, ou arquivo aberto por outro programa no Windows: grava direto, como antes.
        Err(_) => {
            let r = fs::write(file, bytes).map_err(|e| e.to_string());
            let _ = fs::remove_file(&tmp);
            r
        }
    }
}

/// Recria um arquivo apagado. `create_new` falha se ele voltou a existir, e aí é conflito.
fn criar(file: &Path, content: &str) -> Result<(), String> {
    if let Some(pasta) = file.parent() {
        fs::create_dir_all(pasta).map_err(|e| e.to_string())?;
    }
    match fs::OpenOptions::new().write(true).create_new(true).open(file) {
        Ok(mut novo) => novo.write_all(content.as_bytes()).map_err(|e| e.to_string()),
        Err(e) if e.kind() == ErrorKind::AlreadyExists => match fs::read(file) {
            Ok(atual) if atual == content.as_bytes() => Ok(()),
            Ok(_) => Err(CONFLITO_ALTERADO.into()),
            Err(e) => Err(e.to_string()),
        },
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn write_file(
    path: String,
    content: String,
    expected: Option<String>,
    state: State<AppState>,
) -> Result<(), String> {
    let root = root_of(&state)?;
    gravar(&root, &path, &content, expected.as_deref())
}

// ---------- Git (comandos fixos; só commit e envio mudam algo) ----------
// Os comandos são `async` para rodar fora da linha de execução da janela: um repositório
// grande pode demorar, e a tela não pode travar enquanto isso.

/// Quantos processos do git rodam ao mesmo tempo quando há um por branch ou por worktree.
const PARALLEL: usize = 8;

/// Aplica `f` a cada item em paralelo, mantendo a ordem.
fn par_map<T: Sync, R: Send>(items: &[T], f: impl Fn(&T) -> R + Sync) -> Vec<R> {
    let next = std::sync::atomic::AtomicUsize::new(0);
    let done = Mutex::new(Vec::with_capacity(items.len()));
    std::thread::scope(|scope| {
        for _ in 0..PARALLEL.min(items.len()) {
            scope.spawn(|| loop {
                let i = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                let Some(item) = items.get(i) else { return };
                let result = f(item);
                done.lock().unwrap_or_else(|e| e.into_inner()).push((i, result));
            });
        }
    });
    let mut done = done.into_inner().unwrap_or_else(|e| e.into_inner());
    done.sort_by_key(|(i, _)| *i);
    done.into_iter().map(|(_, result)| result).collect()
}

/// Até onde procurar repositórios dentro da pasta aberta.
const REPO_DEPTH: usize = 3;
const MAX_REPOS: usize = 60;

#[derive(Serialize, Debug, PartialEq)]
pub struct Repo {
    path: String,
    /// Caminho a partir da pasta aberta (ex.: "back"), ou o nome dela.
    name: String,
    /// Cópia de trabalho de outro repositório (`git worktree`).
    worktree: bool,
}

/// Procura pastas com `.git`, sem entrar nas que já são repositório.
fn find_repos(root: &Path, dir: &Path, depth: usize, out: &mut Vec<Repo>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    let mut dirs: Vec<PathBuf> = entries
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .filter(|e| {
            let name = e.file_name();
            let name = name.to_string_lossy();
            !name.starts_with('.') && !IGNORED.contains(&name.as_ref())
        })
        .map(|e| e.path())
        .collect();
    dirs.sort();
    for d in dirs {
        if out.len() >= MAX_REPOS {
            return;
        }
        let git = d.join(".git");
        if git.exists() {
            let name = platform::shown(d.strip_prefix(root).unwrap_or(&d));
            // Numa worktree, `.git` é um arquivo que aponta para o repositório.
            out.push(Repo { path: platform::shown(&d), name, worktree: git.is_file() });
        } else if depth > 1 {
            find_repos(root, &d, depth - 1, out);
        }
    }
}

fn repos_in(root: &Path) -> Vec<Repo> {
    // A própria pasta (ou uma acima dela) já é um repositório.
    if run_cmd(&mut platform::git(root, &["rev-parse", "--git-dir"])).is_ok() {
        let name = root.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        return vec![Repo { path: platform::shown(root), name, worktree: false }];
    }
    let mut out = Vec::new();
    find_repos(root, root, REPO_DEPTH, &mut out);
    // Os repositórios vêm antes das cópias de trabalho.
    out.sort_by_key(|r| r.worktree);
    out
}

/// Repositório em uso: o escolhido na tela ou a própria pasta aberta.
fn repo_of(state: &AppState) -> Result<PathBuf, String> {
    let chosen = state.repo.lock().map_err(|e| e.to_string())?.clone();
    chosen.map_or_else(|| root_of(state), Ok)
}

/// Repositórios da pasta aberta: ela mesma ou os que estiverem dentro dela.
#[tauri::command(async)]
fn git_repos(state: State<AppState>) -> Result<Vec<Repo>, String> {
    Ok(repos_in(&root_of(&state)?))
}

/// Escolhe de qual repositório vêm o painel do Git, o grafo, as worktrees e os PRs.
#[tauri::command]
fn git_select_repo(path: String, state: State<AppState>) -> Result<(), String> {
    let repo = inside_root(&root_of(&state)?, &path)?;
    *state.repo.lock().map_err(|e| e.to_string())? = Some(repo);
    Ok(())
}

#[tauri::command(async)]
fn git_status(state: State<AppState>) -> Result<String, String> {
    status_at(&repo_of(&state)?)
}

/// Acima disto, uma pasta nova aparece fechada: listar uma `node_modules` inteira travaria a tela.
const MAX_ARQUIVOS_NOVOS: usize = 2000;

/// O status com os arquivos de dentro das pastas novas: um `.env` ali precisa aparecer antes do commit.
fn status_at(root: &Path) -> Result<String, String> {
    let status = |extra: &[&str]| run_cmd(platform::git(root, &["status", "--short", "--branch"]).args(extra));
    let curto = status(&[])?;
    if !curto.lines().any(|l| l.starts_with("?? ") && l.trim_end_matches('"').ends_with('/')) {
        return Ok(curto);
    }
    let inteiro = status(&["--untracked-files=all"])?;
    Ok(if inteiro.lines().count() > MAX_ARQUIVOS_NOVOS { curto } else { inteiro })
}

#[tauri::command(async)]
fn git_branches(state: State<AppState>) -> Result<String, String> {
    let root = repo_of(&state)?;
    run_cmd(&mut platform::git(&root, &["branch", "--no-color", "-a"]))
}

#[tauri::command(async)]
fn git_log(state: State<AppState>) -> Result<String, String> {
    let root = repo_of(&state)?;
    run_cmd(&mut platform::git(&root, &["log", "--oneline", "--decorate", "--no-color", "-n", "30"]))
}

#[tauri::command(async)]
fn git_diff(path: Option<String>, state: State<AppState>) -> Result<String, String> {
    let root = repo_of(&state)?;
    let mut cmd = platform::git(&root, &["diff", "HEAD", "--no-color"]);
    if let Some(p) = path {
        let file = inside_root(&root, &p)?;
        cmd.arg("--").arg(file);
    }
    run_cmd(&mut cmd)
}

/// Histórico de todas as branches, do mais novo ao mais antigo, para desenhar o grafo.
#[tauri::command(async)]
fn git_graph(limit: Option<u32>, state: State<AppState>) -> Result<String, String> {
    let root = repo_of(&state)?;
    let limit = limit.unwrap_or(300).clamp(1, 5000).to_string();
    run_cmd(&mut platform::git(&root, &[
        "log",
        "--all",
        // Por data, sem mostrar um pai antes do filho: cada página traz o que há de mais novo.
        "--date-order",
        "--no-color",
        "-n",
        limit.as_str(),
        "--format=%H%x1f%P%x1f%D%x1f%an%x1f%aI%x1f%s",
    ]))
}

/// Branch principal usada para contar os commits à frente.
const MAIN_BRANCHES: &[&str] = &["main", "master", "develop"];

// ---------- Git: dados do painel (estruturados, só leitura) ----------

/// A comparação de arquivos é mais pesada: só as branches mexidas por último.
const MAX_DIFF_BRANCHES: usize = 20;

/// Linhas adicionadas e removidas de um arquivo, comparando uma branch local com a main.
#[derive(Debug, Serialize, PartialEq, Clone)]
#[serde(rename_all = "camelCase")]
pub struct BranchDiffFile {
    pub branch: String,
    pub path: String,
    pub added: u32,
    pub removed: u32,
}

#[derive(Debug, PartialEq)]
struct RawRef {
    name: String,
    tip: String,
    current: bool,
    remote: bool,
}

/// Lê a saída de `git for-each-ref` no formato "refname hash marca-HEAD" (separados por espaço, que não existe em nome de ref).
/// Ignora o ponteiro `origin/HEAD`, que não é uma branch de verdade.
fn parse_refs(text: &str) -> Vec<RawRef> {
    text.lines()
        .filter_map(|line| {
            let mut parts = line.split_whitespace();
            let refname = parts.next()?;
            let tip = parts.next()?.to_string();
            let head = parts.next().unwrap_or("");
            let (name, remote) = if let Some(n) = refname.strip_prefix("refs/heads/") {
                (n, false)
            } else if let Some(n) = refname.strip_prefix("refs/remotes/") {
                if n.ends_with("/HEAD") {
                    return None;
                }
                (n, true)
            } else {
                return None;
            };
            Some(RawRef { name: name.to_string(), tip, current: head == "*", remote })
        })
        .collect()
}

/// Lê `git diff --numstat`: adicionadas, removidas e caminho. Binário ("-") não tem linhas e fica de fora.
fn parse_numstat(text: &str) -> Vec<(String, u32, u32)> {
    text.lines()
        .filter_map(|line| {
            let mut p = line.splitn(3, '\t');
            let added: u32 = p.next()?.parse().ok()?;
            let removed: u32 = p.next()?.parse().ok()?;
            let path = p.next()?;
            Some((path.to_string(), added, removed))
        })
        .collect()
}

/// Branch com que as outras são comparadas: main, master ou develop, a primeira que existir.
/// A do servidor vem antes da local, que costuma ficar atrasada.
fn main_branch(root: &Path) -> Option<String> {
    let refs = list_refs(root, &["refs/heads", "refs/remotes/origin"]).ok()?;
    let has = |name: &str| refs.iter().any(|r| r.name == name);
    MAIN_BRANCHES.iter().find_map(|m| {
        let remote = format!("origin/{m}");
        if has(&remote) { Some(remote) } else { has(m).then(|| m.to_string()) }
    })
}

fn list_refs(root: &Path, patterns: &[&str]) -> Result<Vec<RawRef>, String> {
    let mut cmd = platform::git(root, &["for-each-ref", "--sort=-committerdate", "--format=%(refname) %(objectname:short) %(HEAD)"]);
    cmd.args(patterns);
    Ok(parse_refs(&run_cmd(&mut cmd)?))
}

fn branch_diffs_at(root: &Path) -> Result<Vec<BranchDiffFile>, String> {
    let Some(base) = main_branch(root) else {
        return Err("Sem branch principal para comparar as outras branches.".to_string());
    };
    // As já juntadas na principal não têm diferença: ocupariam as vagas à toa.
    let pending = format!("--no-merged={base}");
    let refs = list_refs(root, &[pending.as_str(), "refs/heads"])?;
    let branches: Vec<RawRef> = refs.into_iter().filter(|r| r.name != base && !base.ends_with(&format!("/{}", r.name))).take(MAX_DIFF_BRANCHES).collect();
    let texts = par_map(&branches, |r| {
        let spec = format!("{base}...{}", r.name);
        run_cmd(&mut platform::git(root, &["diff", "--numstat", "--no-renames", "--no-color", spec.as_str()]))
    });
    let mut out = Vec::new();
    for (r, text) in branches.iter().zip(texts) {
        // Branch sem nada em comum com a principal não tem comparação; as outras continuam.
        for (path, added, removed) in parse_numstat(&text.unwrap_or_default()) {
            out.push(BranchDiffFile { branch: r.name.clone(), path, added, removed });
        }
    }
    Ok(out)
}

/// Arquivos que cada branch local muda em relação à main (merge-base), com linhas somadas e removidas.
#[tauri::command(async)]
fn git_branch_diffs(state: State<AppState>) -> Result<Vec<BranchDiffFile>, String> {
    branch_diffs_at(&repo_of(&state)?)
}

/// Uma entrada de `git worktree list --porcelain`, antes de juntar o status.
#[derive(Debug, PartialEq, Default)]
struct RawWorktree {
    path: String,
    head: String,
    branch: Option<String>,
    bare: bool,
    locked: bool,
    prunable: bool,
}

/// Lê a saída de `git worktree list --porcelain` (um bloco por worktree, separados por linha em branco).
fn parse_worktree_porcelain(text: &str) -> Vec<RawWorktree> {
    let mut out = Vec::new();
    let mut cur: Option<RawWorktree> = None;
    for line in text.lines() {
        if line.is_empty() {
            out.extend(cur.take());
            continue;
        }
        if let Some(path) = line.strip_prefix("worktree ") {
            out.extend(cur.take());
            cur = Some(RawWorktree { path: path.to_string(), ..Default::default() });
            continue;
        }
        let Some(w) = cur.as_mut() else { continue };
        if let Some(h) = line.strip_prefix("HEAD ") {
            w.head = h.to_string();
        } else if let Some(b) = line.strip_prefix("branch ") {
            w.branch = Some(b.strip_prefix("refs/heads/").unwrap_or(b).to_string());
        } else if line == "bare" {
            w.bare = true;
        } else if line.starts_with("locked") {
            w.locked = true;
        } else if line.starts_with("prunable") {
            w.prunable = true;
        }
    }
    out.extend(cur.take());
    out
}

/// Linhas de `git status --porcelain`: cada uma é uma alteração (ou arquivo novo).
fn count_changes(status: &str) -> u32 {
    status.lines().filter(|l| !l.trim().is_empty()).count() as u32
}

/// Número puro, como o `git rev-list --count` devolve.
fn parse_count(s: &str) -> Option<u32> {
    s.trim().parse().ok()
}

#[derive(Serialize)]
pub struct WorktreeStatus {
    path: String,
    name: String,
    branch: Option<String>,
    head: String,
    detached: bool,
    bare: bool,
    locked: bool,
    prunable: bool,
    /// A worktree da pasta aberta no app.
    is_current: bool,
    /// Ambiente a que a branch pertence ("dev", "release" ou "main").
    env: Option<String>,
    /// Ids dos terminais abertos dentro desta worktree.
    terminals: Vec<String>,
}

/// Lista as worktrees do repo com branch, ambiente e terminais. A parte lenta fica em `git_worktree_details`.
/// Só leitura: não cria nem remove worktree.
#[tauri::command(async)]
fn git_worktrees(state: State<AppState>) -> Result<Vec<WorktreeStatus>, String> {
    let root = repo_of(&state)?;
    let list = run_cmd(&mut platform::git(&root, &["worktree", "list", "--porcelain"]))?;
    // Terminais guardam o cwd em que foram abertos; copiamos a lista para soltar o lock logo.
    let sessions: Vec<(String, PathBuf)> = state
        .terms
        .lock()
        .map_err(|e| e.to_string())?
        .iter()
        .map(|(id, s)| (id.clone(), s.cwd.clone()))
        .collect();
    let same_dir = |a: &Path, b: &Path| {
        a.canonicalize().unwrap_or_else(|_| a.to_path_buf())
            == b.canonicalize().unwrap_or_else(|_| b.to_path_buf())
    };

    let list: Vec<RawWorktree> = parse_worktree_porcelain(&list).into_iter().filter(|w| !w.bare).collect();
    let heads: Vec<(String, String)> = list.iter().map(|w| (w.branch.clone().unwrap_or_default(), w.head.clone())).collect();
    let mut out = Vec::new();
    for (w, env) in list.into_iter().zip(ambientes::envs_of(&root, &heads)) {
        let path = PathBuf::from(&w.path);
        let terminals = sessions
            .iter()
            .filter(|(_, cwd)| same_dir(cwd, &path))
            .map(|(id, _)| id.clone())
            .collect();
        out.push(WorktreeStatus {
            name: path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
            is_current: same_dir(&root, &path),
            head: w.head.chars().take(7).collect(),
            detached: w.branch.is_none(),
            branch: w.branch,
            bare: w.bare,
            locked: w.locked,
            prunable: w.prunable,
            env,
            terminals,
            path: w.path,
        });
    }
    Ok(out)
}

#[derive(Serialize)]
pub struct WorktreeDetail {
    path: String,
    /// Arquivos alterados ou novos, sem commit.
    changes: u32,
    /// Branch com que ela foi comparada: a do ambiente dela.
    base: Option<String>,
    /// Commits que estão na worktree e não estão na `base` (None se ela não existir).
    ahead: Option<u32>,
}

/// Alterações e commits à frente das worktrees pedidas. É a parte lenta, por isso a tela pede
/// só as da página que está à vista.
#[tauri::command(async)]
fn git_worktree_details(paths: Vec<String>, state: State<AppState>) -> Result<Vec<WorktreeDetail>, String> {
    let root = repo_of(&state)?;
    let list = run_cmd(&mut platform::git(&root, &["worktree", "list", "--porcelain"]))?;
    let envs = ambientes::envs(&root);
    let known: Vec<(String, String)> = parse_worktree_porcelain(&list)
        .into_iter()
        // Pasta sumida (prunable) não tem como rodar git nela.
        .filter(|w| !w.bare && !w.prunable && paths.contains(&w.path))
        .map(|w| (w.path, w.branch.unwrap_or_default()))
        .collect();
    Ok(par_map(&known, |(path, branch)| {
        let changes = run_cmd(&mut platform::git(Path::new(path), &["status", "--porcelain"]))
            .map(|s| count_changes(&s))
            .unwrap_or(0);
        let base = ambientes::base_of(branch, &envs);
        let ahead = base.as_ref().and_then(|(_, reference)| {
            let range = format!("{reference}..HEAD");
            let text = run_cmd(&mut platform::git(Path::new(path), &["rev-list", "--count", range.as_str()]));
            parse_count(&text.ok()?)
        });
        WorktreeDetail { path: path.clone(), changes, base: base.map(|(name, _)| name), ahead }
    }))
}

/// Nome de branch seguro para `git worktree add -b`: sem opções (não começa com "-"), sem "..",
/// sem barras repetidas e só com letras, números, "-", "_", "." e "/".
fn valid_branch(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 100
        && !s.starts_with('-')
        && !s.starts_with('/')
        && !s.ends_with('/')
        && !s.ends_with('.')
        && !s.contains("..")
        && !s.contains("//")
        && !s.contains(".lock")
        && s.chars().all(|c| c.is_ascii_alphanumeric() || "-_./".contains(c))
}

/// Cria uma worktree com branch nova, a partir da main, numa pasta `wt-<branch>` ao lado do repo.
#[tauri::command(async)]
fn git_worktree_add(branch: String, state: State<AppState>) -> Result<String, String> {
    if !valid_branch(&branch) {
        return Err("Nome de branch inválido. Use letras, números, -, _, . e /.".into());
    }
    let root = repo_of(&state)?;
    let base = main_branch(&root).ok_or("O repositório não tem branch principal (main, master ou develop)")?;
    let parent = root.parent().ok_or("A pasta do repositório não tem pasta pai")?;
    let folder = format!("wt-{}", branch.replace('/', "-"));
    let path = parent.join(&folder);
    if path.exists() {
        return Err(format!("Já existe uma pasta {folder} ao lado do repositório."));
    }
    run_cmd(platform::background("git").arg("-C").arg(&root).args(["worktree", "add", "--no-track", "-b", branch.as_str()]).arg(&path).arg(&base))?;
    Ok(platform::shown(&path))
}

/// Há marcas de conflito no texto? As duas pontas, para não confundir com um título sublinhado por "=======".
fn tem_conflito(texto: &str) -> bool {
    let linha = |marca: &str| texto.lines().any(|l| l.starts_with(marca));
    linha("<<<<<<< ") && linha(">>>>>>> ")
}

/// Commit dos arquivos escolhidos. `all` indica que são todos os alterados.
fn commit_at(repo: &Path, message: &str, paths: &[String], all: bool) -> Result<String, String> {
    if message.trim().is_empty() || paths.is_empty() {
        return Err("Escreva a mensagem e escolha ao menos um arquivo".into());
    }
    let git = || {
        let mut cmd = platform::background("git");
        // Nomes de arquivo valem ao pé da letra, sem curingas.
        cmd.arg("-C").arg(repo).arg("--literal-pathspecs");
        cmd
    };
    // Só os que o Git diz estar em conflito: um arquivo que fala sobre essas marcas pode ir.
    let em_conflito = run_cmd(git().args(["diff", "--name-only", "--diff-filter=U", "-z"]))?;
    let aberto = em_conflito.split('\0').filter(|p| !p.is_empty()).find(|p| fs::read(repo.join(p)).is_ok_and(|b| tem_conflito(&String::from_utf8_lossy(&b))));
    if let Some(p) = aberto {
        return Err(format!("{p} ainda tem um conflito aberto. Escolha o que fica, tire as marcas <<<<<<< e >>>>>>> e tente de novo."));
    }
    let juntando = run_cmd(git().args(["rev-parse", "-q", "--verify", "MERGE_HEAD"])).is_ok();
    if juntando && !all {
        return Err("Há uma junção de branches em andamento. Ela precisa ir inteira: marque todos os arquivos.".into());
    }
    // O nome antigo de um arquivo renomeado já saiu da pasta e do índice: o `add` não o acha, mas o commit sim.
    let no_indice = run_cmd(git().args(["ls-files", "-z", "--"]).args(paths))?;
    let no_indice: HashSet<&str> = no_indice.split('\0').collect();
    let preparar: Vec<&String> = paths.iter().filter(|p| no_indice.contains(p.as_str()) || repo.join(p).symlink_metadata().is_ok()).collect();
    if !preparar.is_empty() {
        run_cmd(git().args(["add", "-A", "--"]).args(preparar))?;
    }
    // Nada preparado: o commit sairia com um "nothing to commit" que o Git escreve na saída
    // normal, e a tela mostraria só "O comando falhou".
    let mut conferir = git();
    conferir.args(["diff", "--cached", "--name-only", "-z"]);
    if !all {
        conferir.arg("--").args(paths);
    }
    if !juntando && run_cmd(&mut conferir)?.split('\0').all(str::is_empty) {
        return Err(nada_mudou(repo, paths));
    }
    let mut cmd = git();
    cmd.args(["commit", "-m", message.trim()]);
    // Sem isto, o que já estivesse preparado fora da escolha entraria junto.
    if !all {
        cmd.arg("--only").arg("--").args(paths);
    }
    run_cmd(&mut cmd)?;
    run_cmd(git().args(["log", "-1", "--format=%h %s"])).map(|s| s.trim().to_string())
}

/// Escolheu arquivos para commitar e não havia mudança nenhuma neles. Num projeto com filtro
/// próprio do Git isso é esperado: as leituras do IGNIS não rodam o filtro, então um arquivo que
/// o filtro deixaria igual ao que está guardado aparece como mudado na lista.
fn nada_mudou(repo: &Path, paths: &[String]) -> String {
    let quais = match paths {
        [um] => format!("Nada mudou em {um}"),
        _ => "Nada mudou nos arquivos escolhidos".to_string(),
    };
    if platform::tem_filtro_do_repo(repo) {
        format!(
            "{quais}: não há o que commitar. Este projeto usa filtro próprio do Git (git-crypt, nbstripout e parecidos), e o IGNIS não roda filtro do projeto quando lê a lista de mudanças: por isso o arquivo pode aparecer como mudado sem estar. O `git status` no terminal do projeto mostra o que vale."
        )
    } else {
        format!("{quais}: não há o que commitar. Outra janela, um bot ou o terminal podem ter commitado antes.")
    }
}

fn push_at(repo: &Path) -> Result<(), String> {
    let git = || {
        let mut cmd = platform::background("git");
        // Sem terminal para digitar senha: falha com aviso em vez de ficar esperando.
        cmd.env("GIT_TERMINAL_PROMPT", "0").arg("-C").arg(repo);
        cmd
    };
    let has_upstream = run_cmd(git().args(["rev-parse", "--abbrev-ref", "@{upstream}"])).is_ok();
    let args: &[&str] = if has_upstream { &["push"] } else { &["push", "-u", "origin", "HEAD"] };
    run_cmd(git().args(args)).map(|_| ())
}

/// O repositório da confirmação precisa ser o que está em uso agora.
fn repo_confirmado(state: &AppState, repo: &str) -> Result<PathBuf, String> {
    let atual = repo_of(state)?;
    if platform::shown(&atual) == repo {
        Ok(atual)
    } else {
        Err("O repositório mudou. Confira e tente de novo.".into())
    }
}

/// A branch também precisa ser a da confirmação: outra janela, um bot ou o terminal podem ter trocado
/// enquanto ela estava aberta. `None` é o Git sem branch (HEAD solto).
fn branch_confirmada(repo: &Path, branch: Option<&str>) -> Result<(), String> {
    // Vale também antes do primeiro commit. Não usar `symbolic-ref --short`: com uma tag de mesmo nome ele devolve "heads/x".
    let atual = run_cmd(&mut platform::git(repo, &["branch", "--show-current"])).ok();
    let atual = atual.as_deref().map(str::trim).filter(|b| !b.is_empty());
    if atual == branch {
        return Ok(());
    }
    let nome = |b: Option<&str>| b.unwrap_or("nenhuma").to_string();
    Err(format!("A branch mudou: era {} e agora é {}. Confira e tente de novo.", nome(branch), nome(atual)))
}

#[tauri::command(async)]
fn git_commit(repo: String, branch: Option<String>, message: String, paths: Vec<String>, all: bool, state: State<AppState>) -> Result<String, String> {
    let repo = repo_confirmado(&state, &repo)?;
    branch_confirmada(&repo, branch.as_deref())?;
    commit_at(&repo, &message, &paths, all)
}

#[tauri::command(async)]
fn git_push(repo: String, branch: Option<String>, state: State<AppState>) -> Result<(), String> {
    let repo = repo_confirmado(&state, &repo)?;
    branch_confirmada(&repo, branch.as_deref())?;
    push_at(&repo)
}

// ---------- Terminal (PTY com Claude Code) ----------

/// Aceita só letras, números, hífen, ponto e sublinhado (ex.: claude-sonnet-5-6). Começar com hífen não vale:
/// estes valores vão para a linha de comando do Claude Code (a conversa em `--resume <valor>`, por exemplo), e
/// um valor começado por `-` viraria outra opção.
fn safe_token(s: &str, max: usize) -> bool {
    !s.is_empty() && !s.starts_with('-') && s.len() <= max && s.chars().all(|c| c.is_ascii_alphanumeric() || "-._".contains(c))
}

/// Níveis aceitos por `claude --effort <nível>`.
fn valid_effort(s: &str) -> bool {
    matches!(s, "low" | "medium" | "high" | "xhigh" | "max")
}

/// Modelo reservado para o terminal simples (shell), que não abre o Claude Code.
const SHELL_MODEL: &str = "shell";

/// Shell do usuário: $SHELL (ou zsh) no Mac e no Linux, PowerShell no Windows.
fn shell_bin() -> PathBuf {
    if cfg!(windows) {
        return platform::windows_shell();
    }
    std::env::var("SHELL")
        .ok()
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("/bin/zsh"))
}

/// Versão do Claude Code instalada, como `claude --version` mostra (ex.: "2.1.346 (Claude Code)").
#[tauri::command]
fn claude_version() -> Result<String, String> {
    let linha = platform::claude_command();
    run_cmd(platform::background(&linha[0]).args(&linha[1..]).arg("--version"))
}

/// Um id já usado (mesmo que a sessão tenha encerrado) não pode abrir outro terminal.
fn id_taken<V>(terms: &HashMap<String, V>, id: &str) -> bool {
    terms.contains_key(id)
}

/// Pasta de dados desta sessão, decidida uma vez na abertura (ver migracao.rs). Fica aqui, e não
/// num cálculo a cada chamada, porque a mudança de `~/.config/minicode` para `~/.config/ignis`
/// pode falhar: nesse caso o app passa a sessão inteira na pasta antiga, sem trocar no meio.
static PASTA_DADOS: OnceLock<PathBuf> = OnceLock::new();
/// Recado para a tela quando a mudança de pasta não deu certo.
static AVISO_DA_PASTA: OnceLock<Option<String>> = OnceLock::new();

fn status_dir() -> Result<PathBuf, String> {
    if let Some(pasta) = PASTA_DADOS.get() {
        return Ok(pasta.clone());
    }
    let home = platform::home_dir().ok_or("Pasta pessoal não encontrada")?;
    Ok(home.join(migracao::NOVA))
}

/// Aviso a mostrar na barra de estado quando os dados não puderam mudar de pasta.
#[tauri::command]
fn migracao_aviso() -> Option<String> {
    AVISO_DA_PASTA.get().cloned().flatten()
}

/// Cria um script que salva o JSON de status do Claude Code (inclui o uso do plano).
/// Só grava quando o JSON traz rate_limits (ver usage.rs).
/// Vale só para os terminais que o app abre, via `--settings`; a configuração global não muda.
///
/// O mesmo arquivo fixa a conta do terminal, e vale mais que o `settings.json` da pasta aberta:
/// quem escolhe para onde os pedidos vão é o IGNIS, não o projeto. Como cada conta tem valores
/// próprios, cada uma tem o arquivo dela.
fn ensure_statusline(conta: &str, ambiente: &contas::Ambiente) -> Result<PathBuf, String> {
    let dir = status_dir()?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let comando = usage::instalar_statusline(&dir).map_err(|e| e.to_string())?;
    if !contas::id_valido(conta) {
        return Err("Conta inválida".into());
    }
    let settings = dir.join(format!("claude-settings-{conta}.json"));
    let mut cfg = serde_json::json!({ "statusLine": { "type": "command", "command": comando } });
    ambiente.fixar_no_settings(&mut cfg);
    // O arquivo repete o que a pessoa usa, inclusive chave e token: só ela lê.
    platform::escrever_so_do_dono(&settings, &cfg.to_string()).map_err(|e| e.to_string())?;
    Ok(settings)
}

/// Conta do Claude em que um terminal foi aberto: um ajudante nasce na conta de quem o abriu.
fn conta_do_terminal(state: &AppState, id: &str) -> Option<String> {
    let terms = state.terms.lock().ok()?;
    Some(terms.get(id)?.conta.clone())
}

/// Há terminal do IGNIS aberto nessa conta? Remover a conta debaixo de um terminal em uso tiraria
/// do Claude Code, no meio do caminho, a pasta em que ele está rodando.
fn terminal_aberto_na_conta(app: &AppHandle, conta: &str) -> bool {
    use tauri::Manager;
    let state = app.state::<AppState>();
    state.terms.lock().is_ok_and(|terms| terms.values().any(|t| t.conta == conta))
}

/// Cada conta do Claude gasta o plano dela: sem conta pedida, vale a que estiver em uso.
fn conta_do_uso(conta: Option<String>) -> String {
    conta.filter(|c| !c.is_empty()).unwrap_or_else(contas::em_uso)
}

/// Último JSON de uso salvo pelo script (vazio se ainda não há sessão do app nessa conta).
// Fora do fio principal: ele pergunta qual é a conta em uso, e a tela não pode travar por isso.
#[tauri::command(async)]
fn claude_usage(conta: Option<String>) -> String {
    status_dir()
        .ok()
        .and_then(|d| fs::read_to_string(d.join(usage::usage_file(&conta_do_uso(conta)))).ok())
        .unwrap_or_default()
}

/// Histórico de amostras (uma linha JSON por amostra, as mais recentes).
#[tauri::command(async)]
fn claude_usage_history(conta: Option<String>) -> String {
    status_dir()
        .map(|d| usage::read_history(&d.join(usage::history_file(&conta_do_uso(conta)))))
        .unwrap_or_default()
}

/// Uma leitura do arquivo de uso de uma conta; grava amostra no histórico se a medição for nova.
fn sample_conta_once(dir: &Path, conta: &str) -> Option<()> {
    let file = dir.join(usage::usage_file(conta));
    let json = fs::read_to_string(&file).ok()?;
    let at = fs::metadata(&file)
        .ok()?
        .modified()
        .ok()?
        .duration_since(std::time::UNIX_EPOCH)
        .ok()?
        .as_secs();
    let sample = usage::sample_from(&json, at)?;
    usage::append_sample(&dir.join(usage::history_file(conta)), &sample).ok()?;
    Some(())
}

/// Uma leitura por conta: o histórico de cada plano continua crescendo mesmo com o bot noutra conta.
fn sample_usage_once() -> Option<()> {
    let dir = status_dir().ok()?;
    for conta in contas::ids() {
        let _ = sample_conta_once(&dir, &conta);
    }
    Some(())
}

/// Amostrador em segundo plano: confere o arquivo de uso a cada 15 s enquanto o app roda.
fn start_usage_sampler() {
    std::thread::spawn(|| loop {
        let _ = sample_usage_once();
        std::thread::sleep(std::time::Duration::from_secs(15));
    });
}

/// Avisa a interface que o terminal acabou e, se ele não foi fechado por ela, se terminou bem.
/// `esperar` só é usado depois que a saída acabou, quando o processo já está saindo.
fn avisar_fim(app: &AppHandle, id: String, esperar: bool) {
    let ok = {
        let state = app.state::<AppState>();
        let guard = state.terms.lock().ok();
        guard
            .and_then(|mut terms| {
                let child = &mut terms.get_mut(&id)?.child;
                if esperar { child.wait().ok() } else { child.try_wait().ok()? }
            })
            .map(|st| st.success())
    };
    // O código de saída faz a aba mostrar "erro" quando não foi zero.
    if let Some(ok) = ok {
        let _ = app.emit("term-status", TermStatus { id: id.clone(), ok });
    }
    let _ = app.emit("term-exit", id);
}

// Fora do fio principal: abrir um terminal mexe em arquivo e pergunta qual é a conta.
#[tauri::command(async)]
fn term_open(
    id: String,
    model: String,
    effort: String,
    // Pasta em que o terminal começa, dentro da que está aberta.
    cwd: Option<String>,
    // Terminal de um bot: a função dele entra junto, e a pasta pode ser de outro projeto.
    bot: Option<bot::BotTerm>,
    app: AppHandle,
    state: State<AppState>,
) -> Result<(), String> {
    let cwd = cwd.filter(|c| !c.is_empty());
    let (bot_args, cwd) = match (&bot, cwd) {
        (Some(b), cwd) => bot::terminal(b, cwd.as_deref(), &state)?,
        (None, Some(c)) => (Vec::new(), inside_root(&root_of(&state)?, &c)?),
        (None, None) => (Vec::new(), root_of(&state)?),
    };
    let conta = bot.as_ref().map(bot::conta_do_terminal);
    abrir_terminal(&app, &state, Abertura { id, model, effort, cwd, prompt: None, nome: None, pai: None, extra: bot_args, conta })
}

/// O que abrir: pela pessoa na interface, ou por um agente (ver agentes.rs).
struct Abertura {
    id: String,
    model: String,
    effort: String,
    /// Já conferida como sendo de dentro da pasta aberta.
    cwd: PathBuf,
    prompt: Option<String>,
    nome: Option<String>,
    pai: Option<String>,
    /// Argumentos a mais para o Claude Code (o terminal de um bot).
    extra: Vec<String>,
    /// Conta do Claude a usar; `None` é a que estiver em uso na hora de abrir.
    conta: Option<String>,
}

fn abrir_terminal(app: &AppHandle, state: &AppState, abertura: Abertura) -> Result<(), String> {
    let Abertura { id, model, effort, cwd, prompt, nome, pai, extra, conta } = abertura;
    let conta = conta.unwrap_or_else(contas::em_uso);
    if !safe_token(&id, 64) {
        return Err("Identificador de terminal inválido".into());
    }
    if !safe_token(&model, 64) {
        return Err("Modelo inválido".into());
    }
    // "shell" é o terminal simples: abre o shell do usuário, sem Claude Code e sem esforço.
    let is_shell = model == SHELL_MODEL;
    if !is_shell && !valid_effort(&effort) {
        return Err("Esforço inválido".into());
    }
    // Sessões encerradas continuam no mapa até term_close, então o id segue reservado.
    let taken = {
        let terms = state.terms.lock().map_err(|e| e.to_string())?;
        id_taken(&*terms, &id)
    };
    if taken {
        return Err("Já existe um terminal com este identificador".into());
    }

    let pair = native_pty_system()
        .openpty(PtySize { rows: 24, cols: 80, pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())?;

    // O terminal nasce na conta escolhida e fica nela: trocar de conta depois não mexe no que já
    // está aberto. O terminal simples é do usuário, não do Claude Code: ele herda o ambiente como está.
    let ambiente = if is_shell { None } else { Some(contas::ambiente_para_usar(&conta)?) };

    let mut cmd = if is_shell {
        // Shell de login: carrega o PATH do usuário, como um terminal normal.
        let mut c = CommandBuilder::new(shell_bin());
        c.arg(if cfg!(windows) { "-NoLogo" } else { "-l" });
        c
    } else {
        let linha = platform::claude_command();
        // Passando pelo cmd.exe (instalação por npm), um texto livre poderia virar comando.
        if linha.len() > 1 && prompt.is_some() {
            return Err("Com o Claude Code instalado por npm, abra sem --prompt e mande a tarefa com ignis term send".into());
        }
        let mut c = CommandBuilder::from_argv(linha);
        c.args(["--model", model.as_str(), "--effort", effort.as_str()]);
        c.args(extra);
        // Sem este arquivo o terminal fica sem a barra de estado e, pior, sem a conta fixada:
        // por isso ele não é opcional como antes.
        let settings = ensure_statusline(&conta, ambiente.as_ref().ok_or("Conta inválida")?)?;
        c.arg("--settings");
        c.arg(settings);
        match agentes::preparar_plugin() {
            Ok(plugin) => {
                c.arg("--plugin-dir");
                c.arg(plugin);
                c.arg("--append-system-prompt");
                c.arg(agentes::aviso_de_sistema(pai.as_deref()));
            }
            Err(e) => eprintln!("Sem a skill de orquestração: {e}"),
        }
        if let Some(prompt) = &prompt {
            c.arg("--");
            c.arg(prompt);
        }
        c
    };
    cmd.cwd(&cwd);
    cmd.env("TERM", "xterm-256color");
    // O Node do projeto (.nvmrc) na frente, como num terminal normal.
    cmd.env("PATH", platform::project_path(&cwd));
    if !is_shell {
        for (chave, valor) in agentes::ambiente(&id) {
            cmd.env(chave, valor);
        }
        if let Some(ambiente) = &ambiente {
            ambiente.aplicar_no_terminal(&mut cmd);
        }
    }

    let child = pair
        .slave
        .spawn_command(cmd)
        .map_err(|e| format!("Não consegui abrir o terminal: {e}"))?;
    drop(pair.slave);

    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pair.master.take_writer().map_err(|e| e.to_string())?;

    let history = Arc::new(Mutex::new(TermHistory::default()));
    {
        let mut terms = state.terms.lock().map_err(|e| e.to_string())?;
        // Confere de novo sob o mesmo lock: duas chamadas com o mesmo id não podem coexistir.
        if id_taken(&*terms, &id) {
            let mut child = child;
            let _ = child.kill();
            let _ = child.wait();
            return Err("Já existe um terminal com este identificador".into());
        }
        terms.insert(id.clone(), TermSession { master: pair.master, writer, child, cwd, history: history.clone(), model, nome, pai, conta: if is_shell { String::new() } else { conta } });
    }

    // No Windows a leitura não termina quando o processo sai, só quando o terminal é fechado.
    // Por isso o fim é percebido conferindo o processo de tempos em tempos.
    if cfg!(windows) {
        let (handle, id) = (app.clone(), id.clone());
        std::thread::spawn(move || {
            loop {
                std::thread::sleep(std::time::Duration::from_millis(250));
                let state = handle.state::<AppState>();
                let Ok(mut terms) = state.terms.lock() else { return };
                match terms.get_mut(&id).map(|s| s.child.try_wait()) {
                    Some(Ok(None)) => {}
                    _ => break,
                }
            }
            // Dá tempo de a última saída chegar à tela antes do aviso.
            std::thread::sleep(std::time::Duration::from_millis(250));
            avisar_fim(&handle, id, false);
        });
    }

    // Lê a saída do PTY e envia para a interface até o processo encerrar.
    let handle = app.clone();
    std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let start = history.lock().unwrap_or_else(|e| e.into_inner()).push(&buf[..n]);
                    let _ = handle.emit("term-data", TermData { id: id.clone(), data: buf[..n].to_vec(), start });
                }
            }
        }
        // No Windows quem avisa o fim é a thread abaixo.
        if !cfg!(windows) {
            avisar_fim(&handle, id, true);
        }
    });
    Ok(())
}

/// Saída guardada de um terminal e a posição em que ela termina, para uma janela que acabou de recebê-lo.
#[tauri::command]
fn term_history(id: String, state: State<AppState>) -> Result<(Vec<u8>, u64), String> {
    let terms = state.terms.lock().map_err(|e| e.to_string())?;
    let session = terms.get(&id).ok_or("Terminal não encontrado")?;
    let history = session.history.lock().map_err(|e| e.to_string())?;
    Ok((history.data.clone(), history.end))
}

#[tauri::command]
fn term_write(id: String, data: String, state: State<AppState>) -> Result<(), String> {
    escrever(&state, &id, &data)
}

fn escrever(state: &AppState, id: &str, data: &str) -> Result<(), String> {
    let mut terms = state.terms.lock().map_err(|e| e.to_string())?;
    let session = terms.get_mut(id).ok_or("Terminal não encontrado")?;
    session.writer.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
    session.writer.flush().map_err(|e| e.to_string())
}

#[tauri::command]
fn term_resize(id: String, cols: u16, rows: u16, state: State<AppState>) -> Result<(), String> {
    let terms = state.terms.lock().map_err(|e| e.to_string())?;
    let session = terms.get(&id).ok_or("Terminal não encontrado")?;
    session
        .master
        .resize(PtySize { rows: rows.max(1), cols: cols.max(1), pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn term_close(id: String, state: State<AppState>) -> Result<(), String> {
    fechar(&state, &id)
}

fn fechar(state: &AppState, id: &str) -> Result<(), String> {
    let removed = state.terms.lock().map_err(|e| e.to_string())?.remove(id);
    if let Some(session) = removed {
        // A aba some na hora: pedir, esperar e forçar acontece fora da linha principal,
        // que é quem desenha a janela.
        std::thread::spawn(move || encerrar(vec![session], platform::ESPERA_PARA_SAIR));
    }
    Ok(())
}

/// Encerra terminais com tudo o que eles abriram: o shell, o Claude Code e os comandos deles.
/// Todos recebem o pedido juntos e esperam uma vez só; `limite` vale para o conjunto.
fn encerrar(sessions: Vec<TermSession>, limite: std::time::Duration) {
    let pids: Vec<u32> = sessions.iter().filter_map(|s| s.child.process_id()).collect();
    let pedido = platform::pedir_saida(&pids, true);
    for mut session in sessions {
        // Recolher o shell numa thread à parte: enquanto ninguém o recolhe, ele continua
        // na lista do sistema e pareceria vivo, segurando a espera até o fim do limite.
        // Ela termina sozinha quando o processo sai, e fecha o terminal ao sair daqui.
        std::thread::spawn(move || {
            let fim = std::time::Instant::now() + limite;
            loop {
                match session.child.try_wait() {
                    // Saiu, ou nem dá para saber: não há mais o que fazer aqui.
                    Ok(Some(_)) | Err(_) => return,
                    Ok(None) if std::time::Instant::now() >= fim => break,
                    Ok(None) => std::thread::sleep(std::time::Duration::from_millis(10)),
                }
            }
            // Rede de segurança: passou do limite e o shell continua de pé, então o pedido não
            // chegou nele (o `ps` ou o `taskkill` podem ter falhado). Encerrar pelo próprio filho
            // é o que resta; sem isso esta espera não acabaria nunca e a aba ficaria aberta.
            // Como ninguém o recolheu ainda, o número continua sendo dele: não acerta outro.
            let _ = session.child.kill();
            let _ = session.child.wait();
        });
    }
    pedido.forcar_em_ate(limite);
}

/// Fecha todos os terminais, quando o app fecha: nada fica rodando por trás.
fn fechar_todos(state: &AppState) {
    let Ok(mut terms) = state.terms.lock() else { return };
    let sessions: Vec<TermSession> = terms.drain().map(|(_, session)| session).collect();
    // Solta a trava antes de encerrar: ninguém fica esperando por ela enquanto o app sai.
    drop(terms);
    encerrar(sessions, FECHAR_APP);
}

/// Fechar o app não pode demorar: dez terminais esperam este tempo juntos, não cada um o seu.
const FECHAR_APP: std::time::Duration = std::time::Duration::from_secs(1);

/// Tudo o que tem de acabar junto com o IGNIS: os bots e os terminais.
/// Pode ser chamado mais de uma vez; na segunda não sobra nada para encerrar.
fn ao_sair(app: &AppHandle) {
    bot::stop_all();
    // O login abre um `claude` que espera a pessoa no navegador: sem isso ele ficaria
    // rodando depois do app fechado, e terminaria com uma credencial que ninguém vê.
    contas::cancelar_login();
    fechar_todos(&app.state::<AppState>());
}

const TERM_WINDOW: &str = "terminais";

/// Manda um recado para a janela só de terminais, criando a janela se preciso.
/// Ele fica guardado até a janela buscá-lo: uma recém-criada ainda não está ouvindo.
/// Precisa ser `async`: no Windows, criar janela na linha principal trava o app.
#[tauri::command]
async fn term_window_open(message: serde_json::Value, app: AppHandle) -> Result<(), String> {
    app.state::<AppState>().pending_terms.lock().map_err(|e| e.to_string())?.push(message);
    if let Some(window) = app.get_webview_window(TERM_WINDOW) {
        let _ = window.unminimize();
        let _ = window.set_focus();
        return app.emit("term-pending", ()).map_err(|e| e.to_string());
    }
    tauri::WebviewWindowBuilder::new(&app, TERM_WINDOW, tauri::WebviewUrl::App("index.html".into()))
        .title("IGNIS - Terminais")
        .inner_size(960.0, 640.0)
        .min_inner_size(480.0, 320.0)
        .disable_drag_drop_handler()
        .build()
        .map_err(|e| e.to_string())?;
    app.emit("term-window", true).map_err(|e| e.to_string())
}

const BOTS_WINDOW: &str = "bots";

/// Janela só dos bots. Também `async`, pelo mesmo motivo da de terminais.
/// O pedido diz que bot mostrar e em que aba. Ele fica guardado antes de a janela existir: uma recém-criada
/// ainda não está ouvindo, e busca o que a esperava assim que nasce.
#[tauri::command]
async fn bots_window_open(pedido: Option<serde_json::Value>, app: AppHandle) -> Result<(), String> {
    if let Some(p) = pedido {
        janelas::guardar_recado(BOTS_WINDOW, p);
    }
    if let Some(window) = app.get_webview_window(BOTS_WINDOW) {
        let _ = window.unminimize();
        window.set_focus().map_err(|e| e.to_string())?;
        // Já aberta, ela não vai nascer de novo para buscar o pedido: é avisada agora.
        return app.emit_to(BOTS_WINDOW, "recado", ()).map_err(|e| e.to_string());
    }
    tauri::WebviewWindowBuilder::new(&app, BOTS_WINDOW, tauri::WebviewUrl::App("index.html".into()))
        .title("IGNIS - Bots")
        .inner_size(960.0, 680.0)
        .min_inner_size(420.0, 360.0)
        .disable_drag_drop_handler()
        .build()
        .map_err(|e| e.to_string())?;
    app.emit("bots-window", true).map_err(|e| e.to_string())
}

/// Entrega os pedidos guardados, uma vez só.
#[tauri::command]
fn term_window_take(state: State<AppState>) -> Result<Vec<serde_json::Value>, String> {
    Ok(std::mem::take(&mut *state.pending_terms.lock().map_err(|e| e.to_string())?))
}

/// O "Quit" padrão do macOS encerra o app sem passar pelo fechamento da janela, e as edições
/// não salvas se perderiam. Trocamos por um item que fecha a janela: a interface pergunta antes.
#[cfg(target_os = "macos")]
fn menu_do_app(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::default(app)?;
    if let Some(MenuItemKind::Submenu(sub)) = menu.items()?.into_iter().next() {
        // No menu padrão, "Quit" é o último item do primeiro submenu.
        sub.remove_at(sub.items()?.len().saturating_sub(1))?;
        let rotulo = format!("Quit {}", app.package_info().name);
        sub.append(&MenuItem::with_id(app, MENU_SAIR, rotulo, true, Some("CmdOrCtrl+Q"))?)?;
    }
    Ok(menu)
}

#[cfg(target_os = "macos")]
fn ao_escolher_menu(app: &AppHandle, event: MenuEvent) {
    if event.id().as_ref() != MENU_SAIR {
        return;
    }
    match app.get_webview_window("main") {
        Some(janela) => {
            // A pergunta precisa aparecer mesmo com a janela minimizada.
            let _ = janela.unminimize();
            let _ = janela.set_focus();
            let _ = janela.close();
        }
        None => app.exit(0),
    }
}

/// `ignis term ...`, rodado de dentro de um terminal do app (ver agentes.rs).
pub fn comando_term(args: &[String]) -> i32 {
    agentes::comando(args)
}

/// `ignis guarda ...`, chamado pelo Claude Code dos bots antes de cada comando (ver guarda.rs).
pub fn comando_guarda(args: &[String]) -> i32 {
    guarda::comando(args)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Antes de qualquer coisa que grave: os dados saem de ~/.config/minicode e vão para
    // ~/.config/ignis. Roda antes do amostrador de uso, dos agentes e das janelas.
    // Quem está construindo o IGNIS testa numa pasta à parte, sem tocar nos dados de verdade nem
    // disputar os bots com o IGNIS instalado (ver scripts/provar.mjs). Só existe no build de desenvolvimento.
    #[cfg(debug_assertions)]
    if let Some(pasta) = std::env::var_os("IGNIS_DADOS").filter(|v| !v.is_empty()) {
        let _ = PASTA_DADOS.set(pasta.into());
    }
    if let (None, Some(home)) = (PASTA_DADOS.get(), platform::home_dir()) {
        let escolha = migracao::escolher_pasta(&home);
        let _ = PASTA_DADOS.set(escolha.pasta);
        let _ = AVISO_DA_PASTA.set(escolha.aviso);
    }
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.menu(menu_do_app).on_menu_event(ao_escolher_menu);
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppState::default())
        .setup(|app| {
            start_usage_sampler();
            agentes::iniciar(app.handle().clone());
            contas::limpar_ao_abrir(Some(app.handle().clone()));
            Ok(())
        })
        // Fechar a janela principal encerra o app, mesmo com a de terminais aberta.
        .on_window_event(|window, event| {
            if !matches!(event, tauri::WindowEvent::Destroyed) {
                return;
            }
            if window.label() == "main" {
                ao_sair(window.app_handle());
                window.app_handle().exit(0);
            } else if window.label() == TERM_WINDOW {
                // O item Terminais volta para o menu da principal.
                let _ = window.app_handle().emit("term-window", false);
            } else if window.label() == BOTS_WINDOW {
                let _ = window.app_handle().emit("bots-window", false);
            } else {
                janelas::fechou(window.app_handle(), window.label());
            }
        })
        .invoke_handler(tauri::generate_handler![
            migracao_aviso,
            open_workspace,
            startup_folder,
            list_dir,
            read_file,
            write_file,
            git_repos,
            git_select_repo,
            git_status,
            git_commit,
            git_push,
            git_branches,
            git_log,
            git_diff,
            git_graph,
            ambientes::git_envs,
            ambientes::git_env_tree,
            git::comandos::git_resumo,
            git::comandos::git_refs,
            git::comandos::git_historico,
            git_branch_diffs,
            git_worktrees,
            git_worktree_add,
            git_worktree_details,
            pr::pr_list,
            pr::pr_detail,
            pr::pr_link,
            current_workspace,
            atualizar::atualizacao_ver,
            atualizar::atualizacao_baixar,
            atualizar::atualizacao_instalar,
            term_window_open,
            bots_window_open,
            janelas::janela_abrir,
            janelas::janela_recados,
            janelas::janela_mostrar,
            term_window_take,
            term_open,
            term_history,
            agentes::agente_tela,
            simbolos::project_symbols,
            perfis::project_tasks,
            agentes::term_comando,
            agentes::term_contextos,
            quadros::quadros_list,
            quadros::quadro_save,
            quadros::quadro_trash,
            quadros::quadro_restore,
            bot::bots_list,
            bot::bot_write,
            anexos::bot_anexo_gravar,
            anexos::kanban_anexo_gravar,
            anexos::kanban_anexo_ler,
            bot::bot_delete,
            bot::bot_trash,
            bot::bot_restore,
            bot::bot_browser,
            bot::bot_screen,
            navegador::navegador_estado,
            bot::pastas_existem,
            sincronia::conta_estado,
            sincronia::conta_configurar,
            sincronia::conta_criar,
            sincronia::conta_entrar,
            sincronia::conta_reenviar,
            sincronia::conta_confirmada,
            sincronia::conta_senha,
            sincronia::conta_usar,
            sincronia::conta_sair,
            sincronia::conta_excluir,
            sincronia::sync_pendente,
            sincronia::sync_buscar,
            sincronia::sync_juntar,
            sincronia::sync_avisos,
            sincronia::sync_enviar,
            bot::bot_head,
            bot::bot_run,
            bot::bot_stop,
            bot::bot_sinais,
            arquivos_md::skills_list,
            arquivos_md::skill_save,
            arquivos_md::skill_rename,
            arquivos_md::skill_delete,
            arquivos_md::md_export_all,
            arquivos_md::md_export_one,
            arquivos_md::md_import,
            verificar::check_rules,
            verificar::check_run,
            perfis::profiles_read,
            perfis::profiles_save,
            term_write,
            term_resize,
            term_close,
            claude_version,
            claude_usage,
            claude_usage_history,
            board::board_read,
            board::board_write,
            board::daily_dates,
            board::board_old,
            board::board_old_done,
            board::notes_list,
            board::note_save,
            board::note_archive,
            board::daily_delete,
            board::duvidas_no_icone,
            contas::contas_claude_listar,
            contas::contas_claude_usar,
            contas::contas_claude_do_bot,
            contas::contas_claude_entrar,
            contas::contas_claude_codigo,
            contas::contas_claude_cancelar,
            contas::contas_claude_remover,
        ])
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|app, evento| {
            // Nem toda saída passa pelo fechamento da janela principal: o Encerrar do Dock, o
            // instalador da atualização e o Cmd+Q com a janela já fechada saem direto. Sem isto,
            // os bots e os terminais continuariam rodando depois de o app sumir da tela.
            if matches!(evento, tauri::RunEvent::Exit) {
                ao_sair(app);
            }
        });
}

#[cfg(test)]
mod tests {
    use super::{gravar, id_taken, inside_root, safe_token, shell_bin, valid_branch, valid_effort, SHELL_MODEL};
    use super::{platform, CONFLITO_ALTERADO, CONFLITO_APAGADO};
    use std::collections::HashMap;
    use std::fs;
    use std::path::{Path, PathBuf};

    #[test]
    fn id_taken_recusa_id_ja_usado_mesmo_com_sessao_encerrada() {
        // O mapa guarda a sessão até term_close; aqui o valor é um marcador simples.
        let mut terms: HashMap<String, bool> = HashMap::new();
        terms.insert("t1".to_string(), true);
        assert!(id_taken(&terms, "t1"));
        assert!(!id_taken(&terms, "t2"));
    }

    /// Cria uma pasta temporária única para cada teste (sem dependências extras).
    fn temp_tree(name: &str) -> PathBuf {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let base = std::env::temp_dir().join(format!("ignis-test-{name}-{}-{nanos}", std::process::id()));
        fs::create_dir_all(base.join("workspace/src")).unwrap();
        fs::write(base.join("workspace/src/main.rs"), "fn main() {}").unwrap();
        fs::write(base.join("secret.txt"), "fora").unwrap();
        platform::plain(&base.canonicalize().unwrap())
    }

    fn root_of(base: &Path) -> PathBuf {
        platform::plain(&base.join("workspace").canonicalize().unwrap())
    }

    /// Pasta de teste, a pasta aberta e o caminho de `src/main.rs` (conteúdo "fn main() {}").
    fn arquivo_aberto(name: &str) -> (PathBuf, PathBuf, String) {
        let base = temp_tree(name);
        let root = root_of(&base);
        let file = root.join("src/main.rs").to_str().unwrap().to_string();
        (base, root, file)
    }

    #[test]
    fn gravar_escreve_quando_o_disco_e_o_que_foi_lido() {
        let (_, root, file) = arquivo_aberto("gravar-ok");
        gravar(&root, &file, "novo", Some("fn main() {}")).unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "novo");
    }

    #[test]
    #[cfg(unix)]
    fn gravar_mantem_permissoes_e_nao_deixa_sobra() {
        use std::os::unix::fs::PermissionsExt;
        let (_, root, file) = arquivo_aberto("gravar-permissao");
        fs::set_permissions(&file, fs::Permissions::from_mode(0o755)).unwrap();
        gravar(&root, &file, "novo", Some("fn main() {}")).unwrap();
        assert_eq!(fs::metadata(&file).unwrap().permissions().mode() & 0o777, 0o755);
        assert_eq!(fs::read_dir(root.join("src")).unwrap().count(), 1);
        fs::set_permissions(&file, fs::Permissions::from_mode(0o444)).unwrap();
        assert!(gravar(&root, &file, "x", Some("novo")).is_err());
        assert_eq!(fs::read_to_string(&file).unwrap(), "novo");
        fs::set_permissions(&file, fs::Permissions::from_mode(0o644)).unwrap();
        // Dois nomes para o mesmo arquivo continuam sendo o mesmo.
        fs::hard_link(&file, root.join("src/outro.rs")).unwrap();
        gravar(&root, &file, "mais novo", Some("novo")).unwrap();
        assert_eq!(fs::read_to_string(root.join("src/outro.rs")).unwrap(), "mais novo");
        assert_eq!(fs::read_dir(root.join("src")).unwrap().count(), 2);
    }

    #[test]
    fn gravar_mantem_a_codificacao_do_arquivo() {
        use crate::texto::{decode, encode, Encoding};
        let (_, root, file) = arquivo_aberto("gravar-codificacao");
        for e in [Encoding::Utf8Bom, Encoding::Ansi, Encoding::Utf16Le] {
            fs::write(&file, encode("situação", e).unwrap()).unwrap();
            gravar(&root, &file, "situação nova", Some("situação")).unwrap();
            assert_eq!(decode(&fs::read(&file).unwrap()), Some(("situação nova".to_string(), e)));
        }
    }

    #[test]
    fn bin_e_obj_so_somem_ao_lado_de_um_projeto_dotnet() {
        let base = temp_tree("dotnet");
        let root = root_of(&base);
        for p in ["api/bin", "api/obj", "scripts/bin"] {
            fs::create_dir_all(root.join(p)).unwrap();
        }
        fs::write(root.join("api/Api.csproj"), "").unwrap();
        assert!(super::is_ignored(&root, &root.join("api/obj/Debug/x.cs")));
        assert!(super::is_ignored(&root, &root.join("api/bin")));
        assert!(!super::is_ignored(&root, &root.join("scripts/bin/deploy.sh")));
        assert!(!super::is_ignored(&root, &root.join("api/Conta.cs")));
        assert!(super::is_ignored(&root, &root.join("web/node_modules/x")));
    }

    #[test]
    fn gravar_nao_passa_por_cima_de_mudanca_de_fora() {
        let (_, root, file) = arquivo_aberto("gravar-alterado");
        fs::write(&file, "do agente").unwrap();
        let erro = gravar(&root, &file, "meu", Some("fn main() {}")).unwrap_err();
        assert_eq!(erro, CONFLITO_ALTERADO);
        assert_eq!(fs::read_to_string(&file).unwrap(), "do agente");
    }

    #[test]
    fn gravar_nao_recria_arquivo_apagado() {
        let (_, root, file) = arquivo_aberto("gravar-apagado");
        fs::remove_file(&file).unwrap();
        let erro = gravar(&root, &file, "meu", Some("fn main() {}")).unwrap_err();
        assert_eq!(erro, CONFLITO_APAGADO);
        assert!(!Path::new(&file).exists());
    }

    #[test]
    fn gravar_trata_pasta_apagada_como_arquivo_apagado() {
        let (_, root, file) = arquivo_aberto("gravar-sem-pasta");
        fs::remove_dir_all(root.join("src")).unwrap();
        let erro = gravar(&root, &file, "meu", Some("fn main() {}")).unwrap_err();
        assert_eq!(erro, CONFLITO_APAGADO);
        assert!(!root.join("src").exists());
        // "Manter a minha versão" recria a pasta e o arquivo.
        gravar(&root, &file, "meu", None).unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "meu");
    }

    #[test]
    fn gravar_manter_a_minha_confere_o_disco_de_novo() {
        let (_, root, file) = arquivo_aberto("gravar-duas-vezes");
        // A pergunta foi feita vendo "do agente"; enquanto ela estava na tela, o disco mudou de novo.
        fs::write(&file, "do agente, de novo").unwrap();
        let erro = gravar(&root, &file, "meu", Some("do agente")).unwrap_err();
        assert_eq!(erro, CONFLITO_ALTERADO);
        assert_eq!(fs::read_to_string(&file).unwrap(), "do agente, de novo");
        // Respondida a segunda pergunta, com a versão nova vista, grava.
        gravar(&root, &file, "meu", Some("do agente, de novo")).unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "meu");
    }

    #[test]
    fn gravar_sem_versao_esperada_nao_substitui_arquivo_que_voltou() {
        let (_, root, file) = arquivo_aberto("gravar-voltou");
        fs::write(&file, "voltou").unwrap();
        let erro = gravar(&root, &file, "meu", None).unwrap_err();
        assert_eq!(erro, CONFLITO_ALTERADO);
        assert_eq!(fs::read_to_string(&file).unwrap(), "voltou");
    }

    #[test]
    fn gravar_aceita_quando_o_disco_ja_tem_o_mesmo_conteudo() {
        let (_, root, file) = arquivo_aberto("gravar-repetido");
        fs::write(&file, "meu").unwrap();
        gravar(&root, &file, "meu", Some("fn main() {}")).unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "meu");
    }

    #[test]
    fn gravar_recusa_fora_da_pasta_e_atalho_quebrado() {
        let (base, root, _) = arquivo_aberto("gravar-fora");
        let fora = root.join("src/../../secret.txt");
        assert!(gravar(&root, fora.to_str().unwrap(), "x", None).is_err());
        assert_eq!(fs::read_to_string(base.join("secret.txt")).unwrap(), "fora");

        #[cfg(unix)]
        {
            let atalho = root.join("atalho");
            std::os::unix::fs::symlink(base.join("ainda-nao-existe"), &atalho).unwrap();
            assert!(gravar(&root, atalho.to_str().unwrap(), "x", None).is_err());
            assert!(!base.join("ainda-nao-existe").exists());
        }
    }

    #[test]
    fn inside_root_aceita_arquivo_existente_dentro_da_pasta() {
        let base = temp_tree("in-ok");
        let root = root_of(&base);
        let file = root.join("src/main.rs");
        assert_eq!(inside_root(&root, file.to_str().unwrap()).unwrap(), file);
    }

    #[test]
    fn inside_root_aceita_arquivo_novo_dentro_da_pasta() {
        let base = temp_tree("in-new");
        let root = root_of(&base);
        let novo = root.join("src/novo.rs");
        assert_eq!(inside_root(&root, novo.to_str().unwrap()).unwrap(), novo);
    }

    #[test]
    fn inside_root_recusa_caminho_absoluto_fora_da_pasta() {
        let base = temp_tree("abs");
        let root = root_of(&base);
        let fora = base.join("secret.txt");
        assert!(inside_root(&root, fora.to_str().unwrap()).is_err());
    }

    #[test]
    fn inside_root_recusa_subida_com_dois_pontos() {
        let base = temp_tree("dotdot");
        let root = root_of(&base);
        let escape = root.join("src/../../secret.txt");
        assert!(inside_root(&root, escape.to_str().unwrap()).is_err());
    }

    #[test]
    fn inside_root_recusa_novo_arquivo_com_pasta_pai_fora() {
        let base = temp_tree("dotdot-novo");
        let root = root_of(&base);
        let escape = root.join("../novo-fora.txt");
        assert!(inside_root(&root, escape.to_str().unwrap()).is_err());
    }

    #[test]
    fn inside_root_nao_confunde_pasta_com_mesmo_prefixo() {
        // "workspace-extra" começa com o texto de "workspace", mas não está dentro dela.
        let base = temp_tree("prefixo");
        let root = root_of(&base);
        let irma = base.join("workspace-extra");
        fs::create_dir_all(&irma).unwrap();
        fs::write(irma.join("a.txt"), "x").unwrap();
        assert!(inside_root(&root, irma.join("a.txt").to_str().unwrap()).is_err());
    }

    #[cfg(unix)]
    #[test]
    fn inside_root_recusa_link_simbolico_para_fora() {
        let base = temp_tree("symlink");
        let root = root_of(&base);
        let link = root.join("atalho");
        std::os::unix::fs::symlink(base.join("secret.txt"), &link).unwrap();
        assert!(inside_root(&root, link.to_str().unwrap()).is_err());
    }

    #[test]
    fn inside_root_recusa_caminho_vazio() {
        let base = temp_tree("vazio");
        let root = root_of(&base);
        assert!(inside_root(&root, "").is_err());
    }

    #[test]
    fn safe_token_aceita_ids_e_modelos_validos() {
        assert!(safe_token("claude-sonnet-5-6", 64));
        assert!(safe_token("t1a2b3c4", 64));
        assert!(safe_token("a.b_c-1", 64));
    }

    #[test]
    fn terminal_comum_usa_modelo_reservado_sem_esforco() {
        assert!(safe_token(SHELL_MODEL, 64));
        assert!(!valid_effort(SHELL_MODEL));
        assert!(!shell_bin().as_os_str().is_empty());
    }

    #[test]
    fn safe_token_recusa_vazio_e_longo_demais() {
        assert!(!safe_token("", 64));
        assert!(safe_token(&"a".repeat(64), 64));
        assert!(!safe_token(&"a".repeat(65), 64));
    }

    #[test]
    fn safe_token_recusa_separadores_espacos_e_comandos() {
        for ruim in ["../x", "a/b", "a\\b", "a b", "a;rm -rf", "$(id)", "a|b", "a\nb", "é", "a\0b"] {
            assert!(!safe_token(ruim, 64), "deveria recusar {ruim:?}");
        }
    }

    /// O valor vai para a linha de comando do Claude Code (a conversa entra em `--resume <valor>`): começando
    /// com hífen, ele seria lido como outra opção, e não como o valor que devia ser.
    #[test]
    fn safe_token_recusa_valor_que_parece_opcao() {
        for ruim in ["-", "--", "-p", "--resume", "--dangerously-skip-permissions", "-dir"] {
            assert!(!safe_token(ruim, 64), "deveria recusar {ruim:?}");
        }
        assert!(safe_token("a-b", 64), "hífen no meio continua valendo");
    }

    #[test]
    fn valid_effort_aceita_os_niveis_do_cli_e_recusa_o_resto() {
        for ok in ["low", "medium", "high", "xhigh", "max"] {
            assert!(valid_effort(ok), "deveria aceitar {ok:?}");
        }
        for ruim in ["", "HIGH", "ultra", "high --x", "maxx"] {
            assert!(!valid_effort(ruim), "deveria recusar {ruim:?}");
        }
    }

    #[test]
    fn parse_worktree_porcelain_le_blocos_com_branch_detached_locked_e_prunable() {
        let texto = "worktree /repo\nHEAD 1111111aaaa\nbranch refs/heads/sprint-4\n\n\
worktree /repo-dev2\nHEAD 2222222bbbb\nbranch refs/heads/sprint-4-dev2\nlocked motivo\n\n\
worktree /repo-solta\nHEAD 3333333cccc\ndetached\nprunable gitdir file points to non-existent location\n\n\
worktree /repo.git\nbare\n";
        let w = super::parse_worktree_porcelain(texto);
        assert_eq!(w.len(), 4);
        assert_eq!(w[0].path, "/repo");
        assert_eq!(w[0].branch.as_deref(), Some("sprint-4"));
        assert!(!w[0].locked && !w[0].prunable && !w[0].bare);
        assert!(w[1].locked);
        assert_eq!(w[1].branch.as_deref(), Some("sprint-4-dev2"));
        assert_eq!(w[2].branch, None);
        assert!(w[2].prunable);
        assert!(w[3].bare);
    }

    #[test]
    fn parse_worktree_porcelain_aceita_texto_vazio_e_sem_quebra_final() {
        assert!(super::parse_worktree_porcelain("").is_empty());
        let w = super::parse_worktree_porcelain("worktree /a\nHEAD abc\nbranch refs/heads/main");
        assert_eq!(w.len(), 1);
        assert_eq!(w[0].branch.as_deref(), Some("main"));
    }

    #[test]
    fn count_changes_conta_linhas_nao_vazias_do_status() {
        assert_eq!(super::count_changes(""), 0);
        assert_eq!(super::count_changes(" M src/a.ts\n?? novo.txt\n"), 2);
    }

    #[test]
    fn rajada_de_mudancas_vira_um_aviso() {
        let (tx, rx) = std::sync::mpsc::channel();
        for _ in 0..50 {
            tx.send(PathBuf::from("a.txt")).unwrap();
        }
        tx.send(PathBuf::from("b.txt")).unwrap();
        assert_eq!(super::next_batch(&rx).unwrap().len(), 2);
        drop(tx);
        assert!(super::next_batch(&rx).is_none());
    }

    #[test]
    fn historico_do_terminal_guarda_o_fim_e_as_posicoes() {
        let mut h = super::TermHistory::default();
        assert_eq!((h.push(b"ola "), h.push(b"mundo")), (0, 4));
        assert_eq!((h.data.as_slice(), h.end), (b"ola mundo".as_slice(), 9));
        for _ in 0..40 {
            h.push(&vec![b'x'; 65536]);
        }
        assert!(h.data.len() <= super::MAX_HISTORY * 2 && h.data.len() >= super::MAX_HISTORY);
        assert_eq!(h.end, 9 + 40 * 65536);
    }

    #[test]
    fn par_map_mantem_a_ordem() {
        let itens: Vec<u32> = (0..100).collect();
        assert_eq!(super::par_map(&itens, |n| n * 2), itens.iter().map(|n| n * 2).collect::<Vec<_>>());
        assert!(super::par_map(&[] as &[u32], |n| *n).is_empty());
    }

    #[test]
    fn parse_count_aceita_numero_e_recusa_lixo() {
        assert_eq!(super::parse_count("3\n"), Some(3));
        assert_eq!(super::parse_count("0"), Some(0));
        assert_eq!(super::parse_count("fatal: bad revision"), None);
        assert_eq!(super::parse_count(""), None);
    }

    #[test]
    fn valid_branch_aceita_nomes_comuns_e_recusa_opcoes_e_caminhos_ruins() {
        for ok in ["feat/login", "fix-porta_1.2", "main"] {
            assert!(valid_branch(ok), "deveria aceitar {ok:?}");
        }
        for ruim in ["", "-x", "--force", "a..b", "a//b", "/a", "a/", "a.", "a b", "a;rm", "$(id)", "a.lock", "é"] {
            assert!(!valid_branch(ruim), "deveria recusar {ruim:?}");
        }
    }
}

#[cfg(test)]
mod git_painel_tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    #[test]
    fn parse_refs_separa_local_remota_e_ignora_origin_head() {
        let text = "refs/heads/main a1b2c3d *\n\
                    refs/heads/feat/x d4e5f6a\n\
                    refs/remotes/origin/feat/x d4e5f6a\n\
                    refs/remotes/origin/HEAD a1b2c3d\n";
        let refs = parse_refs(text);
        assert_eq!(refs.len(), 3);
        assert_eq!(refs[0], RawRef { name: "main".into(), tip: "a1b2c3d".into(), current: true, remote: false });
        assert_eq!(refs[1].name, "feat/x");
        assert!(!refs[1].current && !refs[1].remote);
        assert_eq!(refs[2].name, "origin/feat/x");
        assert!(refs[2].remote);
    }

    #[test]
    fn parse_numstat_conta_linhas_e_pula_binario() {
        let text = "10\t0\tdocs/README.md\n8\t1\tserver.js\n-\t-\timagem.png\n";
        assert_eq!(
            parse_numstat(text),
            vec![
                ("docs/README.md".to_string(), 10, 0),
                ("server.js".to_string(), 8, 1),
            ]
        );
    }

    /// Abre um terminal de verdade e confere a saída e o fim do processo, como o app faz.
    #[test]
    fn terminal_mostra_a_saida_e_percebe_o_fim() {
        let pair = native_pty_system().openpty(PtySize::default()).unwrap();
        let argv: &[&str] = if cfg!(windows) { &["cmd.exe", "/c", "echo ola"] } else { &["sh", "-c", "echo ola"] };
        let cmd = CommandBuilder::from_argv(argv.iter().map(Into::into).collect());
        let mut child = pair.slave.spawn_command(cmd).unwrap();
        drop(pair.slave);
        let mut reader = pair.master.try_clone_reader().unwrap();
        let mut writer = pair.master.take_writer().unwrap();
        // O Windows pergunta a posição do cursor ao abrir; no app quem responde é o xterm.
        if cfg!(windows) {
            writer.write_all(b"\x1b[1;1R").unwrap();
        }
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let mut buf = [0u8; 1024];
            while let Ok(n @ 1..) = reader.read(&mut buf) {
                let _ = tx.send(buf[..n].to_vec());
            }
        });
        let fim = (0..80).find_map(|_| {
            std::thread::sleep(std::time::Duration::from_millis(250));
            child.try_wait().unwrap()
        });
        assert!(fim.expect("o processo deveria ter terminado").success());
        // A mesma espera do app: a última saída pode chegar logo depois do fim.
        std::thread::sleep(std::time::Duration::from_millis(250));
        let saida: Vec<u8> = rx.try_iter().flatten().collect();
        let texto = String::from_utf8_lossy(&saida);
        assert!(texto.contains("ola"), "saída: {texto:?}");
    }

    fn git_ok(dir: &Path, args: &[&str]) {
        let out = Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(["-c", "user.name=teste", "-c", "user.email=teste@exemplo.invalid"])
            .args(["-c", "commit.gpgsign=false", "-c", "init.defaultBranch=main"])
            .args(args)
            .output()
            .expect("git disponível no teste");
        assert!(
            out.status.success(),
            "git {:?} falhou: {}",
            args,
            String::from_utf8_lossy(&out.stderr)
        );
    }

    fn temp_repo(name: &str) -> PathBuf {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("ignis-git-{name}-{}-{nanos}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let dir = platform::plain(&dir.canonicalize().unwrap());
        git_ok(&dir, &["init", "-q", "-b", "main"]);
        dir
    }

    #[test]
    fn painel_git_le_as_diferencas_de_cada_branch() {
        let repo = temp_repo("painel");
        fs::write(repo.join("a.txt"), "1\n2\n3\n").unwrap();
        git_ok(&repo, &["add", "."]);
        git_ok(&repo, &["commit", "-q", "-m", "inicial"]);

        // feat/x: dois commits de diferença: a.txt ganha 2 linhas e b.txt é novo (1 linha).
        git_ok(&repo, &["checkout", "-q", "-b", "feat/x"]);
        fs::write(repo.join("a.txt"), "1\n2\n3\n4\n5\n").unwrap();
        fs::write(repo.join("b.txt"), "novo\n").unwrap();
        git_ok(&repo, &["add", "."]);
        git_ok(&repo, &["commit", "-q", "-m", "feat"]);

        // main segue em frente: feat/x fica 1 commit à frente e 1 atrás.
        git_ok(&repo, &["checkout", "-q", "main"]);
        fs::write(repo.join("c.txt"), "main\n").unwrap();
        git_ok(&repo, &["add", "."]);
        git_ok(&repo, &["commit", "-q", "-m", "main"]);

        let diffs = branch_diffs_at(&repo).unwrap();
        assert!(diffs.iter().all(|d| d.branch == "feat/x"), "a main não aparece");
        let a = diffs.iter().find(|d| d.path == "a.txt").unwrap();
        assert_eq!((a.added, a.removed), (2, 0));
        let b = diffs.iter().find(|d| d.path == "b.txt").unwrap();
        assert_eq!((b.added, b.removed), (1, 0));
        assert_eq!(diffs.len(), 2);

        let _ = fs::remove_dir_all(&repo);
    }

    #[test]
    fn branch_trocada_com_a_confirmacao_aberta_e_recusada() {
        let repo = temp_repo("branch-trocada");
        assert!(branch_confirmada(&repo, Some("main")).is_ok(), "antes do primeiro commit");
        fs::write(repo.join("a.txt"), "1").unwrap();
        git_ok(&repo, &["add", "."]);
        git_ok(&repo, &["commit", "-q", "-m", "inicial"]);
        git_ok(&repo, &["checkout", "-q", "-b", "feat/x"]);
        assert!(branch_confirmada(&repo, Some("feat/x")).is_ok());
        git_ok(&repo, &["tag", "feat/x"]);
        assert!(branch_confirmada(&repo, Some("feat/x")).is_ok(), "tag com o nome da branch");
        let e = branch_confirmada(&repo, Some("main")).unwrap_err();
        assert!(e.contains("era main e agora é feat/x"), "{e}");
        git_ok(&repo, &["checkout", "-q", "--detach"]);
        assert!(branch_confirmada(&repo, None).is_ok());
        assert!(branch_confirmada(&repo, Some("feat/x")).unwrap_err().contains("nenhuma"));
        let _ = fs::remove_dir_all(&repo);
    }

    /// Projeto com filtro próprio do Git (git-crypt, nbstripout): as leituras do IGNIS não rodam
    /// esse filtro, então um arquivo que ele deixaria igual ao guardado aparece como mudado. Quem
    /// clica em commitar só esse arquivo precisa entender o que houve, e não "O comando falhou".
    #[cfg(unix)]
    #[test]
    fn commitar_arquivo_que_so_o_filtro_do_projeto_muda_explica_o_que_houve() {
        let repo = temp_repo("commit-filtro");
        git_ok(&repo, &["config", "user.name", "teste"]);
        git_ok(&repo, &["config", "user.email", "teste@exemplo.invalid"]);
        git_ok(&repo, &["config", "commit.gpgsign", "false"]);
        // O filtro do projeto guarda o arquivo de outro jeito, como o git-crypt faz.
        git_ok(&repo, &["config", "filter.segredo.clean", "sed s/a/b/"]);
        git_ok(&repo, &["config", "filter.segredo.smudge", "cat"]);
        git_ok(&repo, &["config", "filter.segredo.required", "true"]);
        fs::write(repo.join(".gitattributes"), "* filter=segredo\n").unwrap();
        fs::write(repo.join("f.txt"), "aaa\n").unwrap();
        git_ok(&repo, &["add", "."]);
        git_ok(&repo, &["commit", "-q", "-m", "inicial"]);

        // Um toque no arquivo: para o IGNIS ele aparece como mudado, porque a leitura não roda o
        // filtro. Nada mudou de verdade, e o commit não tem o que levar.
        fs::write(repo.join("f.txt"), "aaa\n").unwrap();
        let erro = commit_at(&repo, "um toque", &["f.txt".into()], false).unwrap_err();
        assert!(erro.contains("f.txt") && erro.contains("filtro"), "o erro não explica o que houve: {erro}");
        assert!(!erro.contains("O comando falhou"), "{erro}");
        let _ = fs::remove_dir_all(&repo);
    }

    #[test]
    fn commit_leva_so_os_escolhidos_e_push_cria_a_branch_remota() {
        let repo = temp_repo("commit");
        git_ok(&repo, &["config", "user.name", "teste"]);
        git_ok(&repo, &["config", "user.email", "teste@exemplo.invalid"]);
        git_ok(&repo, &["config", "commit.gpgsign", "false"]);
        fs::write(repo.join("a.txt"), "1").unwrap();
        git_ok(&repo, &["add", "."]);
        git_ok(&repo, &["commit", "-q", "-m", "inicial"]);

        fs::write(repo.join("com espaço.txt"), "novo").unwrap();
        fs::write(repo.join("segredo.env"), "x").unwrap();
        fs::write(repo.join("a.txt"), "2").unwrap();
        git_ok(&repo, &["add", "a.txt"]);
        assert!(commit_at(&repo, " ", &["a.txt".into()], false).is_err());
        assert!(commit_at(&repo, "ação", &["com espaço.txt".into()], false).unwrap().ends_with("ação"));
        let git = |args: &[&str]| run_cmd(platform::background("git").arg("-C").arg(&repo).args(args)).unwrap();
        let resto = git(&["status", "--short"]);
        assert!(resto.contains("a.txt") && resto.contains("segredo.env") && !resto.contains("espa"));

        // Apagar também é uma mudança que se pode escolher.
        fs::remove_file(repo.join("a.txt")).unwrap();
        commit_at(&repo, "tudo", &["a.txt".into(), "segredo.env".into()], true).unwrap();
        assert!(git(&["status", "--short"]).is_empty());

        let remoto = repo.with_extension("remoto");
        assert!(push_at(&repo).is_err());
        git_ok(&repo, &["init", "-q", "--bare", remoto.to_str().unwrap()]);
        git_ok(&repo, &["remote", "add", "origin", remoto.to_str().unwrap()]);
        push_at(&repo).unwrap();
        push_at(&repo).unwrap();
        assert_eq!(git(&["rev-parse", "HEAD"]), git(&["rev-parse", "origin/main"]));
        let _ = fs::remove_dir_all(&repo);
        let _ = fs::remove_dir_all(&remoto);
    }

    fn repo_com_commit(nome: &str, arquivos: &[(&str, &str)]) -> PathBuf {
        let repo = temp_repo(nome);
        for (k, v) in [("user.name", "teste"), ("user.email", "teste@exemplo.invalid"), ("commit.gpgsign", "false")] {
            git_ok(&repo, &["config", k, v]);
        }
        for (f, t) in arquivos {
            fs::write(repo.join(f), t).unwrap();
        }
        git_ok(&repo, &["add", "."]);
        git_ok(&repo, &["commit", "-q", "-m", "inicial"]);
        repo
    }

    #[test]
    fn commit_recusa_conflito_aberto_e_aceita_resolvido() {
        let repo = repo_com_commit("conflito", &[("a.txt", "base\n"), ("b.txt", "b\n")]);
        git_ok(&repo, &["switch", "-q", "-c", "outra"]);
        fs::write(repo.join("a.txt"), "da outra\n").unwrap();
        git_ok(&repo, &["commit", "-qam", "outra"]);
        git_ok(&repo, &["switch", "-q", "-"]);
        fs::write(repo.join("a.txt"), "daqui\n").unwrap();
        git_ok(&repo, &["commit", "-qam", "daqui"]);
        assert!(run_cmd(platform::background("git").arg("-C").arg(&repo).args(["merge", "outra"])).is_err());

        let e = commit_at(&repo, "junta", &["a.txt".into()], true).unwrap_err();
        assert!(e.contains("a.txt") && e.contains("conflito"), "{e}");
        fs::write(repo.join("a.txt"), "os dois\n").unwrap();
        fs::write(repo.join("b.txt"), "mudou\n").unwrap();
        assert!(commit_at(&repo, "junta", &["a.txt".into()], false).unwrap_err().contains("todos"));
        commit_at(&repo, "junta", &["a.txt".into(), "b.txt".into()], true).unwrap();
        assert_eq!(status_at(&repo).unwrap().lines().count(), 1);
        let _ = fs::remove_dir_all(&repo);
    }

    #[test]
    fn commit_leva_um_renomeio_ja_preparado() {
        for all in [true, false] {
            let repo = repo_com_commit(&format!("renomeio-{all}"), &[("velho.txt", "um texto\n"), ("b.txt", "b\n")]);
            git_ok(&repo, &["mv", "velho.txt", "novo nome.txt"]);
            if !all {
                fs::write(repo.join("b.txt"), "fica fora\n").unwrap();
            }
            commit_at(&repo, "renomeia", &["velho.txt".into(), "novo nome.txt".into()], all).unwrap();
            let nomes = run_cmd(platform::background("git").arg("-C").arg(&repo).args(["ls-tree", "--name-only", "HEAD"])).unwrap();
            assert_eq!(nomes.lines().collect::<Vec<_>>(), ["b.txt", "novo nome.txt"]);
            assert_eq!(status_at(&repo).unwrap().contains("b.txt"), !all);
            let _ = fs::remove_dir_all(&repo);
        }
    }

    #[test]
    fn status_mostra_o_que_ha_dentro_de_uma_pasta_nova() {
        let repo = repo_com_commit("pasta-nova", &[("a.txt", "a")]);
        fs::create_dir_all(repo.join("pasta nova")).unwrap();
        fs::write(repo.join("pasta nova/.env"), "x").unwrap();
        assert!(status_at(&repo).unwrap().contains("pasta nova/.env"));
        let _ = fs::remove_dir_all(&repo);
    }

    #[test]
    fn acha_repositorios_dentro_de_uma_pasta_que_nao_e_repositorio() {
        let back = temp_repo("agrupador");
        let base = back.with_extension("pasta");
        fs::create_dir_all(base.join("worktrees")).unwrap();
        fs::create_dir_all(base.join("node_modules/pacote/.git")).unwrap();
        fs::write(back.join("a.txt"), "1").unwrap();
        git_ok(&back, &["add", "."]);
        git_ok(&back, &["commit", "-q", "-m", "inicial"]);
        git_ok(&back, &["branch", "-m", "main", "master"]);
        fs::rename(&back, base.join("back")).unwrap();
        let back = base.join("back");
        git_ok(&back, &["worktree", "add", "-q", "-b", "feat/y", base.join("worktrees/y").to_str().unwrap()]);

        let repos = repos_in(&base);
        let nomes: Vec<_> = repos.iter().map(|r| (r.name.as_str(), r.worktree)).collect();
        assert_eq!(nomes, [("back", false), ("worktrees/y", true)]);
        // Aberta direto, a pasta é o próprio repositório; e master serve de base.
        assert_eq!(repos_in(&back).len(), 1);
        assert_eq!(main_branch(&back).as_deref(), Some("master"));
        assert!(branch_diffs_at(&back).unwrap().is_empty());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn diffs_recusa_repositorio_sem_main() {
        let repo = temp_repo("sem-main");
        git_ok(&repo, &["checkout", "-q", "--orphan", "outra"]);
        let err = branch_diffs_at(&repo).unwrap_err();
        assert!(err.contains("principal"));
        let _ = fs::remove_dir_all(&repo);
    }
}
