//! Verificação de erros com a ferramenta que o próprio projeto usa (ESLint, TypeScript, compilador do .NET…).
//! Que comando rodar para cada tipo de projeto está em `perfis.json`, no campo "verificar".

use crate::perfis::{self, Check};
use crate::{inside_root, platform, root_of, AppState};
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::State;

const TIMEOUT: Duration = Duration::from_secs(180);
const MAX_PROBLEMS: usize = 2000;

#[derive(Serialize, Debug, PartialEq, Clone)]
pub struct Problem {
    path: String,
    /// Linha e coluna começam em 1. Sem fim conhecido, o editor marca a palavra.
    linha: u32,
    coluna: u32,
    #[serde(rename = "fimLinha")]
    fim_linha: Option<u32>,
    #[serde(rename = "fimColuna")]
    fim_coluna: Option<u32>,
    erro: bool,
    mensagem: String,
}

#[derive(Serialize, Debug)]
pub struct Rule {
    indice: usize,
    nome: String,
    /// O resultado vale para tudo o que tem esta chave: um arquivo só ou o projeto inteiro.
    chave: String,
}

#[derive(Serialize, Debug)]
pub struct Outcome {
    problemas: Vec<Problem>,
    /// Por que a ferramenta não conseguiu verificar.
    falha: Option<String>,
}

struct Plan {
    nome: String,
    dir: PathBuf,
    args: Vec<String>,
    formato: String,
    por_arquivo: bool,
}

/// Procura `node_modules/<module>` da pasta do arquivo para cima, sem sair da pasta aberta.
fn node_module(root: &Path, from: &Path, module: &str) -> Option<PathBuf> {
    from.ancestors().take_while(|d| d.starts_with(root)).map(|d| d.join("node_modules").join(module)).find(|p| p.is_file())
}

/// Troca {arquivo} e {modulo:x} pelos caminhos. None quando o projeto não tem o módulo.
fn fill(root: &Path, dir: &Path, file: &Path, check: &Check) -> Option<Vec<String>> {
    check
        .comando
        .iter()
        .map(|a| match a.strip_prefix("{modulo:").and_then(|m| m.strip_suffix('}')) {
            Some(module) => node_module(root, dir, module).map(|p| platform::plain(&p).display().to_string()),
            None => Some(a.replace("{arquivo}", &platform::plain(file).display().to_string())),
        })
        .collect()
}

/// As verificações que valem para um arquivo, cada uma na pasta do projeto mais próximo dele.
fn plans(root: &Path, file: &Path) -> Vec<Plan> {
    let ext = file.extension().and_then(|x| x.to_str()).unwrap_or("").to_lowercase();
    let mut out = Vec::new();
    for profile in perfis::all().iter() {
        for check in profile.verificar.iter().filter(|c| c.extensoes.contains(&ext) && !c.comando.is_empty()) {
            let dirs = file.ancestors().skip(1).take_while(|d| d.starts_with(root));
            let Some(dir) = dirs.into_iter().find(|d| {
                let names = perfis::names_in(d);
                let has = |m: &str| names.iter().any(|n| perfis::matches(m, n));
                check.quando.iter().any(|m| has(m))
            }) else {
                continue;
            };
            let names = perfis::names_in(dir);
            if check.exceto.iter().any(|m| names.iter().any(|n| perfis::matches(m, n))) {
                continue;
            }
            if let Some(args) = fill(root, dir, file, check) {
                let por_arquivo = check.comando.iter().any(|a| a.contains("{arquivo}"));
                out.push(Plan { nome: check.nome.clone(), dir: dir.to_path_buf(), args, formato: check.formato.clone(), por_arquivo });
            }
        }
    }
    out
}

/// Roda e devolve a saída. Vai para um arquivo, e não por um canal: o servidor do compilador do .NET
/// continua vivo depois do comando e seguraria o canal aberto.
fn run(plan: &Plan) -> Result<String, String> {
    static NEXT: AtomicU32 = AtomicU32::new(0);
    let out = std::env::temp_dir().join(format!("ignis-verificar-{}-{}", std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed)));
    let result = (|| {
        let file = fs::File::create(&out).map_err(|e| e.to_string())?;
        let mut child = platform::background(&plan.args[0])
            .args(&plan.args[1..])
            .current_dir(platform::plain(&plan.dir))
            .envs([("DOTNET_CLI_UI_LANGUAGE", "en"), ("DOTNET_NOLOGO", "1"), ("MSBUILDDISABLENODEREUSE", "1"), ("NO_COLOR", "1")])
            .stdin(Stdio::null())
            .stdout(file.try_clone().map_err(|e| e.to_string())?)
            .stderr(file)
            .spawn()
            .map_err(|_| format!("não encontrei o programa \"{}\" nesta máquina", plan.args[0]))?;
        let start = Instant::now();
        while child.try_wait().map_err(|e| e.to_string())?.is_none() {
            if start.elapsed() > TIMEOUT {
                // Alguns compiladores deixam um servidor rodando: encerra o grupo inteiro.
                platform::kill_tree(child.id());
                let _ = child.kill();
                let _ = child.wait();
                return Err("demorou demais e foi interrompido".to_string());
            }
            std::thread::sleep(Duration::from_millis(40));
        }
        Ok(String::from_utf8_lossy(&fs::read(&out).map_err(|e| e.to_string())?).into_owned())
    })();
    let _ = fs::remove_file(&out);
    result
}

/// `arquivo(12,5): error CS0103: mensagem [projeto]`: .NET e TypeScript.
fn parse_msbuild(line: &str) -> Option<Problem> {
    let (at, is_error, rest) = [("): error ", true), ("): warning ", false)]
        .iter()
        .filter_map(|(mark, e)| line.find(mark).map(|i| (i, *e, &line[i + mark.len()..])))
        .min_by_key(|m| m.0)?;
    let open = line[..at].rfind('(')?;
    let mut pos = line[open + 1..at].split(',').map(|n| n.trim().parse::<u32>().ok());
    let (linha, coluna) = (pos.next()??, pos.next().flatten().unwrap_or(1));
    let (fim_linha, fim_coluna) = (pos.next().flatten(), pos.next().flatten());
    // O projeto entre colchetes no fim não interessa a quem lê.
    let text = match rest.rfind(" [") {
        Some(i) if rest.ends_with(']') => &rest[..i],
        _ => rest,
    };
    Some(Problem { path: line[..open].trim().to_string(), linha, coluna, fim_linha, fim_coluna, erro: is_error, mensagem: text.trim().to_string() })
}

/// `arquivo:12:5: error[E0308]: mensagem`: cargo e a maioria das ferramentas de linha de comando.
fn parse_line(line: &str) -> Option<Problem> {
    let (at, is_error) = [(": error", true), (": warning", false)].iter().filter_map(|(m, e)| line.find(m).map(|i| (i, *e))).min_by_key(|m| m.0)?;
    let mut parts = line[..at].rsplitn(3, ':');
    let (col, lin, path) = (parts.next()?, parts.next()?, parts.next()?);
    Some(Problem {
        path: path.trim().to_string(),
        linha: lin.parse().ok()?,
        coluna: col.parse().ok()?,
        fim_linha: None,
        fim_coluna: None,
        erro: is_error,
        mensagem: line[at + 2..].trim().to_string(),
    })
}

fn parse_eslint(text: &str) -> Option<Vec<Problem>> {
    // Avisos do Node podem vir antes ou depois do JSON.
    let json = text.lines().find(|l| l.starts_with('['))?;
    let files: Vec<serde_json::Value> = serde_json::from_str(json).ok()?;
    let num = |v: &serde_json::Value| v.as_u64().map(|n| n as u32);
    Some(
        files
            .iter()
            .flat_map(|f| {
                f["messages"].as_array().into_iter().flatten().filter_map(move |m| {
                    let rule = m["ruleId"].as_str().map(|r| format!(" ({r})")).unwrap_or_default();
                    Some(Problem {
                        path: f["filePath"].as_str()?.to_string(),
                        linha: num(&m["line"])?,
                        coluna: num(&m["column"]).unwrap_or(1),
                        fim_linha: num(&m["endLine"]),
                        fim_coluna: num(&m["endColumn"]),
                        erro: m["severity"].as_u64() == Some(2),
                        mensagem: format!("{}{rule}", m["message"].as_str()?),
                    })
                })
            })
            .collect(),
    )
}

/// Separa os problemas dos arquivos do projeto do motivo de uma falha da própria ferramenta.
fn read_output(root: &Path, plan: &Plan, text: &str) -> Outcome {
    let parsed: Vec<Problem> = match plan.formato.as_str() {
        "eslint" => match parse_eslint(text) {
            Some(list) => list,
            None => {
                let reason = text.lines().map(str::trim).find(|l| !l.is_empty()).unwrap_or("não respondeu").to_string();
                return Outcome { problemas: Vec::new(), falha: Some(reason) };
            }
        },
        "msbuild" => text.lines().filter_map(parse_msbuild).collect(),
        _ => text.lines().filter_map(parse_line).collect(),
    };
    let mut problemas: Vec<Problem> = Vec::new();
    let mut falha = None;
    for mut p in parsed {
        let full = plan.dir.join(&p.path);
        match full.canonicalize().ok().map(|c| platform::plain(&c)).filter(|c| c.starts_with(root)) {
            Some(c) => {
                p.path = platform::shown(&c);
                // O .NET repete o mesmo erro no fim da saída.
                if problemas.len() < MAX_PROBLEMS && !problemas.contains(&p) {
                    problemas.push(p);
                }
            }
            None if p.erro => falha = falha.or(Some(p.mensagem)),
            None => {}
        }
    }
    // Erro sem arquivo, como "MSBUILD : error MSB1009: …".
    if problemas.is_empty() && falha.is_none() && plan.formato == "msbuild" {
        falha = text.lines().find_map(|l| l.split_once(" : error ").or_else(|| l.strip_prefix("error ").map(|r| ("", r)))).map(|(_, r)| r.trim().to_string());
    }
    Outcome { problemas, falha }
}

/// Que verificações existem para o arquivo.
#[tauri::command(async)]
pub fn check_rules(path: String, state: State<AppState>) -> Result<Vec<Rule>, String> {
    let root = root_of(&state)?;
    let file = inside_root(&root, &path)?;
    Ok(plans(&root, &file)
        .into_iter()
        .enumerate()
        .map(|(indice, p)| {
            let alvo = if p.por_arquivo { &file } else { &p.dir };
            Rule { indice, chave: format!("{}|{}", p.nome, platform::shown(alvo)), nome: p.nome }
        })
        .collect())
}

/// Roda uma das verificações de `check_rules`.
#[tauri::command(async)]
pub fn check_run(path: String, indice: usize, state: State<AppState>) -> Result<Outcome, String> {
    let root = root_of(&state)?;
    let file = inside_root(&root, &path)?;
    let plan = plans(&root, &file).into_iter().nth(indice).ok_or("Verificação não encontrada")?;
    // Duas compilações do mesmo projeto ao mesmo tempo brigariam pelos mesmos arquivos.
    static BUSY: Mutex<Option<HashMap<PathBuf, Arc<Mutex<()>>>>> = Mutex::new(None);
    let lock = BUSY.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_with(HashMap::new).entry(plan.dir.join(&plan.nome)).or_default().clone();
    let _turn = lock.lock().unwrap_or_else(|e| e.into_inner());
    match run(&plan) {
        Ok(text) => Ok(read_output(&root, &plan, &text)),
        Err(e) => Ok(Outcome { problemas: Vec::new(), falha: Some(e) }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn simple(p: Problem) -> (String, u32, u32, bool, String) {
        (p.path, p.linha, p.coluna, p.erro, p.mensagem)
    }

    #[test]
    fn le_os_formatos_das_ferramentas() {
        let p = parse_msbuild(r"C:\proj (x)\Api\Conta.cs(12,5): error CS0103: The name 'x' does not exist [C:\proj (x)\Api\Api.csproj]").unwrap();
        assert_eq!(simple(p), (r"C:\proj (x)\Api\Conta.cs".into(), 12, 5, true, "CS0103: The name 'x' does not exist".into()));
        let p = parse_msbuild("src/a.ts(3,7): error TS2322: Type 'string' is not assignable to type 'number'.").unwrap();
        assert_eq!((p.linha, p.coluna, p.erro), (3, 7, true));
        assert!(!parse_msbuild("/a/B.cs(1,2): warning CS0168: unused [x]").unwrap().erro);
        assert!(parse_msbuild("Build FAILED.").is_none());
        let p = parse_line("src/main.rs:2:13: error[E0308]: mismatched types").unwrap();
        assert_eq!(simple(p), ("src/main.rs".into(), 2, 13, true, "error[E0308]: mismatched types".into()));
        assert_eq!(parse_line(r"C:\a\b.rs:2:13: warning: unused").unwrap().path, r"C:\a\b.rs");
        let list = parse_eslint("(node:1) aviso\n[{\"filePath\":\"/a.ts\",\"messages\":[{\"ruleId\":\"no-undef\",\"severity\":2,\"message\":\"x\",\"line\":1,\"column\":2,\"endLine\":1,\"endColumn\":4},{\"severity\":1,\"message\":\"File ignored\"}]}]").unwrap();
        assert_eq!((list.len(), list[0].mensagem.as_str(), list[0].fim_coluna), (1, "x (no-undef)", Some(4)));
    }

    #[test]
    fn escolhe_a_ferramenta_que_o_projeto_tem() {
        let dir = std::env::temp_dir().join(format!("ignis-verificar-teste-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        for d in ["api/Dominio", "web/src", "web/node_modules/eslint/bin", "puro"] {
            fs::create_dir_all(dir.join(d)).unwrap();
        }
        let root = platform::plain(&dir.canonicalize().unwrap());
        for f in ["App.sln", "api/Api.csproj", "api/Dominio/Conta.cs", "web/package.json", "web/eslint.config.js", "web/src/a.ts", "web/node_modules/eslint/bin/eslint.js", "puro/package.json", "puro/a.ts"] {
            fs::write(root.join(f), "").unwrap();
        }
        let names = |f: &str| plans(&root, &root.join(f)).into_iter().map(|p| (p.nome, p.dir)).collect::<Vec<_>>();
        assert_eq!(names("api/Dominio/Conta.cs"), [(".NET".to_string(), root.join("api"))]);
        assert_eq!(names("web/src/a.ts"), [("ESLint".to_string(), root.join("web"))]);
        assert!(names("puro/a.ts").is_empty());
        let _ = fs::remove_dir_all(&dir);
    }
}
