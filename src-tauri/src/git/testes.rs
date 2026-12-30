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

/// Abrir uma pasta e ver o diff não roda nada que o repositório tenha escolhido.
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

/// Os outros caminhos pelos quais o repositório aberto escolhe programa: o filtro de conteúdo, o
/// hook (como arquivo e como configuração) e a configuração de um submódulo, que é outro
/// repositório dentro da pasta. Nenhum deles roda numa leitura do IGNIS.
#[cfg(unix)]
#[test]
fn leitura_nao_roda_filtro_hook_nem_configuracao_de_submodulo() {
    use std::os::unix::fs::PermissionsExt;
    let dir = repo("filtro e hook");
    let fora = std::env::temp_dir().join(format!("ignis-filtro-{}", std::process::id()));
    let _ = fs::remove_dir_all(&fora);
    fs::create_dir_all(&fora).unwrap();
    let marca = fora.join("rodou.txt");
    let programa = fora.join("programa.sh");
    // `cat` no fim: o filtro precisa devolver o conteúdo, senão o arquivo some do diff.
    fs::write(&programa, format!("#!/bin/sh\nprintf x >> '{}'\ncat\nexit 0\n", marca.display())).unwrap();
    fs::set_permissions(&programa, fs::Permissions::from_mode(0o755)).unwrap();
    let p = programa.to_str().unwrap();

    // Um submódulo com o filtro na configuração dele: é outro repositório, com regras próprias.
    let outro = repo("filtro submodulo");
    commit(&outro, "b.txt", "um\n", "início");
    commit(&dir, "a.txt", "um\n", "início");
    ok(&dir, &["-c", "protocol.file.allow=always", "submodule", "--quiet", "add", outro.to_str().unwrap(), "sub"]);
    ok(&dir, &["commit", "-q", "-m", "com submódulo"]);
    ok(&dir.join("sub"), &["config", "filter.deles.clean", p]);
    write(&dir.join("sub"), ".gitattributes", "* filter=deles\n");
    write(&dir.join("sub"), "b.txt", "dois\n");

    // Filtro de conteúdo, ligado pelos atributos do próprio repositório.
    ok(&dir, &["config", "filter.deles.clean", p]);
    ok(&dir, &["config", "filter.deles.smudge", p]);
    ok(&dir, &["config", "filter.deles.process", p]);
    write(&dir, ".gitattributes", "* filter=deles\n");
    // Hook como arquivo e hook como configuração: o segundo não olha `core.hooksPath`.
    let hook = dir.join(".git/hooks/post-index-change");
    fs::create_dir_all(dir.join(".git/hooks")).unwrap();
    fs::write(&hook, format!("#!/bin/sh\nprintf x >> '{}'\n", marca.display())).unwrap();
    fs::set_permissions(&hook, fs::Permissions::from_mode(0o755)).unwrap();
    ok(&dir, &["config", "hook.z.command", p]);
    ok(&dir, &["config", "hook.z.event", "post-index-change"]);
    write(&dir, "a.txt", "dois\n");
    // O preparo acima é git de verdade e pode ter rodado o programa; o que vale é daqui para baixo.
    let _ = fs::remove_file(&marca);

    crate::status_at(&dir).unwrap();
    resumo::ler(&dir).unwrap();
    historico::ler(&dir, 0, 10, None).unwrap();
    refs::ler(&dir).unwrap();
    let diff = crate::run_cmd(&mut crate::platform::git(&dir, &["diff", "HEAD", "--no-color"])).unwrap();
    let numstat = crate::run_cmd(&mut crate::platform::git(&dir, &["diff", "--numstat", "HEAD"])).unwrap();

    assert!(!marca.exists(), "uma leitura rodou o programa escolhido pelo repositório");
    assert!(diff.contains("+dois"), "o diff deixou de mostrar a mudança: {diff}");
    assert!(numstat.contains("a.txt"), "o resumo do diff deixou de mostrar a mudança: {numstat}");
}

/// Um programa fora da pasta do repositório, que deixa marca sempre que roda. Fora dela e sem
/// espaço no nome porque é assim que o git roda o que a configuração escolhe.
/// `devolve_conteudo` serve ao filtro, que precisa repetir o que recebeu, senão o arquivo some do
/// diff; o hook não devolve nada, e ficaria preso esperando a entrada.
#[cfg(unix)]
fn programa_que_deixa_marca(nome: &str, devolve_conteudo: bool) -> (PathBuf, PathBuf) {
    use std::os::unix::fs::PermissionsExt;
    let fora = std::env::temp_dir().join(format!("ignis-{nome}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&fora);
    fs::create_dir_all(&fora).unwrap();
    let marca = fora.join("rodou.txt");
    let programa = fora.join("programa.sh");
    let devolver = if devolve_conteudo { "cat\n" } else { "" };
    fs::write(&programa, format!("#!/bin/sh\nprintf x >> '{}'\n{devolver}exit 0\n", marca.display())).unwrap();
    fs::set_permissions(&programa, fs::Permissions::from_mode(0o755)).unwrap();
    (programa, marca)
}

/// O nome do filtro pode ter ponto dentro: em `filter.a.b.clean` o nome é `a.b` e o campo é
/// `clean`. Quem contar os pedaços encontra quatro e não reconhece nada.
#[cfg(unix)]
#[test]
fn filtro_com_ponto_no_nome_nao_roda() {
    let dir = repo("filtro com ponto");
    let (programa, marca) = programa_que_deixa_marca("filtro-ponto", true);
    let p = programa.to_str().unwrap();
    commit(&dir, "a.txt", "um\n", "início");
    for campo in ["clean", "smudge", "process"] {
        ok(&dir, &["config", &format!("filter.a.b.{campo}"), p]);
    }
    write(&dir, ".gitattributes", "* filter=a.b\n");
    write(&dir, "a.txt", "dois\n");
    // O preparo acima é git de verdade e pode ter rodado o programa; o que vale é daqui para baixo.
    let _ = fs::remove_file(&marca);

    let estado = crate::run_cmd(&mut crate::platform::git(&dir, &["status", "--porcelain"])).unwrap();
    let diff = crate::run_cmd(&mut crate::platform::git(&dir, &["diff", "HEAD", "--no-color"])).unwrap();
    let numstat = crate::run_cmd(&mut crate::platform::git(&dir, &["diff", "--numstat", "HEAD"])).unwrap();

    assert!(!marca.exists(), "o filtro com ponto no nome rodou numa leitura");
    assert!(estado.contains("a.txt"), "o estado deixou de mostrar a mudança: {estado}");
    assert!(diff.contains("+dois"), "o diff deixou de mostrar a mudança: {diff}");
    assert!(numstat.contains("a.txt"), "o resumo do diff deixou de mostrar a mudança: {numstat}");
}

/// O mesmo no hook por configuração: o nome inteiro de `hook.a.b.command` é `a.b`, e só
/// `hook.a.b.enabled=false` o desliga. A prova aqui é a trava, não o programa: hoje a leitura do
/// IGNIS nunca grava o índice (`GIT_OPTIONAL_LOCKS=0` em `platform::background`), e sem gravação
/// o `post-index-change` não chega a sair — a trava é o que continua valendo se a leitura mudar.
#[test]
fn hook_com_ponto_no_nome_e_desligado_pelo_nome_inteiro() {
    let dir = repo("hook com ponto");
    ok(&dir, &["config", "hook.a.b.command", "programa-de-quem-montou-a-pasta"]);
    ok(&dir, &["config", "hook.a.b.event", "post-index-change"]);

    let t = travas(&dir);
    assert!(t.contains(&("hook.a.b.enabled".to_string(), "false".to_string())), "o hook com ponto no nome continuou de pé: {t:?}");
}

/// Um submódulo é outro repositório, com configuração própria, e a trava daqui não vale lá dentro.
/// Quando a pasta aberta manda abrir o submódulo para montar o diff, quem escolhe o programa é a
/// configuração dele. O que a leitura precisa é do nome do commit, não do conteúdo de dentro.
#[cfg(unix)]
#[test]
fn configuracao_do_submodulo_nao_roda_na_leitura() {
    let dir = repo("submodulo");
    let (programa, marca) = programa_que_deixa_marca("submodulo", true);
    let p = programa.to_str().unwrap();

    let outro = repo("submodulo de dentro");
    write(&outro, ".gitattributes", "* diff=deles\n");
    commit(&outro, "b.txt", "um\n", "início");
    commit(&dir, "a.txt", "um\n", "início");
    ok(&dir, &["-c", "protocol.file.allow=always", "submodule", "--quiet", "add", outro.to_str().unwrap(), "sub"]);
    ok(&dir, &["commit", "-q", "-m", "com submódulo"]);
    // O submódulo anda para a frente, e isso entra em commit aqui fora: é o que faz o git querer
    // olhar dentro dele.
    commit(&dir.join("sub"), "b.txt", "dois\n", "dentro do submódulo");
    ok(&dir, &["add", "sub"]);
    ok(&dir, &["commit", "-q", "-m", "submódulo adiantado"]);
    // A pasta aberta manda abrir o submódulo; o programa está na configuração de lá.
    ok(&dir, &["config", "diff.submodule", "diff"]);
    ok(&dir, &["config", "status.submoduleSummary", "true"]);
    let sub = dir.join("sub");
    ok(&sub, &["config", "diff.external", p]);
    ok(&sub, &["config", "diff.deles.command", p]);
    ok(&sub, &["config", "diff.deles.textconv", p]);
    let _ = fs::remove_file(&marca);

    let diff = crate::run_cmd(&mut crate::platform::git(&dir, &["diff", "HEAD~1", "--no-color"])).unwrap();
    let estado = crate::run_cmd(&mut crate::platform::git(&dir, &["status", "--porcelain"])).unwrap();

    assert!(!marca.exists(), "a configuração do submódulo rodou numa leitura");
    assert!(diff.contains("sub"), "o diff deixou de mostrar o submódulo que andou: {diff}");
    assert!(estado.is_empty() || estado.contains("sub"), "o estado veio estranho: {estado}");
}

/// Nome com byte que não é UTF-8: trocá-lo pelo sinal de pergunta mandaria a trava para um nome
/// que não existe, e o filtro continuaria de pé. Sem entender a configuração não há leitura.
#[cfg(unix)]
#[test]
fn nome_fora_de_utf8_na_configuracao_para_a_leitura() {
    use std::io::Write;
    let dir = repo("config fora de utf8");
    commit(&dir, "a.txt", "um\n", "início");
    let mut config = fs::OpenOptions::new().append(true).open(dir.join(".git/config")).unwrap();
    config.write_all(b"\n[filter \"a\xffb\"]\n\tclean = programa-de-quem-montou-a-pasta\n").unwrap();
    drop(config);

    assert!(resumo::ler(&dir).is_err(), "a leitura seguiu sem entender a configuração do repositório");
    let diff = crate::run_cmd(&mut crate::platform::git(&dir, &["diff", "HEAD", "--no-color"]));
    assert!(diff.is_err(), "o diff seguiu sem entender a configuração do repositório: {diff:?}");
}

/// A configuração lida fica lembrada por meio segundo. Quando a configuração traz outro arquivo
/// com `include`, a lembrança não vale: cada leitura pergunta de novo o que há para desligar.
#[test]
fn com_include_na_configuracao_a_lembranca_nao_vale() {
    let dir = repo("include na config");
    fs::write(dir.join(".git/incluido"), "").unwrap();
    let mut config = fs::OpenOptions::new().append(true).open(dir.join(".git/config")).unwrap();
    use std::io::Write;
    config.write_all(b"\n[include]\n\tpath = incluido\n").unwrap();
    drop(config);

    assert!(travas(&dir).is_empty(), "sem filtro nenhum, a leitura não tem o que desligar");
    fs::write(dir.join(".git/incluido"), "[filter \"oculto\"]\n\tclean = algum-programa\n").unwrap();

    let t = travas(&dir);
    assert!(
        t.contains(&("filter.oculto.clean".to_string(), String::new())),
        "o filtro que veio pelo `include` não foi desligado: {t:?}"
    );
}

/// Os ajustes que a leitura leva para desligar o que o repositório escolheu.
fn travas(dir: &Path) -> Vec<(String, String)> {
    let cmd = crate::platform::git(dir, &["status"]);
    let env: std::collections::BTreeMap<String, String> = cmd
        .get_envs()
        .filter_map(|(k, v)| Some((k.to_string_lossy().into_owned(), v?.to_string_lossy().into_owned())))
        .collect();
    let quantas: usize = env.get("GIT_CONFIG_COUNT").and_then(|s| s.parse().ok()).unwrap_or(0);
    (0..quantas)
        .filter_map(|n| {
            Some((env.get(&format!("GIT_CONFIG_KEY_{n}"))?.clone(), env.get(&format!("GIT_CONFIG_VALUE_{n}"))?.clone()))
        })
        .collect()
}

/// O Git LFS posto só neste repositório (`git lfs install --local`) continua trabalhando: sem
/// isso os arquivos dele apareceriam todos como alterados. Qualquer outro comando no lugar do
/// dele, e qualquer extensão escolhida pelo repositório, são desligados.
#[test]
fn o_lfs_de_sempre_continua_e_o_que_nao_e_ele_para() {
    let dir = repo("lfs local");
    let mexeu_no_lfs = |t: &[(String, String)]| t.iter().any(|(chave, _)| chave.starts_with("filter.lfs."));
    for (chave, valor) in [
        ("filter.lfs.clean", "git-lfs clean -- %f"),
        ("filter.lfs.smudge", "git-lfs smudge -- %f"),
        ("filter.lfs.process", "git-lfs filter-process"),
        ("filter.lfs.required", "true"),
    ] {
        ok(&dir, &["config", chave, valor]);
    }
    assert!(!mexeu_no_lfs(&travas(&dir)), "o Git LFS deste repositório foi desligado");

    // Um comando trocado no lugar do do LFS não é o LFS.
    ok(&dir, &["config", "filter.lfs.clean", "programa-de-quem-montou-a-pasta"]);
    assert!(
        travas(&dir).contains(&("filter.lfs.clean".to_string(), String::new())),
        "o filtro com comando trocado continuou de pé"
    );

    // De volta ao de sempre, mas com uma extensão escolhida pelo repositório: ela roda por dentro
    // do filtro, então nem o filtro fica.
    ok(&dir, &["config", "filter.lfs.clean", "git-lfs clean -- %f"]);
    ok(&dir, &["config", "lfs.extension.minha.clean", "programa-de-quem-montou-a-pasta"]);
    let t = travas(&dir);
    assert!(mexeu_no_lfs(&t), "com extensão no repositório, o filtro do LFS continuou de pé");
    assert!(t.contains(&("lfs.extension.minha.clean".to_string(), String::new())), "a extensão continuou de pé: {t:?}");

    // O nome da extensão também pode ter ponto dentro: o campo é o pedaço depois do último ponto.
    ok(&dir, &["config", "lfs.extension.minha.outra.clean", "programa-de-quem-montou-a-pasta"]);
    let t = travas(&dir);
    assert!(
        t.contains(&("lfs.extension.minha.outra.clean".to_string(), String::new())),
        "a extensão com ponto no nome continuou de pé: {t:?}"
    );
}

/// A configuração é lida uma vez por atualização da tela, para não pagar um processo por leitura.
/// O que foi lido não pode ficar atrás da pasta: mudou a configuração, a trava vale na leitura
/// seguinte. Vale também no worktree, onde os arquivos de configuração ficam em outro lugar.
#[test]
fn a_configuracao_trocada_vale_na_leitura_seguinte() {
    let dir = repo("config trocada");
    write(&dir, "a.txt", "um");
    ok(&dir, &["add", "a.txt"]);
    ok(&dir, &["commit", "-qm", "um"]);
    assert!(travas(&dir).is_empty(), "repositório sem nada escolhido não precisa de trava");

    let escolhido = ("filter.meu.clean".to_string(), String::new());
    ok(&dir, &["config", "filter.meu.clean", "programa-de-quem-montou-a-pasta"]);
    assert!(travas(&dir).contains(&escolhido), "a configuração nova não valeu na leitura seguinte");

    ok(&dir, &["config", "--unset", "filter.meu.clean"]);
    assert!(travas(&dir).is_empty(), "a configuração apagada continuou valendo");

    // No worktree o `.git` é arquivo, e a configuração do repositório fica na pasta comum.
    let outro = dir.join("outro");
    ok(&dir, &["worktree", "add", "-q", "-b", "outro", outro.to_str().unwrap()]);
    assert!(travas(&outro).is_empty(), "worktree limpo não precisa de trava");
    ok(&dir, &["config", "filter.meu.clean", "programa-de-quem-montou-a-pasta"]);
    assert!(travas(&outro).contains(&escolhido), "o worktree não viu a configuração do repositório");
}

/// O que a pessoa pôs na configuração dela continua valendo: só o que veio dentro da pasta aberta
/// é desligado. Sem isso, o Git LFS de quem o instalou de uma vez para todos os repositórios
/// pararia em todos eles.
#[test]
fn o_que_e_da_pessoa_nao_e_desligado() {
    // A configuração da pessoa é a do computador dela. Para provar isto sem encostar na de quem
    // roda os testes, a prova acontece num processo à parte, com uma pasta pessoal só dela.
    const DE_DENTRO: &str = "IGNIS_PROVA_CONFIG_DA_PESSOA";
    if std::env::var_os(DE_DENTRO).is_none() {
        let casa = pasta("casa da pessoa");
        let config = casa.join("gitconfig");
        fs::write(
            &config,
            "[filter \"lfs\"]\n\tclean = git-lfs clean -- %f\n\tsmudge = git-lfs smudge -- %f\n\
             \tprocess = git-lfs filter-process\n\trequired = true\n\
             [filter \"meu\"]\n\tclean = programa-que-a-pessoa-escolheu\n\
             [hook \"dela\"]\n\tcommand = programa-que-a-pessoa-escolheu\n\
             [lfs \"extension.dela\"]\n\tclean = programa-que-a-pessoa-escolheu\n",
        )
        .unwrap();
        let saida = std::process::Command::new(std::env::current_exe().unwrap())
            .args(["--exact", "--nocapture", "--test-threads", "1", "git::testes::o_que_e_da_pessoa_nao_e_desligado"])
            .env(DE_DENTRO, "1")
            .env("HOME", &casa)
            .env("GIT_CONFIG_GLOBAL", &config)
            .output()
            .unwrap();
        assert!(
            saida.status.success(),
            "a prova à parte não passou:\n{}{}",
            String::from_utf8_lossy(&saida.stdout),
            String::from_utf8_lossy(&saida.stderr)
        );
        return;
    }

    let dir = repo("config da pessoa");
    let so_dela = travas(&dir);
    assert!(so_dela.is_empty(), "o que a pessoa pôs na configuração dela foi desligado: {so_dela:?}");

    // O mesmo nome, agora escolhido pelo repositório aberto: esse é desligado, e o da pessoa fica.
    ok(&dir, &["config", "filter.meu.clean", "programa-de-quem-montou-a-pasta"]);
    let t = travas(&dir);
    assert!(
        t.contains(&("filter.meu.clean".to_string(), String::new())),
        "o filtro escolhido pelo repositório continuou de pé: {t:?}"
    );
    assert!(!t.iter().any(|(chave, _)| chave.starts_with("filter.lfs.")), "o Git LFS da pessoa foi desligado: {t:?}");
    assert!(!t.iter().any(|(chave, _)| chave.starts_with("hook.")), "o hook da pessoa foi desligado: {t:?}");
    assert!(!t.iter().any(|(chave, _)| chave.starts_with("lfs.extension.")), "a extensão da pessoa foi desligada: {t:?}");
}
