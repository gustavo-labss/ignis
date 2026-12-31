//! Bots: cada um é uma pasta em `~/.config/ignis/bots/<id>` com a função (bot.md), a memória e o histórico.
//! Uma execução usa o Claude Code em modo não interativo (`claude -p`), com o login e o plano do usuário.
//! O que é um bot e quando ele roda fica em src/robos.ts; aqui é o disco e o processo.

use crate::avanco::{Avanco, Sinal};
use crate::{anexos, guarda, inside_root, navegador, platform, root_of, safe_token, status_dir, texto, valid_effort, AppState};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader, ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::State;

/// Arquivos que a interface lê e grava na pasta do bot.
const FILES: &[&str] = &["bot.md", "memoria.md", "historico.json", "estado.json", "sistema.md"];
const TIMEOUT: Duration = Duration::from_secs(2 * 60 * 60);

pub(crate) fn bots_dir() -> Result<PathBuf, String> {
    Ok(status_dir()?.join("bots"))
}

fn trash_dir() -> Result<PathBuf, String> {
    Ok(status_dir()?.join("bots-excluidos"))
}

pub(crate) fn bot_dir(base: &Path, id: &str) -> Result<PathBuf, String> {
    // Sem ponto: "." e ".." também passariam por safe_token.
    if !safe_token(id, 40) || id.contains('.') {
        return Err("Bot inválido".into());
    }
    Ok(base.join(id))
}

#[derive(Serialize)]
pub struct BotFiles {
    id: String,
    bot: String,
    memoria: String,
    historico: String,
    estado: String,
}

/// O texto de um arquivo de bot, em qualquer codificação. None se ele não existe.
/// Falha de leitura é erro, nunca texto vazio: vazio seria gravado por cima do que está no disco.
fn ler(path: &Path) -> Result<Option<String>, String> {
    match fs::read(path) {
        // O que não é texto aparece vazio, e `write` guarda o original antes de trocar.
        Ok(bytes) => Ok(Some(texto::decode(&bytes).map(|(t, _)| t).unwrap_or_default())),
        Err(e) if matches!(e.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory) => Ok(None),
        Err(e) => Err(format!("Não consegui ler {}: {e}. Feche o programa que está usando esse arquivo e tente de novo.", platform::shown(path))),
    }
}

fn list(base: &Path) -> Result<Vec<BotFiles>, String> {
    let mut bots = Vec::new();
    for e in fs::read_dir(base).into_iter().flatten().flatten() {
        let Some(id) = e.file_name().to_str().map(String::from) else { continue };
        let Ok(dir) = bot_dir(base, &id) else { continue };
        let Some(bot) = ler(&dir.join("bot.md"))? else { continue };
        let read = |name: &str| ler(&dir.join(name)).map(Option::unwrap_or_default);
        bots.push(BotFiles { bot, memoria: read("memoria.md")?, historico: read("historico.json")?, estado: read("estado.json")?, id });
    }
    Ok(bots)
}

/// O arquivo atual não dá para entender (não é texto, ou é um JSON quebrado): guarda uma cópia ao lado antes da troca.
fn guardar_ilegivel(path: &Path) -> Result<(), String> {
    let Ok(bytes) = fs::read(path) else { return Ok(()) };
    let json = path.extension().is_some_and(|e| e == "json");
    let legivel = texto::decode(&bytes).is_some_and(|(t, _)| !json || t.trim().is_empty() || serde_json::from_str::<serde_json::Value>(&t).is_ok());
    if legivel {
        return Ok(());
    }
    let agora = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis());
    let nome = path.file_name().unwrap_or_default().to_string_lossy();
    fs::copy(path, path.with_file_name(format!("{nome}.ilegivel-{agora}"))).map(|_| ()).map_err(|e| e.to_string())
}

fn write(base: &Path, id: &str, file: &str, text: &str) -> Result<PathBuf, String> {
    if !FILES.contains(&file) {
        return Err("Arquivo de bot inválido".into());
    }
    let dir = bot_dir(base, id)?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(file);
    guardar_ilegivel(&path)?;
    let tmp = dir.join(format!("{file}.tmp"));
    fs::write(&tmp, text).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(path)
}

/// Os bots e a pasta em que ficam.
#[tauri::command]
pub fn bots_list() -> Result<(String, Vec<BotFiles>), String> {
    let base = bots_dir()?;
    Ok((platform::shown(&base), list(&base)?))
}

#[tauri::command]
pub fn bot_write(id: String, file: String, text: String) -> Result<(), String> {
    write(&bots_dir()?, &id, &file, &text).map(|_| ())
}

#[tauri::command]
pub fn bot_delete(id: String) -> Result<(), String> {
    fs::remove_dir_all(bot_dir(&bots_dir()?, &id)?).map_err(|e| e.to_string())
}

fn move_bot(from: &Path, to: &Path, id: &str) -> Result<(), String> {
    let (source, target) = (bot_dir(from, id)?, bot_dir(to, id)?);
    fs::create_dir_all(to).map_err(|e| e.to_string())?;
    fs::rename(source, target).map_err(|e| e.to_string())
}

/// Tira um bot da lista sem apagar: é o que acontece quando outro bot o exclui, e dá para desfazer.
#[tauri::command]
pub fn bot_trash(id: String) -> Result<(), String> {
    move_bot(&bots_dir()?, &trash_dir()?, &id)
}

#[tauri::command]
pub fn bot_restore(id: String) -> Result<(), String> {
    move_bot(&trash_dir()?, &bots_dir()?, &id)
}

/// Mostra o navegador do bot: a janela em que ele está trabalhando ou, com ele parado, uma para entrar nos sites.
#[tauri::command(async)]
pub fn bot_browser(id: String) -> Result<(), String> {
    let dir = bot_dir(&bots_dir()?, &id)?;
    if !dir.join("bot.md").is_file() {
        return Err("Bot não encontrado".into());
    }
    if navegador::show(&dir) {
        return Ok(());
    }
    if RUNNING.lock().unwrap_or_else(|e| e.into_inner()).as_ref().is_some_and(|r| r.contains_key(&id)) {
        return Err("Ele está trabalhando e ainda não abriu o navegador.".into());
    }
    navegador::open(&id, &dir)
}

/// O que aparece no navegador do bot agora.
#[tauri::command(async)]
pub fn bot_screen(id: String) -> Result<Option<navegador::Tela>, String> {
    Ok(navegador::screen(&bot_dir(&bots_dir()?, &id)?))
}

/// Commit em que a pasta está, para perceber um commit novo. None fora de um repositório.
#[tauri::command(async)]
pub fn bot_head(folder: String) -> Option<String> {
    let out = platform::git(Path::new(&folder), &["rev-parse", "HEAD"]).output().ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).trim().to_string())
}

// ---------- Execução ----------

#[derive(Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Access {
    /// Modo automático do Claude Code: todas as ferramentas, e ele mesmo barra o que for perigoso.
    Tudo,
    /// Só lê arquivos e o histórico do Git.
    Leitura,
    /// Lê e altera arquivos da pasta dele.
    Editar,
    /// Também roda comandos.
    Comandos,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    id: String,
    /// Pasta em que trabalha; vazia usa a que está aberta.
    pasta: String,
    model: String,
    effort: String,
    acesso: Access,
    /// Com o navegador dele. Só no automático.
    navegador: bool,
    /// Função, memória, skills e regras, já montadas.
    sistema: String,
    pedido: String,
    /// Conversa a retomar.
    sessao: Option<String>,
    /// Id (UUID) da conversa que começa agora, gerado pela tela: assim ela sabe qual é antes
    /// de terminar e pode retomar uma execução parada no meio. Só vale sem `sessao`.
    sessao_nova: Option<String>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Reply {
    texto: String,
    sessao: Option<String>,
    /// O que ele tentou fazer e a permissão não deixou.
    negados: Vec<String>,
    /// Quanto esta execução custou, em dólar, como o Claude Code informou. `None`: ele não disse.
    custo: Option<f64>,
}

struct Running {
    pid: u32,
    stopped: Arc<AtomicBool>,
    avanco: Arc<Mutex<Avanco>>,
}
static RUNNING: Mutex<Option<HashMap<String, Running>>> = Mutex::new(None);

/// Ferramentas que existem para o bot. None: todas.
fn tools(access: Access) -> Option<&'static str> {
    match access {
        Access::Tudo => None,
        Access::Leitura => Some("Read,Glob,Grep,Bash"),
        Access::Editar | Access::Comandos => Some("Read,Glob,Grep,Edit,Write,Bash"),
    }
}

/// Permissões de uma execução sem ninguém olhando: o que não está liberado é negado.
/// Enviar código só é possível no automático, e ali nunca reescrevendo o que já está no servidor.
/// As regras daqui comparam só o texto; quem entende o comando é a guarda (`ignis` é o programa que ela roda).
/// O login das contas do Claude não é assunto de bot nenhum: nem a credencial da conta principal,
/// nem as pastas das outras contas, que guardam login e servidores MCP com segredo dentro.
fn longe_do_login() -> Vec<String> {
    let mut regras = vec!["Read(~/.claude/.credentials.json)".to_string(), "Read(~/.claude/.credentials.json.*)".to_string()];
    if let Ok(pastas) = crate::contas::pastas_das_contas() {
        // Só o que leva login e segredo, e não a pasta inteira: o Claude Code lê, na pasta da conta
        // em uso, as suas habilidades, a sua memória e os resultados grandes que ele mesmo guardou.
        for pasta in pastas {
            let caminho = caminho_da_regra(&platform::plain(&pasta));
            regras.extend(SO_DO_IGNIS.iter().map(|fim| format!("Read({caminho}/{fim})")));
        }
    }
    // Os arquivos de `--settings` repetem o que a pessoa usa, inclusive chave e token, e ficam
    // na pasta de dados do IGNIS. O do bot é apagado no fim; os das contas ficam.
    if let Ok(dados) = status_dir() {
        let caminho = caminho_da_regra(&platform::plain(&dados));
        regras.extend(SO_DOS_AJUSTES.iter().map(|fim| format!("Read({caminho}/{fim})")));
    }
    regras
}

/// O que, dentro da pasta de dados do IGNIS, leva o que a pessoa usa para se identificar.
const SO_DOS_AJUSTES: [&str; 2] = ["bots/*/permissoes.json*", "claude-settings-*.json"];

/// O que, dentro das pastas das contas, leva login, segredo ou a lista das contas.
const SO_DO_IGNIS: [&str; 5] =
    ["contas.*", "**/.credentials.json*", "**/.claude.json*", "**/backups/**", "**/*.de-antes"];

/// O caminho como as regras de permissão o escrevem: barras para a frente e, no Windows,
/// `C:\Users\alice` virando `/c/Users/alice` — a regra então começa com `//c/`.
fn caminho_da_regra(pasta: &Path) -> String {
    let texto = pasta.display().to_string().replace('\\', "/");
    let unix = match texto.split_once(':') {
        Some((letra, resto)) if letra.len() == 1 && letra.starts_with(|c: char| c.is_ascii_alphabetic()) => {
            format!("/{}{resto}", letra.to_ascii_lowercase())
        }
        _ => texto,
    };
    format!("//{}", unix.trim_start_matches('/'))
}

fn settings(access: Access, ignis: &Path, travas: &[(String, String)]) -> serde_json::Value {
    let negados = |outros: &[&str]| -> Vec<String> { outros.iter().map(|s| s.to_string()).chain(longe_do_login()).collect() };
    if access == Access::Tudo {
        return serde_json::json!({
            "hooks": guarda::gancho(ignis, "tudo"),
            // Um arquivo de ajustes do usuário ou do projeto pode desligar todos os ganchos, inclusive a guarda.
            // Dizendo que não aqui, no arquivo do `--settings`, que vale mais que os dois, o de fora não pega.
            "disableAllHooks": false,
            "permissions": {
                "defaultMode": "auto",
                // Olhar a página não muda nada; navegar, clicar e digitar passam pela avaliação do modo automático.
                "allow": ["mcp__navegador__browser_snapshot", "mcp__navegador__browser_take_screenshot", "mcp__navegador__browser_wait_for", "mcp__navegador__browser_mouse_move_xy", "mcp__navegador__browser_console_messages"],
                "deny": negados(&["Bash(git push --force*)", "Bash(git push -f*)", "Bash(git push * --force*)", "Bash(git push * -f*)"]),
            }
        });
    }
    // Sem comandos liberados, o Bash só serve para consultar o Git.
    let allow: &[&str] = match access {
        Access::Comandos => &["Read", "Glob", "Grep", "Bash"],
        _ => &["Read", "Glob", "Grep", "Bash(git log:*)", "Bash(git show:*)", "Bash(git diff:*)", "Bash(git status:*)", "Bash(git blame:*)"],
    };
    serde_json::json!({
        "hooks": guarda::gancho(ignis, "travado"),
        "disableAllHooks": false,
        // As mesmas travas que vão no ambiente. Aqui elas vencem o `env` que o projeto ou o usuário
        // tenham posto nos ajustes deles, que de outro jeito as apagaria.
        "env": travas.iter().map(|(k, v)| (k.clone(), serde_json::Value::from(v.clone()))).collect::<serde_json::Map<_, _>>(),
        "permissions": {
            "defaultMode": if access == Access::Leitura { "dontAsk" } else { "acceptEdits" },
            "allow": allow,
            "deny": negados(&["mcp__*", "Bash(git commit:*)", "Bash(git push:*)", "Bash(gh:*)", "Bash(az:*)", "Bash(git * --output*)", "Bash(git * --ext-diff*)"]),
        }
    })
}

/// Deixa o Claude Code ler as imagens anexadas, que ficam fora da pasta de trabalho.
/// Só a pasta dos anexos, e só quando há uma. `--add-dir` aceita várias pastas, então
/// o que vier depois dele tem de começar por `--`.
fn args_dos_anexos(bot: &Path) -> Vec<String> {
    let dir = anexos::pasta(bot);
    if !dir.is_dir() {
        return Vec::new();
    }
    vec!["--add-dir".to_string(), platform::plain(&dir).display().to_string()]
}

/// Retoma a conversa ou abre uma nova com o id que a tela escolheu.
fn args_da_conversa(job: &Job) -> Vec<&str> {
    match (&job.sessao, &job.sessao_nova) {
        (Some(sessao), _) => vec!["--resume", sessao.as_str()],
        (None, Some(nova)) => vec!["--session-id", nova.as_str()],
        (None, None) => Vec::new(),
    }
}

/// Travas do Git que recusam commit e push, mesmo que o comando escape das permissões.
fn write_locks(base: &Path) -> Result<PathBuf, String> {
    let dir = base.join("travas.git");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    for hook in ["pre-commit", "pre-push", "pre-merge-commit"] {
        let path = dir.join(hook);
        fs::write(&path, "#!/bin/sh\necho 'Bloqueado: um bot do IGNIS nao faz commit nem push sozinho.' >&2\nexit 1\n").map_err(|e| e.to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).map_err(|e| e.to_string())?;
        }
    }
    Ok(dir)
}

/// Ajustes do Git, por variável de ambiente, de quem não pode enviar código: as travas e, para quando elas
/// forem puladas (`--no-verify`), um assinador que não existe e um endereço de envio que não leva a lugar nenhum.
fn ajustes_do_git(travas: &Path) -> Vec<(String, String)> {
    let mut ajustes = vec![
        ("core.hooksPath", platform::shown(travas)),
        ("commit.gpgSign", "true".into()),
        ("gpg.format", "openpgp".into()),
        ("gpg.program", "bloqueado-pelo-ignis".into()),
    ];
    // `./` e `../`: um remoto escrito como caminho relativo (`../servidor.git`) não começa por
    // nenhum dos outros, e sem eles o envio saía por ali.
    ajustes.extend(["https://", "http://", "ssh://", "git://", "git@", "file://", "/", "./", "../"].map(|inicio| ("url.bloqueado-pelo-ignis://.pushInsteadOf", inicio.to_string())));
    // `GIT_CONFIG_PARAMETERS` vence o `GIT_CONFIG_COUNT`: vazio, não sobra nada do que veio de fora.
    let mut todos = vec![("GIT_CONFIG_PARAMETERS".to_string(), String::new()), ("GIT_CONFIG_COUNT".to_string(), ajustes.len().to_string())];
    for (i, (chave, valor)) in ajustes.into_iter().enumerate() {
        todos.push((format!("GIT_CONFIG_KEY_{i}"), chave.into()));
        todos.push((format!("GIT_CONFIG_VALUE_{i}"), valor));
    }
    todos
}

/// Tudo o que vai no ambiente de quem não pode enviar código: as travas do Git e as credenciais do
/// GitHub bloqueadas. Uma lista só, usada no processo do Claude Code e no `env` do `--settings`, para
/// que os dois não fiquem diferentes.
fn travas_do_ambiente(base: &Path) -> Result<Vec<(String, String)>, String> {
    let mut todas = vec![("GH_TOKEN".to_string(), "bloqueado".to_string()), ("GITHUB_TOKEN".to_string(), "bloqueado".to_string())];
    todas.extend(ajustes_do_git(&write_locks(base)?));
    Ok(todas)
}

fn parse_reply(stdout: &str, stderr: &str) -> Result<Reply, String> {
    let json = stdout.lines().rev().find_map(|l| serde_json::from_str::<serde_json::Value>(l.trim()).ok().filter(|j| j.is_object()));
    let Some(json) = json else {
        let detail = [stderr.trim(), stdout.trim()].into_iter().find(|s| !s.is_empty());
        return Err(detail.unwrap_or("O Claude Code não respondeu").to_string());
    };
    let texto = json["result"].as_str().unwrap_or_default().trim().to_string();
    if json["is_error"].as_bool().unwrap_or(false) || texto.is_empty() {
        return Err(if texto.is_empty() { "O Claude Code terminou sem uma resposta".into() } else { texto });
    }
    let negados = json["permission_denials"].as_array().into_iter().flatten().map(describe_denial).collect();
    let custo = json["total_cost_usd"].as_f64().filter(|c| c.is_finite() && *c >= 0.0);
    Ok(Reply { texto, sessao: json["session_id"].as_str().map(String::from), negados, custo })
}

/// "Bash: npm test", para mostrar em uma linha.
fn describe_denial(denial: &serde_json::Value) -> String {
    texto_da_acao(denial["tool_name"].as_str().unwrap_or("Ação"), &denial["tool_input"])
}

pub(crate) fn texto_da_acao(tool: &str, input: &serde_json::Value) -> String {
    let target = ["command", "file_path", "url", "pattern", "query"].iter().find_map(|k| input[k].as_str()).unwrap_or_default();
    let line: String = target.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(160).collect();
    if line.is_empty() { tool.to_string() } else { format!("{tool}: {line}") }
}

/// Apaga o arquivo ao sair da função: fim normal, erro, parada ou tempo esgotado.
struct AteOFim<'a>(&'a Path);

impl Drop for AteOFim<'_> {
    fn drop(&mut self) {
        let _ = fs::remove_file(self.0);
    }
}

const JA_RODANDO: &str = "Este bot já está rodando";

fn run(base: &Path, cwd: &Path, job: &Job) -> Result<Reply, String> {
    // Antes de gravar qualquer arquivo: o `permissoes.json` é o `--settings` de quem já está rodando.
    if RUNNING.lock().unwrap_or_else(|e| e.into_inner()).as_ref().is_some_and(|r| r.contains_key(&job.id)) {
        return Err(JA_RODANDO.into());
    }
    let system = write(base, &job.id, "sistema.md", &job.sistema)?;
    let config = bot_dir(base, &job.id)?.join("permissoes.json");
    let ignis = std::env::current_exe().map(|p| platform::plain(&p)).map_err(|e| e.to_string())?;
    let travas = if job.acesso == Access::Tudo { Vec::new() } else { travas_do_ambiente(base)? };
    // A conta do Claude deste bot: a fixada nele ou a que estiver em uso quando o trabalho começa.
    // Trocar de conta no meio não mexe em quem já está rodando.
    let conta = crate::contas::ambiente_do_bot(&job.id)?;
    let mut permissoes = settings(job.acesso, &ignis, &travas);
    // O `settings.json` da pasta aberta não pode trocar a conta nem o endereço dos pedidos.
    conta.fixar_no_settings(&mut permissoes);
    // O arquivo repete o que a pessoa usa, inclusive chave e token: só ela lê, e ele sai do disco
    // assim que o trabalho acaba, por qualquer caminho.
    platform::escrever_so_do_dono(&config, &permissoes.to_string()).map_err(|e| e.to_string())?;
    let ate_o_fim = AteOFim(&config);

    let line = platform::claude_command();
    let mut cmd = platform::background(&line[0]);
    cmd.args(&line[1..])
        // Um evento por linha, enquanto trabalha: é o sinal de avanço (avanco.rs). Com `-p`, pede `--verbose`.
        .args(["-p", "--output-format", "stream-json", "--verbose", "--model", &job.model, "--effort", &job.effort])
        .args(args_dos_anexos(&bot_dir(base, &job.id)?))
        .arg("--settings")
        .arg(&config)
        .arg("--append-system-prompt-file")
        .arg(&system);
    match tools(job.acesso) {
        Some(list) => cmd.args(["--tools", list]),
        None => cmd.args(["--permission-mode", "auto"]),
    };
    if job.navegador && job.acesso == Access::Tudo {
        if navegador::is_open(&job.id) {
            return Err("Feche a janela do navegador deste bot antes: ele usa a mesma.".into());
        }
        // Na primeira vez o Playwright é baixado, e isso passa do tempo que o Claude Code espera.
        cmd.arg("--mcp-config").arg(navegador::mcp_config(&bot_dir(base, &job.id)?, Some(cwd))?).env("MCP_TIMEOUT", "120000");
    }
    cmd.args(args_da_conversa(job));
    cmd.envs(travas.iter().map(|(nome, valor)| (nome.as_str(), valor.as_str())));
    conta.aplicar(&mut cmd);
    // O Node do projeto (.nvmrc) na frente: o Claude Code e o npx que ele abrir usam esse.
    // `cwd` vem de `folder`, já na forma simples.
    cmd.env("PATH", platform::project_path(cwd))
        .current_dir(cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let stopped = Arc::new(AtomicBool::new(false));
    let avanco = Arc::new(Mutex::new(Avanco::novo(Instant::now())));
    let mut child = {
        let mut guard = RUNNING.lock().unwrap_or_else(|e| e.into_inner());
        let running = guard.get_or_insert_with(HashMap::new);
        if running.contains_key(&job.id) {
            // Outro começou no meio deste: o arquivo agora é dele, e não é este que o apaga.
            std::mem::forget(ate_o_fim);
            return Err(JA_RODANDO.into());
        }
        let child = cmd.spawn().map_err(|e| format!("Não consegui abrir o Claude Code. Ele está instalado? ({e})"))?;
        running.insert(job.id.clone(), Running { pid: child.id(), stopped: stopped.clone(), avanco: avanco.clone() });
        child
    };
    // Até o fim da execução: é por isto que o vigia mede o que o agente abrir.
    let _medicao = platform::medir_filhos(&child);
    // O pedido vai pela entrada padrão: sem limite de tamanho e sem problema com aspas.
    if let Some(mut stdin) = child.stdin.take() {
        let text = job.pedido.clone();
        std::thread::spawn(move || {
            let _ = stdin.write_all(text.as_bytes());
        });
    }
    // Quem demora demais é encerrado por fora, enquanto a saída é lida aqui.
    let pid = child.id();
    let done = Arc::new(AtomicBool::new(false));
    let (late, ended) = (Arc::new(AtomicBool::new(false)), done.clone());
    let late_flag = late.clone();
    std::thread::spawn(move || {
        let start = Instant::now();
        while !ended.load(Ordering::Relaxed) {
            if start.elapsed() > TIMEOUT {
                late_flag.store(true, Ordering::Relaxed);
                platform::kill_tree(pid);
                return;
            }
            std::thread::sleep(Duration::from_millis(500));
        }
    });
    // Os erros são lidos à parte, para nenhum dos dois canos encher e travar o processo.
    let erros = child.stderr.take().map(|mut e| {
        std::thread::spawn(move || {
            let mut bytes = Vec::new();
            let _ = e.read_to_end(&mut bytes);
            String::from_utf8_lossy(&bytes).into_owned()
        })
    });
    let mut saida = String::new();
    if let Some(stdout) = child.stdout.take() {
        for bytes in BufReader::new(stdout).split(b'\n').map_while(Result::ok) {
            let linha = String::from_utf8_lossy(&bytes);
            if avanco.lock().unwrap_or_else(|e| e.into_inner()).linha(&linha, Instant::now()) {
                saida.push_str(&linha);
                saida.push('\n');
            }
        }
    }
    let fim = child.wait();
    let erros = erros.and_then(|t| t.join().ok()).unwrap_or_default();
    done.store(true, Ordering::Relaxed);
    if let Some(running) = RUNNING.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
        running.remove(&job.id);
    }
    if stopped.load(Ordering::Relaxed) {
        return Err("Parado por você".into());
    }
    if late.load(Ordering::Relaxed) {
        return Err("Passou de 2 horas e foi interrompido".into());
    }
    fim.map_err(|e| e.to_string())?;
    parse_reply(&saida, &erros)
}

/// Como anda cada bot que está rodando, pelo id dele.
#[tauri::command(async)]
pub fn bot_sinais() -> HashMap<String, Sinal> {
    // Medir o processador demora: fica fora da trava.
    let rodando: Vec<_> = {
        let guard = RUNNING.lock().unwrap_or_else(|e| e.into_inner());
        guard.iter().flatten().map(|(id, r)| (id.clone(), r.pid, r.avanco.clone())).collect()
    };
    rodando
        .into_iter()
        .map(|(id, pid, avanco)| {
            let medir = avanco.lock().unwrap_or_else(|e| e.into_inner()).com_comando();
            let cpu = medir.then(|| platform::cpu_dos_filhos(pid)).flatten();
            let mut a = avanco.lock().unwrap_or_else(|e| e.into_inner());
            let agora = Instant::now();
            if medir {
                a.processador(cpu, agora);
            }
            (id, a.sinal(agora))
        })
        .collect()
}

/// Pasta de trabalho: a do bot, que pode ser de outro projeto, ou a que está aberta.
fn folder(pasta: &str, state: &State<AppState>) -> Result<PathBuf, String> {
    if pasta.trim().is_empty() {
        return root_of(state).map_err(|_| "Abra uma pasta ou escolha a pasta do bot".to_string());
    }
    pasta_do_bot(pasta)
}

/// A pasta que o bot indicou, na forma simples. No Windows `canonicalize` devolve `\\?\C:\...`,
/// que o cmd.exe não aceita, e é por ele que passa o Claude Code instalado por npm.
/// A pasta aberta (`root_of`) e `inside_root` já vêm assim.
fn pasta_do_bot(pasta: &str) -> Result<PathBuf, String> {
    let path = Path::new(pasta);
    if !path.is_absolute() || !path.is_dir() {
        return Err(format!("A pasta do bot não existe: {pasta}"));
    }
    path.canonicalize().map(|p| platform::plain(&p)).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn bot_run(job: Job, state: State<'_, AppState>) -> Result<Reply, String> {
    let base = bots_dir()?;
    bot_dir(&base, &job.id)?;
    let conversa_invalida = [&job.sessao, &job.sessao_nova].into_iter().flatten().any(|s| !safe_token(s, 64));
    if !safe_token(&job.model, 64) || !valid_effort(&job.effort) || conversa_invalida {
        return Err("Configuração do bot inválida".into());
    }
    let cwd = folder(&job.pasta, &state)?;
    tauri::async_runtime::spawn_blocking(move || run(&base, &cwd, &job)).await.map_err(|e| e.to_string())?
}

/// Algum bot está rodando agora?
pub fn rodando() -> bool {
    RUNNING.lock().unwrap_or_else(|e| e.into_inner()).as_ref().is_some_and(|r| !r.is_empty())
}

/// Quais dessas pastas existem neste computador.
#[tauri::command(async)]
pub fn pastas_existem(pastas: Vec<String>) -> Vec<bool> {
    pastas.iter().map(|p| Path::new(p).is_dir()).collect()
}

#[tauri::command]
pub fn bot_stop(id: String) {
    // Marca e pega o número ainda com a trava; encerrar é demorado e fica para fora dela.
    let pid = {
        let guard = RUNNING.lock().unwrap_or_else(|e| e.into_inner());
        guard.as_ref().and_then(|r| r.get(&id)).map(|r| {
            r.stopped.store(true, Ordering::Relaxed);
            r.pid
        })
    };
    if let Some(pid) = pid {
        platform::kill_tree(pid);
    }
}

/// Encerra o que estiver rodando, quando o app fecha.
/// Todos os bots recebem o pedido juntos: dez bots não podem virar dez esperas em fila.
pub fn stop_all() {
    encerrar_rodando();
    // O arquivo de permissões sai com o fim de cada trabalho, mas quem o apaga é o fio do bot, e
    // o app não espera por ele para fechar. Como o arquivo repete chave e token da pessoa, a
    // saída passa por todos eles: o que sobrou de um trabalho que não teve tempo de limpar.
    if let Ok(base) = bots_dir() {
        limpar_permissoes(&base);
    }
}

/// Encerra os bots que estão rodando, sem tocar em arquivo nenhum.
fn encerrar_rodando() {
    let pids: Vec<u32> = {
        let guard = RUNNING.lock().unwrap_or_else(|e| e.into_inner());
        guard.as_ref().map(|r| r.values().map(|r| r.pid).collect()).unwrap_or_default()
    };
    platform::pedir_saida(&pids, false).forcar_em_ate(platform::ESPERA_PARA_SAIR);
}

/// Apaga o `permissoes.json` de cada bot. Só na saída do app: durante o trabalho o arquivo é o
/// `--settings` do Claude Code, e tirá-lo no meio tiraria as permissões dele.
fn limpar_permissoes(base: &Path) {
    let Ok(pastas) = fs::read_dir(base) else {
        return;
    };
    for pasta in pastas.flatten() {
        let _ = fs::remove_file(pasta.path().join("permissoes.json"));
    }
}

/// Põe um processo na lista dos que estão rodando, como se um bot o tivesse aberto.
#[cfg(test)]
fn marcar_rodando(id: &str, pid: u32) {
    let mut guard = RUNNING.lock().unwrap_or_else(|e| e.into_inner());
    let running = guard.get_or_insert_with(HashMap::new);
    running.insert(id.to_string(), Running { pid, stopped: Arc::new(AtomicBool::new(false)), avanco: Arc::new(Mutex::new(Avanco::novo(Instant::now()))) });
}

/// Tira da lista o que o teste pôs.
#[cfg(test)]
fn esquecer(id: &str) {
    if let Some(running) = RUNNING.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
        running.remove(id);
    }
}

/// Bot aberto num terminal: ali o Claude Code pede confirmação normalmente.
#[derive(Deserialize)]
pub struct BotTerm {
    id: String,
    sessao: Option<String>,
}

/// A conta do Claude com que o terminal deste bot abre: a fixada nele ou a que estiver em uso.
pub fn conta_do_terminal(bot: &BotTerm) -> String {
    crate::contas::do_bot(&bot.id)
}

/// Argumentos extras e pasta do terminal de um bot.
pub fn terminal(bot: &BotTerm, cwd: Option<&str>, state: &State<AppState>) -> Result<(Vec<String>, PathBuf), String> {
    let dir = bot_dir(&bots_dir()?, &bot.id)?;
    let system = dir.join("sistema.md");
    if !system.is_file() {
        return Err("Bot não encontrado".into());
    }
    let mut args = args_dos_anexos(&dir);
    args.extend(["--append-system-prompt-file".to_string(), system.display().to_string()]);
    if let Some(s) = &bot.sessao {
        if !safe_token(s, 64) {
            return Err("Conversa inválida".into());
        }
        args.extend(["--resume".to_string(), s.clone()]);
    }
    let cwd = match cwd {
        Some(c) if inside_root(&root_of(state)?, c).is_err() => folder(c, state)?,
        other => folder(other.unwrap_or(""), state)?,
    };
    Ok((args, cwd))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Sair do IGNIS tem de levar junto o Claude Code do bot, mesmo o que não atende ao pedido
    /// de sair. Sem isto ele continuaria rodando depois de o app sumir da tela.
    #[cfg(unix)]
    #[test]
    fn a_saida_encerra_o_bot_que_esta_rodando() {
        // Surdo ao pedido de sair, como um bot no meio de um comando: só o SIGKILL resolve.
        let mut claude = platform::background("/bin/sh")
            .arg("-c")
            .arg(r#"trap "" TERM; while :; do sleep 0.2; done"#)
            .spawn()
            .expect("o shell deve existir");
        let pid = claude.id();
        marcar_rodando("bot-de-teste", pid);

        // Não `stop_all`: ele também apaga os `permissoes.json` da pasta de verdade de quem roda o teste.
        encerrar_rodando();

        // Recolher o processo é o que tira o número da lista do sistema; enquanto ninguém o
        // recolhe, ele ainda apareceria de pé. Com prazo, para o teste falhar em vez de prender.
        let fim = Instant::now() + Duration::from_secs(5);
        let mut saiu = false;
        while !saiu && Instant::now() < fim {
            saiu = matches!(claude.try_wait(), Ok(Some(_)) | Err(_));
            std::thread::sleep(Duration::from_millis(20));
        }
        let vivo = !saiu || platform::vivo(pid);
        esquecer("bot-de-teste");
        if vivo {
            // Não deixar o processo do teste rodando por aí.
            platform::kill_tree(pid);
            let _ = claude.wait();
        }
        assert!(!vivo, "o bot tinha de ser encerrado na saída do IGNIS");
    }

    #[test]
    fn le_resposta_e_erros() {
        let ok = parse_reply("aviso qualquer\n{\"result\":\"oi\\n\",\"session_id\":\"abc\",\"is_error\":false}\n", "").unwrap();
        assert_eq!(ok, Reply { texto: "oi".into(), sessao: Some("abc".into()), negados: vec![], custo: None });
        let caro = parse_reply(r#"{"result":"oi","total_cost_usd":1.25}"#, "").unwrap();
        assert_eq!(caro.custo, Some(1.25));
        assert_eq!(parse_reply(r#"{"result":"oi","total_cost_usd":"x"}"#, "").unwrap().custo, None);
        let barrado = parse_reply(r#"{"result":"x","permission_denials":[{"tool_name":"Bash","tool_input":{"command":"npm\n test"}},{"tool_name":"Y"}]}"#, "").unwrap();
        assert_eq!(barrado.negados, ["Bash: npm test", "Y"]);
        assert_eq!(parse_reply(r#"{"result":"sem login","is_error":true}"#, ""), Err("sem login".into()));
        assert_eq!(parse_reply("", "falhou\n"), Err("falhou".into()));
        assert!(parse_reply("", "").is_err());
    }

    #[test]
    fn guarda_e_lista_so_o_que_e_de_bot() {
        let base = std::env::temp_dir().join(format!("ignis-bots-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        write(&base, "b1", "bot.md", "função").unwrap();
        write(&base, "b1", "memoria.md", "x").unwrap();
        for (id, file) in [("..", "bot.md"), ("a/b", "bot.md"), ("b1", "../x"), ("b1", "outro.md")] {
            assert!(write(&base, id, file, "").is_err(), "{id} {file}");
        }
        write_locks(&base).unwrap();
        let all = list(&base).unwrap();
        assert_eq!((all.len(), all[0].bot.as_str(), all[0].memoria.as_str()), (1, "função", "x"));
        let lixo = base.join("lixo");
        move_bot(&base, &lixo, "b1").unwrap();
        assert!(list(&base).unwrap().is_empty() && move_bot(&base, &lixo, "..").is_err());
        move_bot(&lixo, &base, "b1").unwrap();
        assert_eq!(list(&base).unwrap()[0].memoria, "x");
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn arquivo_ilegivel_nao_se_perde() {
        let base = std::env::temp_dir().join(format!("ignis-bots-ilegivel-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        write(&base, "b1", "bot.md", "função").unwrap();
        let dir = base.join("b1");
        let copias = || fs::read_dir(&dir).unwrap().flatten().filter(|e| e.file_name().to_string_lossy().contains(".ilegivel-")).map(|e| fs::read(e.path()).unwrap()).collect::<Vec<_>>();
        // Memória em ANSI, como o Bloco de Notas antigo grava: é lida com os acentos.
        fs::write(dir.join("memoria.md"), b"situa\xe7\xe3o").unwrap();
        assert_eq!(list(&base).unwrap()[0].memoria, "situação");
        write(&base, "b1", "memoria.md", "situação nova").unwrap();
        assert!(copias().is_empty());
        // Histórico cortado no meio: o original fica guardado antes de ser trocado.
        fs::write(dir.join("historico.json"), "[{\"texto\":\"cort").unwrap();
        write(&base, "b1", "historico.json", "[]").unwrap();
        assert_eq!(copias(), [b"[{\"texto\":\"cort".to_vec()]);
        // Não deu para ler: é erro, e não um bot sem memória.
        fs::remove_file(dir.join("memoria.md")).unwrap();
        fs::create_dir(dir.join("memoria.md")).unwrap();
        assert!(list(&base).is_err());
        let _ = fs::remove_dir_all(&base);
    }

    /// O terminal do bot passa esta pasta direto para o cmd.exe, que recusa `\\?\C:\...`.
    #[test]
    fn pasta_do_bot_vem_na_forma_simples() {
        let dir = std::env::temp_dir();
        let pasta = pasta_do_bot(&dir.display().to_string()).unwrap();
        assert!(!pasta.display().to_string().starts_with(r"\\?\"), "{}", pasta.display());
        assert!(pasta.is_dir());
        assert!(pasta_do_bot("nao-e-absoluto").is_err());
        assert!(pasta_do_bot(&dir.join("ignis-nao-existe-mesmo").display().to_string()).is_err());
    }

    #[test]
    fn so_a_pasta_dos_anexos_entra_no_acesso() {
        let bot = std::env::temp_dir().join(format!("ignis-add-dir-{}", std::process::id()));
        let _ = fs::remove_dir_all(&bot);
        fs::create_dir_all(&bot).unwrap();
        assert!(args_dos_anexos(&bot).is_empty());
        fs::create_dir_all(bot.join("anexos")).unwrap();
        let args = args_dos_anexos(&bot);
        assert_eq!((args.len(), args[0].as_str(), Path::new(&args[1]).file_name().unwrap().to_str()), (2, "--add-dir", Some("anexos")));
        let _ = fs::remove_dir_all(&bot);
    }

    #[test]
    fn conversa_nova_usa_o_id_da_tela_e_retomar_vale_mais() {
        // Pelo JSON, para conferir também os nomes que a tela manda.
        let job = |extra: &str| -> Job {
            let json = format!(r#"{{"id":"b1","pasta":"","model":"haiku","effort":"low","acesso":"tudo","navegador":false,"sistema":"","pedido":""{extra}}}"#);
            serde_json::from_str(&json).unwrap()
        };
        assert!(args_da_conversa(&job("")).is_empty());
        assert_eq!(args_da_conversa(&job(r#","sessao":null,"sessaoNova":"u-1""#)), ["--session-id", "u-1"]);
        assert_eq!(args_da_conversa(&job(r#","sessao":"s-1""#)), ["--resume", "s-1"]);
        assert_eq!(args_da_conversa(&job(r#","sessao":"s-1","sessaoNova":"u-1""#)), ["--resume", "s-1"]);
    }

    #[test]
    fn enviar_codigo_so_no_automatico() {
        for a in [Access::Leitura, Access::Editar, Access::Comandos] {
            let config = settings(a, Path::new("/ignis"), &[]);
            let deny = config["permissions"]["deny"].to_string();
            let allow = config["permissions"]["allow"].to_string();
            assert_eq!(allow.contains("\"Bash\""), a == Access::Comandos);
            assert!(deny.contains("git push") && deny.contains("git commit") && deny.contains("mcp__"));
        }
        assert!(!tools(Access::Leitura).unwrap().contains("Edit"));
        assert_eq!(settings(Access::Leitura, Path::new("/ignis"), &[])["permissions"]["defaultMode"], "dontAsk");
        let auto = settings(Access::Tudo, Path::new("/ignis"), &[]);
        assert_eq!((auto["permissions"]["defaultMode"].as_str(), tools(Access::Tudo)), (Some("auto"), None));
        assert!(auto["permissions"]["deny"].to_string().contains("--force"));
        // O login do Claude fica fora do alcance de qualquer bot, em todos os níveis de acesso.
        for a in [Access::Tudo, Access::Leitura, Access::Editar, Access::Comandos] {
            let deny = settings(a, Path::new("/ignis"), &[])["permissions"]["deny"].to_string();
            assert!(deny.contains(".credentials.json"), "{a:?}");
            assert!(deny.contains("contas-claude/**/.claude.json*"), "{a:?}: {deny}");
            // A pasta da conta removida fica guardada um tempo: ela também não é assunto de bot.
            assert!(deny.contains("contas-claude-excluidas/**/.credentials.json*"), "{a:?}: {deny}");
            // A cópia guardada ao lado traz o mesmo que o arquivo trazia, chave inclusive.
            assert!(deny.contains("contas-claude/**/*.de-antes"), "{a:?}: {deny}");
        }
        // A guarda vale nos dois, cada um com o seu limite.
        assert_eq!(auto["hooks"]["PreToolUse"][0]["hooks"][0]["args"], serde_json::json!(["guarda", "tudo"]));
        assert_eq!(settings(Access::Comandos, Path::new("/ignis"), &[])["hooks"]["PreToolUse"][0]["hooks"][0]["args"][1], "travado");
        // E ninguém desliga a guarda por um arquivo de ajustes do usuário ou do projeto.
        for a in [Access::Tudo, Access::Leitura, Access::Editar, Access::Comandos] {
            assert_eq!(settings(a, Path::new("/ignis"), &[])["disableAllHooks"], serde_json::json!(false));
        }
    }

    #[test]
    fn as_travas_do_ambiente_tambem_vao_no_settings() {
        let base = std::env::temp_dir().join(format!("ignis-travas-env-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let travas = travas_do_ambiente(&base).unwrap();
        let env = settings(Access::Comandos, Path::new("/ignis"), &travas)["env"].clone();
        // O arquivo do `--settings` leva exatamente o que vai no ambiente: nem a mais, nem a menos.
        assert_eq!(env.as_object().map(serde_json::Map::len), Some(travas.len()));
        for (nome, valor) in &travas {
            assert_eq!(env[nome], serde_json::Value::from(valor.clone()), "{nome}");
        }
        let tem = |nome: &str| travas.iter().any(|(n, _)| n == nome);
        assert!(tem("GH_TOKEN") && tem("GITHUB_TOKEN") && tem("GIT_CONFIG_COUNT") && tem("GIT_CONFIG_KEY_0"));
        // Os ajustes que o Git lê de outra variável também são zerados: senão venceriam os daqui.
        assert_eq!(travas.iter().find(|(n, _)| n == "GIT_CONFIG_PARAMETERS").map(|(_, v)| v.as_str()), Some(""));
        // No automático não vai nada disso, nem no ambiente nem no arquivo.
        assert_eq!(settings(Access::Tudo, Path::new("/ignis"), &[])["env"], serde_json::Value::Null);
        let _ = fs::remove_dir_all(&base);
    }

    /// O arquivo do `--settings` repete o que a pessoa usa para se identificar: nenhum bot o lê,
    /// nem o seu, nem o de outro projeto, em nenhum nível de acesso.
    #[test]
    fn nenhum_bot_le_o_arquivo_de_ajustes_de_bot_nenhum() {
        let dados = caminho_da_regra(&platform::plain(&status_dir().unwrap()));
        for a in [Access::Tudo, Access::Leitura, Access::Editar, Access::Comandos] {
            let deny = settings(a, Path::new("/ignis"), &[])["permissions"]["deny"].to_string();
            // O `*` depois do nome pega também o que o editor ou o sistema deixe ao lado.
            assert!(deny.contains(&format!("Read({dados}/bots/*/permissoes.json*)")), "{a:?}: {deny}");
            assert!(deny.contains(&format!("Read({dados}/claude-settings-*.json)")), "{a:?}: {deny}");
        }
    }

    /// O arquivo do `--settings` do bot sai do disco quando o trabalho acaba, inclusive quando
    /// ele acaba em erro ou parado.
    #[cfg(unix)]
    #[test]
    fn o_arquivo_de_ajustes_do_bot_e_so_do_dono_e_nao_fica_para_tras() {
        use std::os::unix::fs::PermissionsExt;
        let dir = std::env::temp_dir().join(format!("ignis-ajustes-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let arquivo = dir.join("permissoes.json");
        // Um arquivo que já existe, da versão antiga, aberto a quem quiser.
        fs::write(&arquivo, "{}").unwrap();
        fs::set_permissions(&arquivo, fs::Permissions::from_mode(0o644)).unwrap();

        platform::escrever_so_do_dono(&arquivo, r#"{"env":{"ANTHROPIC_API_KEY":"sk-falsa"}}"#).unwrap();
        let modo = fs::metadata(&arquivo).unwrap().permissions().mode() & 0o777;
        assert_eq!(modo, 0o600, "o arquivo que já existia continuou aberto: {modo:o}");
        assert!(fs::read_to_string(&arquivo).unwrap().contains("sk-falsa"));

        // Qualquer saída da função que grava o arquivo leva o arquivo junto.
        let erro: Result<(), String> = (|| {
            let _ate_o_fim = AteOFim(&arquivo);
            Err("parado por você".into())
        })();
        assert!(erro.is_err());
        assert!(!arquivo.exists(), "o arquivo ficou para trás depois do trabalho");
        let _ = fs::remove_dir_all(&dir);
    }

    /// Fechar o app leva junto o arquivo de permissões que tenha sobrado: ele repete chave e
    /// token da pessoa, e no Cmd+Q o fio do bot pode não ter tempo de apagar o dele.
    #[test]
    fn fechar_o_app_nao_deixa_arquivo_de_permissoes_para_tras() {
        let base = std::env::temp_dir().join(format!("ignis-permissoes-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        for bot in ["um", "dois"] {
            fs::create_dir_all(base.join(bot)).unwrap();
            fs::write(base.join(bot).join("permissoes.json"), r#"{"env":{"ANTHROPIC_API_KEY":"sk-falsa"}}"#).unwrap();
            fs::write(base.join(bot).join("sistema.md"), "o bot continua").unwrap();
        }

        limpar_permissoes(&base);

        for bot in ["um", "dois"] {
            assert!(!base.join(bot).join("permissoes.json").exists(), "{bot}: o arquivo de permissões ficou no disco");
            assert!(base.join(bot).join("sistema.md").exists(), "{bot}: a limpeza levou o que não era dela");
        }
        let _ = fs::remove_dir_all(&base);
    }

    /// Um segundo pedido para o mesmo bot é recusado sem mexer nas permissões de quem está rodando.
    #[test]
    fn pedido_repetido_nao_apaga_as_permissoes_de_quem_esta_rodando() {
        let base = std::env::temp_dir().join(format!("ignis-repetido-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(base.join("repetido")).unwrap();
        fs::write(base.join("repetido/permissoes.json"), "de quem roda").unwrap();
        let job = Job {
            id: "repetido".into(),
            pasta: String::new(),
            model: "sonnet".into(),
            effort: "low".into(),
            acesso: Access::Leitura,
            navegador: false,
            sistema: "x".into(),
            pedido: "x".into(),
            sessao: None,
            sessao_nova: None,
        };
        // Um número que não é de processo nenhum: outro teste pode mandar encerrar os que estão na lista.
        marcar_rodando("repetido", 999_999_999);
        let resposta = run(&base, &base, &job);
        esquecer("repetido");
        assert_eq!(resposta.unwrap_err(), JA_RODANDO);
        assert_eq!(fs::read_to_string(base.join("repetido/permissoes.json")).unwrap(), "de quem roda");
        let _ = fs::remove_dir_all(&base);
    }

    /// A regra de permissão não usa o caminho do Windows como ele é escrito por lá: `C:\Users\ana`
    /// vale como `/c/Users/ana`, e a regra começa com duas barras. Sem isso, no Windows a regra
    /// não casa com nada e a pasta das contas fica aberta ao bot.
    #[test]
    fn a_regra_escreve_o_caminho_do_windows_do_jeito_do_claude() {
        assert_eq!(caminho_da_regra(Path::new(r"C:\Users\ana\AppData\Roaming\ignis\contas-claude")), "//c/Users/ana/AppData/Roaming/ignis/contas-claude");
        assert_eq!(caminho_da_regra(Path::new(r"d:\dados")), "//d/dados");
        // Fora do Windows o caminho só ganha a segunda barra, espaço e tudo.
        assert_eq!(caminho_da_regra(Path::new("/Users/ana/Library/Application Support/ignis")), "//Users/ana/Library/Application Support/ignis");
        // Dois-pontos no meio do nome de uma pasta não é letra de unidade.
        assert_eq!(caminho_da_regra(Path::new("/dados/ab:cd/ignis")), "//dados/ab:cd/ignis");
    }

    /// O arquivo do `--settings` leva as permissões do bot e, junto, a conta em que ele roda:
    /// o `settings.json` da pasta aberta não troca o endereço dos pedidos nem a conta que paga.
    #[test]
    fn o_arquivo_de_permissoes_tambem_fixa_a_conta() {
        let conta = crate::contas::Ambiente {
            por: vec![(crate::contas::CONFIG_DIR, std::ffi::OsString::from("/dados/contas-claude/c2"))],
            tirar: Vec::new(),
        };
        for a in [Access::Tudo, Access::Leitura, Access::Editar, Access::Comandos] {
            let mut cfg = settings(a, Path::new("/ignis"), &[]);
            conta.fixar_no_settings(&mut cfg);
            assert_eq!(cfg["env"]["ANTHROPIC_BASE_URL"], "https://api.anthropic.com", "{a:?}");
            assert_eq!(cfg["env"]["ANTHROPIC_API_KEY"], "", "{a:?}");
            assert_eq!(cfg["apiKeyHelper"], "", "{a:?}");
            // E nada do que já estava no arquivo se perdeu.
            assert!(cfg["permissions"]["deny"].to_string().contains(".credentials.json"), "{a:?}");
            assert!(cfg["hooks"]["PreToolUse"][0]["hooks"][0]["args"].is_array(), "{a:?}");
        }
    }

    #[cfg(unix)]
    #[test]
    fn trava_do_git_recusa_commit() {
        let base = std::env::temp_dir().join(format!("ignis-trava-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let repo = base.join("repo");
        fs::create_dir_all(&repo).unwrap();
        let locks = write_locks(&base).unwrap();
        let git = |pasta: &Path, travado: bool, args: &[&str]| {
            let mut cmd = std::process::Command::new("git");
            cmd.arg("-C").arg(pasta).args(["-c", "user.name=t", "-c", "user.email=t@t"]).args(args);
            if travado {
                cmd.envs(ajustes_do_git(&locks));
            }
            let out = cmd.output().unwrap();
            (out.status.success(), String::from_utf8_lossy(&out.stderr).to_string())
        };
        assert!(git(&repo, true, &["init", "-b", "main"]).0);
        let commit = ["commit", "--allow-empty", "-m", "x"];
        let (fez, erro) = git(&repo, true, &commit);
        assert!(!fez && erro.contains("Bloqueado"), "{erro}");
        // Pulando as travas, como um programa escrito pelo bot faria.
        let (fez, erro) = git(&repo, true, &["commit", "--allow-empty", "--no-verify", "-m", "x"]);
        assert!(!fez && erro.contains("bloqueado-pelo-ignis"), "{erro}");
        assert!(!git(&repo, true, &["-c", "core.hooksPath=/dev/null", "commit", "--allow-empty", "-m", "x"]).0);

        let servidor = base.join("servidor.git");
        assert!(git(&base, false, &["init", "--bare", "servidor.git"]).0);
        assert!(git(&repo, false, &["-c", "commit.gpgsign=false", "commit", "--allow-empty", "-m", "x"]).0);
        assert!(git(&repo, false, &["remote", "add", "origin", servidor.to_str().unwrap()]).0);
        assert!(!git(&repo, true, &["push", "origin", "main"]).0);
        let (fez, erro) = git(&repo, true, &["push", "--no-verify", "origin", "main"]);
        assert!(!fez && erro.contains("bloqueado-pelo-ignis"), "{erro}");
        assert!(git(&repo, true, &["fetch", "origin"]).0, "ler do servidor continua valendo");

        // O mesmo servidor por um caminho relativo: não começa por `/` nem por `file://`.
        assert!(git(&repo, false, &["remote", "set-url", "origin", "../servidor.git"]).0);
        let (fez, erro) = git(&repo, true, &["push", "--no-verify", "origin", "main"]);
        assert!(!fez && erro.contains("bloqueado-pelo-ignis"), "{erro}");
        let (fez, erro) = git(&repo, true, &["push", "--no-verify", "./servidor.git", "main"]);
        assert!(!fez && erro.contains("bloqueado-pelo-ignis"), "{erro}");
        // E o caminho relativo funciona quando não há trava, senão o teste de cima não provava nada.
        assert!(git(&repo, false, &["push", "origin", "main"]).0);
        let _ = fs::remove_dir_all(&base);
    }
}
