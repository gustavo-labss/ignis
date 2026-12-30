//! As automações prontas dos Quadros: a cópia de segurança dos dados do IGNIS e o que está parado no git.
//! Os textos e os blocos ficam em src/quadros; aqui é só o disco e o git.

use crate::{platform, repos_in, status_dir};
use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

// ---------- Cópia de segurança ----------

/// O que é da pessoa na pasta do IGNIS. Senhas, sessões e o navegador dos bots ficam de fora.
const ARQUIVOS: [&str; 3] = ["kanban.json", "kanban-marcas.json", "perfis.json"];
const PASTAS: [&str; 5] = ["daily", "notas", "skills", "quadros", "anexos-kanban"];
const DO_BOT: [&str; 3] = ["bot.md", "memoria.md", "historico.json"];
const ANEXOS_DO_BOT: &str = "anexos";
const PREFIXO: &str = "ignis-copia-";
const QUANTAS: usize = 15;

#[derive(Serialize, Debug)]
pub struct Copia {
    pasta: String,
    arquivos: u32,
}

/// Copia um arquivo, se ele existir. Atalho (symlink) fica de fora: pode apontar para uma chave ou senha.
fn copiar_arquivo(de: &Path, para: &Path, quantos: &mut u32) -> Result<(), String> {
    let erro = |e: std::io::Error| format!("{}: {e}", de.display());
    match fs::symlink_metadata(de) {
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(erro(e)),
        Ok(m) if !m.is_file() => return Ok(()),
        Ok(_) => {}
    }
    fs::create_dir_all(para.parent().ok_or("Caminho inválido")?).map_err(erro)?;
    fs::copy(de, para).map_err(erro)?;
    *quantos += 1;
    Ok(())
}

fn nomes_em(dir: &Path) -> Result<Vec<(std::ffi::OsString, fs::FileType)>, String> {
    let erro = |e: std::io::Error| format!("{}: {e}", dir.display());
    let entradas = match fs::read_dir(dir) {
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
        r => r.map_err(erro)?,
    };
    entradas.map(|e| e.and_then(|e| Ok((e.file_name(), e.file_type()?))).map_err(erro)).collect()
}

fn copiar_pasta(de: &Path, para: &Path, quantos: &mut u32) -> Result<(), String> {
    for (nome, tipo) in nomes_em(de)? {
        if tipo.is_dir() {
            copiar_pasta(&de.join(&nome), &para.join(&nome), quantos)?;
        } else {
            copiar_arquivo(&de.join(&nome), &para.join(&nome), quantos)?;
        }
    }
    Ok(())
}

fn copiar_dados(base: &Path, para: &Path) -> Result<u32, String> {
    let mut quantos = 0;
    for nome in ARQUIVOS {
        copiar_arquivo(&base.join(nome), &para.join(nome), &mut quantos)?;
    }
    for nome in PASTAS {
        copiar_pasta(&base.join(nome), &para.join(nome), &mut quantos)?;
    }
    for (id, tipo) in nomes_em(&base.join("bots"))? {
        if !tipo.is_dir() {
            continue;
        }
        let (de, ate) = (base.join("bots").join(&id), para.join("bots").join(&id));
        for nome in DO_BOT {
            copiar_arquivo(&de.join(nome), &ate.join(nome), &mut quantos)?;
        }
        copiar_pasta(&de.join(ANEXOS_DO_BOT), &ate.join(ANEXOS_DO_BOT), &mut quantos)?;
    }
    Ok(quantos)
}

/// "AAAA-MM-DD_HH-MM-SS", a hora de quem pediu.
fn hora_valida(quando: &str) -> bool {
    quando.len() == 19
        && quando.bytes().enumerate().all(|(i, c)| match i {
            4 | 7 | 13 | 16 => c == b'-',
            10 => c == b'_',
            _ => c.is_ascii_digit(),
        })
}

/// Só o que esta automação criou: o nome exato, com o número de repetição ou sem ele.
fn e_copia(nome: &str) -> bool {
    nome.strip_prefix(PREFIXO).is_some_and(|resto| {
        resto.get(..19).is_some_and(hora_valida)
            && (resto.len() == 19 || resto[19..].strip_prefix('-').is_some_and(|n| !n.is_empty() && n.bytes().all(|c| c.is_ascii_digit())))
    })
}

/// Deixa as `QUANTAS` cópias mais novas. O que não tem o nome de uma cópia nunca é tocado.
fn limpar(destino: &Path) {
    let mut copias: Vec<String> = nomes_em(destino)
        .unwrap_or_default()
        .into_iter()
        .filter(|(_, tipo)| tipo.is_dir())
        .filter_map(|(nome, _)| nome.into_string().ok())
        .filter(|n| e_copia(n))
        .collect();
    copias.sort();
    for velha in copias.iter().rev().skip(QUANTAS) {
        let _ = fs::remove_dir_all(destino.join(velha));
    }
}

/// Monta a cópia numa pasta à parte e só então dá o nome certo: nunca fica uma cópia pela metade.
fn copiar(base: &Path, destino: &Path, quando: &str) -> Result<Copia, String> {
    if !hora_valida(quando) {
        return Err("Hora inválida".into());
    }
    let nome = std::iter::once(format!("{PREFIXO}{quando}"))
        .chain((2..100).map(|n| format!("{PREFIXO}{quando}-{n}")))
        .find(|n| !destino.join(n).exists())
        .ok_or("Há cópias demais deste mesmo instante")?;
    let montando = destino.join(format!("{nome}.incompleta"));
    let erro = |e: std::io::Error| format!("{}: {e}", destino.display());
    fs::create_dir_all(&montando).map_err(erro)?;
    // A cópia tem anotações, memória e conversas: fica só para o dono.
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&montando, fs::Permissions::from_mode(0o700)).map_err(erro)?;
    }
    let pronta = copiar_dados(base, &montando).and_then(|n| {
        if n == 0 {
            return Err("Não há dados para copiar.".into());
        }
        fs::rename(&montando, destino.join(&nome)).map_err(erro)?;
        Ok(n)
    });
    let arquivos = pronta.inspect_err(|_| {
        let _ = fs::remove_dir_all(&montando);
    })?;
    limpar(destino);
    Ok(Copia { pasta: platform::shown(&destino.join(nome)), arquivos })
}

/// A pasta das cópias: a escolhida, que precisa existir neste computador, ou `copias/automacao`.
fn destino_das_copias(base: &Path, escolhida: &str) -> Result<PathBuf, String> {
    if escolhida.is_empty() {
        let padrao = base.join("copias").join("automacao");
        fs::create_dir_all(&padrao).map_err(|e| format!("{}: {e}", padrao.display()))?;
        return Ok(padrao);
    }
    let pasta = Path::new(escolhida);
    if !pasta.is_absolute() || !pasta.is_dir() {
        return Err(format!("A pasta {escolhida} não existe neste computador. Escolha outra."));
    }
    let real = |p: &Path| p.canonicalize().unwrap_or_else(|_| p.to_path_buf());
    if real(pasta).starts_with(real(base)) {
        return Err("Escolha uma pasta fora da pasta do IGNIS.".into());
    }
    Ok(pasta.to_path_buf())
}

#[tauri::command(async)]
pub fn automacao_copia(destino: String, quando: String) -> Result<Copia, String> {
    let base = status_dir()?;
    copiar(&base, &destino_das_copias(&base, &destino)?, &quando)
}

// ---------- Git ----------

/// Uma branch ou worktree com trabalho que ainda está só neste computador.
#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Trabalho {
    pasta: String,
    branch: String,
    /// Arquivos sem commit.
    alterados: u32,
    /// Commits que nenhum servidor tem.
    sem_envio: u32,
    /// O repositório não tem servidor: nada dele pode ser enviado.
    sem_servidor: bool,
}

#[derive(Serialize, Debug)]
pub struct Feito {
    repo: String,
    titulo: String,
}

#[derive(Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Leitura {
    /// Quantos repositórios foram olhados. Zero não quer dizer "tudo em dia".
    repos: u32,
    pendentes: Vec<Trabalho>,
    /// Commits da própria pessoa desde a hora pedida.
    feitos: Vec<Feito>,
    /// O que não deu para ler.
    falhas: Vec<String>,
}

fn git(pasta: &Path, args: &[&str]) -> Result<String, String> {
    let saida = platform::background("git").arg("-C").arg(pasta).args(args).output().map_err(|e| e.to_string())?;
    if saida.status.success() {
        Ok(String::from_utf8_lossy(&saida.stdout).trim_end().to_string())
    } else {
        Err(String::from_utf8_lossy(&saida.stderr).trim().to_string())
    }
}

fn nome_de(pasta: &Path) -> String {
    pasta.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| platform::shown(pasta))
}

/// Commits que nenhum servidor tem. Sem commit nenhum, zero.
fn so_aqui(pasta: &Path, referencia: &str) -> u32 {
    git(pasta, &["rev-list", "--count", referencia, "--not", "--remotes", "--"]).ok().and_then(|n| n.parse().ok()).unwrap_or(0)
}

/// Olha um repositório inteiro: cada worktree, as branches que não estão em nenhuma e os commits do período.
fn olhar(repo: &Path, desde: u64, vistas: &mut HashSet<PathBuf>, out: &mut Leitura) {
    let lista = match git(repo, &["worktree", "list", "--porcelain"]) {
        Ok(l) => l,
        Err(e) => return out.falhas.push(format!("{}: {e}", nome_de(repo))),
    };
    let pastas: Vec<PathBuf> = lista.lines().filter_map(|l| l.strip_prefix("worktree ")).map(PathBuf::from).collect();
    let chave = |p: &Path| p.canonicalize().unwrap_or_else(|_| p.to_path_buf());
    // Duas pastas de entrada podem ser do mesmo repositório: ele é contado uma vez.
    let Some(principal) = pastas.first() else { return };
    if !vistas.insert(chave(principal)) {
        return;
    }
    out.repos += 1;
    let sem_servidor = git(repo, &["remote"]).is_ok_and(|r| r.is_empty());
    for pasta in pastas.iter().filter(|p| p.is_dir()) {
        // Numa pasta sem arquivos (repositório "bare") não há o que ficar sem commit.
        if git(pasta, &["rev-parse", "--is-inside-work-tree"]).is_ok_and(|r| r == "false") {
            continue;
        }
        let alterados = match git(pasta, &["status", "--porcelain"]) {
            Ok(s) => s.lines().count() as u32,
            Err(e) => {
                out.falhas.push(format!("{}: {e}", nome_de(pasta)));
                continue;
            }
        };
        let branch = git(pasta, &["symbolic-ref", "--short", "-q", "HEAD"]).unwrap_or_else(|_| "fora de branch".into());
        let sem_envio = if sem_servidor { 0 } else { so_aqui(pasta, "HEAD") };
        if alterados > 0 || sem_envio > 0 {
            out.pendentes.push(Trabalho { pasta: platform::shown(pasta), branch, alterados, sem_envio, sem_servidor });
        }
    }
    // Uma branch que não está aberta em pasta nenhuma também pode ter commit que não subiu.
    if !sem_servidor {
        let branches = git(repo, &["for-each-ref", "--format=%(refname:short)%09%(worktreepath)", "refs/heads"]).unwrap_or_default();
        for (branch, pasta) in branches.lines().filter_map(|l| l.split_once('\t')) {
            let sem_envio = if pasta.is_empty() { so_aqui(repo, &format!("refs/heads/{branch}")) } else { 0 };
            if sem_envio > 0 {
                out.pendentes.push(Trabalho { pasta: platform::shown(principal), branch: branch.into(), alterados: 0, sem_envio, sem_servidor });
            }
        }
    }
    let desde = format!("--since=@{desde}");
    let autor = git(repo, &["config", "user.email"]).ok().filter(|e| !e.is_empty()).map(|e| format!("--author={e}"));
    let mut args = vec!["log", "--branches", "--no-merges", "--fixed-strings", "--format=%s", desde.as_str()];
    args.extend(autor.as_deref());
    let feitos = git(repo, &args).unwrap_or_default();
    out.feitos.extend(feitos.lines().map(|titulo| Feito { repo: nome_de(principal), titulo: titulo.into() }));
}

fn ler_repos(pastas: &[String], desde: u64) -> Leitura {
    let mut out = Leitura::default();
    let mut vistas = HashSet::new();
    let mut pedidas = HashSet::new();
    for pasta in pastas.iter().filter(|p| !p.is_empty() && pedidas.insert(p.as_str())) {
        let raiz = Path::new(pasta);
        if !raiz.is_absolute() || !raiz.is_dir() {
            out.falhas.push(format!("{pasta}: a pasta não existe neste computador"));
            continue;
        }
        for repo in repos_in(raiz) {
            olhar(Path::new(&repo.path), desde, &mut vistas, &mut out);
        }
    }
    out
}

/// Só leitura: não faz commit, push nem busca no servidor.
#[tauri::command(async)]
pub fn automacao_repos(pastas: Vec<String>, desde: u64) -> Result<Leitura, String> {
    if !platform::background("git").arg("--version").output().is_ok_and(|s| s.status.success()) {
        return Err("O git não foi encontrado neste computador.".into());
    }
    Ok(ler_repos(&pastas, desde))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temporaria(nome: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("ignis-automacoes-{nome}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }
    fn escrever(base: &Path, nome: &str) {
        let p = base.join(nome);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, nome).unwrap();
    }

    #[test]
    fn copia_leva_os_dados_e_deixa_senhas_e_navegador() {
        let base = temporaria("base");
        for n in ["kanban.json", "notas/arquivadas/a.md", "bots/b1/bot.md", "bots/b1/anexos/i.png", "conta.json", "bots/b1/navegador/Cookies", "bots/b1/mcp.json"] {
            escrever(&base, n);
        }
        let destino = temporaria("destino");
        let c = copiar(&base, &destino, "2026-12-30_18-00-00").unwrap();
        assert_eq!(c.arquivos, 4);
        let feita = destino.join("ignis-copia-2026-12-30_18-00-00");
        assert!(feita.join("notas/arquivadas/a.md").is_file() && feita.join("bots/b1/anexos/i.png").is_file());
        assert!(!feita.join("conta.json").exists() && !feita.join("bots/b1/navegador").exists() && !feita.join("bots/b1/mcp.json").exists());
    }

    #[test]
    fn guarda_quinze_e_nao_toca_no_que_nao_e_copia() {
        let base = temporaria("base2");
        escrever(&base, "kanban.json");
        let destino = temporaria("destino2");
        escrever(&destino, "ignis-copia-minha/foto.png");
        for s in 0..18 {
            copiar(&base, &destino, &format!("2026-12-30_18-00-{s:02}")).unwrap();
        }
        let restam = fs::read_dir(&destino).unwrap().count();
        assert_eq!(restam, QUANTAS + 1);
        assert!(destino.join("ignis-copia-minha/foto.png").is_file());
        assert!(!destino.join("ignis-copia-2026-12-30_18-00-02").exists());
    }

    #[test]
    fn pasta_de_copias_precisa_existir_e_ficar_fora_dos_dados() {
        let base = temporaria("base3");
        assert!(destino_das_copias(&base, "relativa").is_err());
        assert!(destino_das_copias(&base, &base.display().to_string()).is_err());
        assert!(destino_das_copias(&base, "").unwrap().ends_with("copias/automacao"));
    }

    #[test]
    fn diz_o_que_esta_sem_commit_e_sem_push() {
        let raiz = temporaria("git");
        let (servidor, meu) = (raiz.join("servidor.git"), raiz.join("meu repo"));
        fs::create_dir_all(&meu).unwrap();
        git(&raiz, &["init", "--bare", "-q", "servidor.git"]).unwrap();
        for args in [&["init", "-q", "-b", "main"][..], &["config", "user.email", "a@b.c"], &["config", "user.name", "A"]] {
            git(&meu, args).unwrap();
        }
        git(&meu, &["remote", "add", "origin", &servidor.display().to_string()]).unwrap();
        escrever(&meu, "a.txt");
        git(&meu, &["add", "."]).unwrap();
        git(&meu, &["commit", "-q", "-m", "primeiro"]).unwrap();
        let pastas = [meu.display().to_string(), meu.display().to_string()];

        let antes = ler_repos(&pastas, 0);
        assert_eq!((antes.repos, antes.pendentes.len()), (1, 1));
        assert_eq!((antes.pendentes[0].alterados, antes.pendentes[0].sem_envio), (0, 1));
        assert_eq!(antes.feitos[0].titulo, "primeiro");

        git(&meu, &["push", "-q", "origin", "main"]).unwrap();
        assert!(ler_repos(&pastas, 0).pendentes.is_empty());

        escrever(&meu, "novo.txt");
        assert_eq!(ler_repos(&pastas, 0).pendentes[0].alterados, 1);
        assert_eq!(ler_repos(&["/nao/existe".into()], 0).falhas.len(), 1);
    }
}
