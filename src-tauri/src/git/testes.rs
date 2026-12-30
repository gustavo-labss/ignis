//! Testes em repositórios descartáveis, criados na pasta temporária.

use super::{historico, refs, resumo};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

fn run(dir: &Path, args: &[&str]) -> bool {
    Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false"])
        .args(args)
        .output()
        .expect("git")
        .status
        .success()
}

fn ok(dir: &Path, args: &[&str]) {
    assert!(run(dir, args), "git {args:?} falhou");
}

/// Pasta nova, com acento e espaço no nome como no computador de quem usa.
fn pasta(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("ignis git é {name} {}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn repo(name: &str) -> PathBuf {
    let dir = pasta(name);
    ok(&dir, &["init", "-q", "-b", "main"]);
    ok(&dir, &["config", "core.autocrlf", "false"]);
    dir
}

fn write(dir: &Path, file: &str, content: &str) {
    fs::write(dir.join(file), content).unwrap();
}

fn commit(dir: &Path, file: &str, content: &str, message: &str) {
    write(dir, file, content);
    ok(dir, &["add", "-A"]);
    ok(dir, &["commit", "-q", "-m", message]);
}

/// Repositório com um servidor de mentira chamado `origin`.
fn com_servidor(name: &str) -> (PathBuf, PathBuf) {
    let server = pasta(&format!("{name} servidor"));
    ok(&server, &["init", "-q", "--bare", "-b", "main"]);
    let dir = repo(name);
    ok(&dir, &["remote", "add", "origin", server.to_str().unwrap()]);
    commit(&dir, "a.txt", "um\n", "início");
    ok(&dir, &["push", "-q", "-u", "origin", "main"]);
    (dir, server)
}

#[test]
fn resumo_sem_nenhum_commit() {
    let dir = repo("vazio");
    write(&dir, "novo.txt", "a\nb");
    let r = resumo::ler(&dir).unwrap();
    assert_eq!((r.branch.as_deref(), r.head, r.main, r.to_push), (Some("main"), None, None, 0));
    assert_eq!((r.files[0].path.as_str(), r.files[0].add, r.files[0].untracked), ("novo.txt", Some(2), true));
    assert!(historico::ler(&dir, 0, 10, None).unwrap().commits.is_empty());
    assert!(refs::ler(&dir).unwrap().branches.is_empty());
}

#[test]
fn resumo_separa_cada_tipo_de_mudanca() {
    let dir = repo("mudancas");
    commit(&dir, "editado.txt", "um\n", "início");
    commit(&dir, "apagado.txt", "x\ny\n", "apagado");
    commit(&dir, "antigo nome.txt", "1\n2\n3\n4\n5\n", "renomeado");
    write(&dir, "editado.txt", "um\ndois\n");
    fs::remove_file(dir.join("apagado.txt")).unwrap();
    ok(&dir, &["mv", "antigo nome.txt", "nome não antigo.txt"]);
    fs::write(dir.join("imagem.bin"), [0u8, 1, 2]).unwrap();

    let r = resumo::ler(&dir).unwrap();
    let get = |p: &str| r.files.iter().find(|f| f.path == p).unwrap_or_else(|| panic!("sem {p}"));
    let edit = get("editado.txt");
    assert_eq!((edit.st, edit.staged, edit.unstaged, edit.add, edit.del), ('M', false, true, Some(1), Some(0)));
    let gone = get("apagado.txt");
    assert_eq!((gone.st, gone.del), ('D', Some(2)));
    let moved = get("nome não antigo.txt");
    assert_eq!((moved.st, moved.old_path.as_deref(), moved.staged), ('R', Some("antigo nome.txt"), true));
    let bin = get("imagem.bin");
    assert_eq!((bin.st, bin.add, bin.del), ('A', None, None));
    assert_eq!(r.total, 4);
}

#[test]
fn resumo_mostra_conflito_e_a_juncao_parada() {
    let dir = repo("conflito");
    commit(&dir, "a.txt", "base\n", "início");
    ok(&dir, &["switch", "-q", "-c", "outra"]);
    commit(&dir, "a.txt", "da outra\n", "outra");
    ok(&dir, &["switch", "-q", "main"]);
    commit(&dir, "a.txt", "da main\n", "main");
    assert!(!run(&dir, &["merge", "outra"]));
    let r = resumo::ler(&dir).unwrap();
    assert_eq!(r.operation, Some("merge"));
    assert_eq!((r.files[0].st, r.files[0].conflict), ('U', true));
}

#[test]
fn conta_o_que_falta_enviar_e_receber() {
    let (dir, server) = com_servidor("envio");
    let other = pasta("envio outro");
    ok(&other, &["clone", "-q", server.to_str().unwrap(), "."]);
    commit(&other, "b.txt", "b\n", "de outro computador");
    ok(&other, &["push", "-q"]);
    commit(&dir, "c.txt", "c\n", "meu");
    ok(&dir, &["fetch", "-q"]);

    let r = resumo::ler(&dir).unwrap();
    assert_eq!((r.upstream.as_deref(), r.ahead, r.behind, r.to_push, r.gone), (Some("origin/main"), 1, 1, 1, false));
    assert_eq!(r.remotes, ["origin"]);

    // Branch nova, sem servidor: conta o que nenhum servidor tem.
    ok(&dir, &["switch", "-q", "-c", "nova"]);
    commit(&dir, "d.txt", "d\n", "só local");
    let r = resumo::ler(&dir).unwrap();
    assert_eq!((r.upstream, r.to_push), (None, 2));
}

#[test]
fn refs_dizem_o_que_ja_entrou_na_principal() {
    let (dir, _) = com_servidor("refs");
    ok(&dir, &["switch", "-q", "-c", "parada"]);
    ok(&dir, &["switch", "-q", "-c", "juntada"]);
    commit(&dir, "j.txt", "j\n", "juntada");
    ok(&dir, &["switch", "-q", "main"]);
    ok(&dir, &["merge", "-q", "--no-ff", "-m", "junta", "juntada"]);
    ok(&dir, &["switch", "-q", "-c", "correção/é"]);
    commit(&dir, "f.txt", "f\n", "aberta");
    ok(&dir, &["tag", "leve"]);
    ok(&dir, &["tag", "-a", "v1", "-m", "v1"]);
    write(&dir, "a.txt", "guardado\n");
    ok(&dir, &["stash", "push", "-q", "-m", "guardei"]);
    ok(&dir, &["push", "-q", "origin", "main"]);

    let r = refs::ler(&dir).unwrap();
    assert_eq!(r.main.as_deref(), Some("origin/main"));
    let get = |n: &str| r.branches.iter().find(|b| b.name == n).unwrap_or_else(|| panic!("sem {n}"));
    assert_eq!(get("main").state, Some("principal"));
    assert_eq!(get("origin/main").state, Some("principal"));
    assert_eq!((get("origin/main").remote.as_deref(), get("origin/main").short.as_str()), (Some("origin"), "main"));
    assert_eq!(get("juntada").state, Some("juntada"));
    assert_eq!(get("parada").state, Some("semCommits"));
    let open = get("correção/é");
    assert_eq!((open.state, open.current, open.ahead_main, open.behind_main), (Some("aberta"), true, Some(1), Some(0)));
    assert!(open.worktree.is_some());

    let head = resumo::ler(&dir).unwrap().head.unwrap();
    assert!(r.tags.iter().all(|t| t.sha == head) && r.tags.len() == 2);
    assert_eq!((r.stashes.len(), r.stashes[0].index), (1, 0));
    assert!(r.stashes[0].message.ends_with("guardei"));
}

#[test]
fn principal_nao_segue_origin_head_quando_ha_main() {
    let (dir, _) = com_servidor("principal");
    ok(&dir, &["push", "-q", "origin", "main:feature"]);
    ok(&dir, &["remote", "set-head", "origin", "feature"]);
    assert_eq!(refs::ler(&dir).unwrap().main.as_deref(), Some("origin/main"));
}

#[test]
fn historico_vem_por_partes_com_etiquetas_e_filtro() {
    let dir = repo("historico");
    commit(&dir, "a.txt", "1\n", "um");
    commit(&dir, "a.txt", "2\n", "dois, com acentuação");
    ok(&dir, &["tag", "-a", "v1", "-m", "v1"]);
    ok(&dir, &["switch", "-q", "-c", "outra"]);
    commit(&dir, "b.txt", "3\n", "três");
    ok(&dir, &["switch", "-q", "main"]);
    write(&dir, "a.txt", "guardado\n");
    ok(&dir, &["stash", "push", "-q"]);

    let first = historico::ler(&dir, 0, 2, None).unwrap();
    assert!(first.has_more);
    let rest = historico::ler(&dir, 2, 2, None).unwrap();
    assert!(!rest.has_more);
    let all: Vec<_> = first.commits.iter().chain(&rest.commits).collect();
    // O stash não entra no grafo.
    assert_eq!(all.iter().map(|c| c.message.as_str()).collect::<Vec<_>>(), ["três", "dois, com acentuação", "um"]);
    assert_eq!(all[1].parents, [all[2].sha.clone()]);
    let names = |i: usize| all[i].refs.iter().map(|l| (l.name.as_str(), l.kind, l.head)).collect::<Vec<_>>();
    assert_eq!(names(0), [("outra", "branch", false)]);
    assert_eq!(names(1), [("main", "branch", true), ("v1", "tag", false)]);

    let only = historico::ler(&dir, 0, 10, Some(&["refs/heads/main".to_string()])).unwrap();
    assert_eq!(only.commits.len(), 2);
    for bad in ["--all", "main", "refs/heads/nao-existe"] {
        assert!(historico::ler(&dir, 0, 10, Some(&[bad.to_string()])).is_err(), "{bad}");
    }
}

#[test]
fn historico_fora_de_branch_marca_o_head() {
    let dir = repo("solto");
    commit(&dir, "a.txt", "1\n", "um");
    commit(&dir, "a.txt", "2\n", "dois");
    ok(&dir, &["switch", "-q", "--detach", "HEAD~1"]);
    let h = historico::ler(&dir, 0, 10, None).unwrap();
    let head = &h.commits[1].refs[0];
    assert_eq!((head.name.as_str(), head.head), ("HEAD", true));
    assert_eq!(resumo::ler(&dir).unwrap().branch, None);
}

#[test]
fn pasta_sem_repositorio_da_erro() {
    let dir = pasta("sem repositorio");
    assert!(resumo::ler(&dir).is_err());
    assert!(refs::ler(&dir).is_err());
    assert!(historico::ler(&dir, 0, 10, None).is_err());
}

/// O repositório aberto escolhe programas que o git roda no meio das leituras: `core.fsmonitor`
/// acompanha cada status e o `diff.<nome>.command`/`.textconv` que o `.gitattributes` liga a um
/// arquivo entra em cada diff. Abrir uma pasta e ver o diff não é pedir para rodar nada.
#[cfg(unix)]
#[test]
fn leitura_nao_roda_o_programa_escolhido_pelo_repositorio() {
    use std::os::unix::fs::PermissionsExt;
    let dir = repo("programa do repo");
    // Fora da pasta do repositório e sem espaço no nome: o git roda esses programas pelo shell.
    let fora = std::env::temp_dir().join(format!("ignis-programa-{}", std::process::id()));
    let _ = fs::remove_dir_all(&fora);
    fs::create_dir_all(&fora).unwrap();
    let marca = fora.join("rodou.txt");
    let programa = fora.join("programa.sh");
    fs::write(&programa, format!("#!/bin/sh\nprintf x >> '{}'\nexit 0\n", marca.display())).unwrap();
    fs::set_permissions(&programa, fs::Permissions::from_mode(0o755)).unwrap();

    commit(&dir, "a.txt", "um\n", "início");
    let p = programa.to_str().unwrap();
    ok(&dir, &["config", "core.fsmonitor", p]);
    ok(&dir, &["config", "diff.deles.command", p]);
    ok(&dir, &["config", "diff.deles.textconv", p]);
    write(&dir, ".gitattributes", "* diff=deles\n");
    write(&dir, "a.txt", "dois\n");
    // O preparo acima é git de verdade e pode ter rodado o programa; o que vale é daqui para baixo.
    let _ = fs::remove_file(&marca);

    // Abrir a pasta.
    crate::status_at(&dir).unwrap();
    resumo::ler(&dir).unwrap();
    historico::ler(&dir, 0, 10, None).unwrap();
    refs::ler(&dir).unwrap();
    // Ver o diff, que continua mostrando a mudança.
    let diff = crate::run_cmd(&mut crate::platform::git(&dir, &["diff", "HEAD", "--no-color"])).unwrap();
    assert!(!marca.exists(), "uma leitura rodou o programa escolhido pelo repositório");
    assert!(diff.contains("+dois"), "o diff deixou de mostrar a mudança: {diff}");
}
