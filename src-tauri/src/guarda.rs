//! A guarda do Git: o Claude Code dos bots chama o próprio IGNIS (`ignis guarda <acesso>`) antes de cada comando,
//! e ele recusa o que o bot não pode fazer no repositório. As regras de permissão do Claude Code só comparam o
//! começo do texto: `git -C pasta push` ou `git push origin +main` passavam por elas.
//! Não é uma parede: um programa que o bot escreva e rode não aparece aqui.

use std::io::Read;

/// Código de saída que barra o comando; o motivo vai pela saída de erro, e o bot o lê.
const BARRAR: i32 = 2;

const SEM_ENVIO: &str = "Bloqueado pelo IGNIS: este bot não faz commit, push nem PR. Deixe pronto e diga o que falta o usuário fazer.";
const SEM_REESCREVER: &str = "Bloqueado pelo IGNIS: um bot não força push nem apaga branch no servidor. Diga ao usuário o que é preciso e por quê.";

/// Só procuram ou mostram texto: citar um comando não é rodá-lo.
const SO_MOSTRAM: &[&str] = &["grep", "egrep", "fgrep", "rg", "ag", "cat", "head", "tail", "less", "wc", "ls", "echo", "printf", "select-string", "get-content", "write-output"];
/// Rodam outro comando, escrito nos argumentos ou entre aspas.
const RODAM_OUTRO: &[&str] = &[
    "sh", "bash", "zsh", "dash", "ksh", "fish", "eval", "exec", "command", "builtin", "env", "sudo", "doas", "time", "timeout", "nice", "nohup", "stdbuf", "xargs", "find", "watch", "caffeinate", "script", "parallel", "then", "do",
    "else", "if", "while", "until", "!", "{", "python", "python3", "py", "node", "deno", "bun", "ruby", "perl", "php", "npx", "powershell", "pwsh", "cmd", "start", "start-process", "invoke-expression", "iex", "&", "wsl",
];
/// O que desliga as travas do Git de quem não pode enviar código.
const DESLIGAM: &[&str] = &["--no-verify", "hookspath", "git_config", "gpgsign", "gpg-sign", "gpg.", "pushinsteadof", "pushurl", "travas.git", "include.path"];
/// Opções do `git` que levam o próximo argumento junto.
const COM_VALOR: &[&str] = &["-c", "-C", "--git-dir", "--work-tree", "--namespace", "--exec-path", "--super-prefix", "--config-env"];
/// Subcomandos do Git que só olham o repositório: ali um nome de arquivo ou um texto procurado é só isso.
const SO_LEEM: &[&str] = &[
    "status", "log", "diff", "show", "grep", "blame", "annotate", "shortlog", "describe", "reflog", "whatchanged", "ls-files", "ls-tree", "cat-file", "rev-parse", "rev-list", "diff-tree", "diff-files", "range-diff", "difftool",
    "name-rev", "count-objects", "version", "help",
];

/// O texto de um `$(...)` ou de uma crase, até onde ele fecha.
fn trecho_de_dentro(letras: &mut std::iter::Peekable<std::str::Chars>, abre: char) -> String {
    if abre == '`' {
        return letras.by_ref().take_while(|c| *c != '`').collect();
    }
    letras.next();
    let mut abertos = 1;
    let fecha = |c: &char| {
        abertos += i32::from(*c == '(') - i32::from(*c == ')');
        abertos > 0
    };
    letras.by_ref().take_while(fecha).collect()
}

/// A palavra que fecha um heredoc, lida logo depois do `<<`, sem as aspas.
fn marca_do_heredoc(letras: &mut std::iter::Peekable<std::str::Chars>) -> String {
    while letras.next_if(|c| matches!(c, '-' | ' ' | '\t')).is_some() {}
    let mut marca = String::new();
    while let Some(c) = letras.next_if(|c| !c.is_whitespace() && !";|&()<>".contains(*c)) {
        if !matches!(c, '\'' | '"' | '\\') {
            marca.push(c);
        }
    }
    marca
}

/// Os comandos que podem sair do texto de um heredoc. Cada linha é lida sozinha: um apóstrofo no texto não abre
/// aspas para o que vem depois dele. O texto conta como comando porque um shell pode estar lendo dali.
fn no_heredoc(letras: &mut std::iter::Peekable<std::str::Chars>, marca: &str) -> Vec<Vec<String>> {
    let mut texto = String::new();
    while letras.peek().is_some() {
        let linha: String = letras.by_ref().take_while(|c| *c != '\n').collect();
        if linha.trim() == marca {
            break;
        }
        texto.push_str(&linha);
        texto.push('\n');
    }
    let texto = texto.replace("\\\n", "");
    let mut todos: Vec<_> = texto.lines().flat_map(comandos).collect();
    // `$(...)` e crase rodam também depois de um `#` ou de um apóstrofo.
    let mut dentro = texto.chars().peekable();
    while let Some(c) = dentro.next() {
        if c == '`' || (c == '$' && dentro.peek() == Some(&'(')) {
            todos.extend(comandos(&trecho_de_dentro(&mut dentro, c)));
        }
    }
    todos
}

/// Separa a linha em comandos e cada um em palavras, com as aspas resolvidas.
fn comandos(linha: &str) -> Vec<Vec<String>> {
    let (mut todos, mut atual, mut palavra, mut tem) = (Vec::new(), Vec::new(), String::new(), false);
    let mut aspas: Option<char> = None;
    // A última letra da palavra é um `>` ou `<` escrito solto, e não um que veio de dentro de aspas.
    let mut seta = false;
    // Os heredocs abertos nesta linha: o texto deles começa na seguinte.
    let mut marcas: Vec<String> = Vec::new();
    let mut letras = linha.chars().peekable();
    while let Some(c) = letras.next() {
        let antes = std::mem::take(&mut seta);
        // Um comando dentro do outro, `$(...)` ou crase, roda mesmo entre aspas duplas.
        if aspas != Some('\'') && (c == '`' || (c == '$' && letras.peek() == Some(&'('))) {
            todos.extend(comandos(&trecho_de_dentro(&mut letras, c)));
            // O que ele devolve não se sabe daqui: fica marcado no lugar.
            palavra.push('$');
            continue;
        }
        match aspas {
            Some(q) if c == q => aspas = None,
            Some('"') if c == '\\' && matches!(letras.peek(), Some('"' | '\\' | '$' | '`')) => palavra.extend(letras.next()),
            Some(_) => palavra.push(c),
            None if c == '"' || c == '\'' => (aspas, tem) = (Some(c), true),
            None if c == '\\' => match letras.next() {
                Some('\n') | None => {}
                // No Windows a barra também separa pastas: `C:\Git\git.exe`.
                Some(n) if n.is_alphanumeric() && cfg!(windows) => palavra.extend(['\\', n]),
                Some(n) => palavra.push(n),
            },
            None if c.is_whitespace() && c != '\n' => {
                if tem || !palavra.is_empty() {
                    atual.push(std::mem::take(&mut palavra));
                    tem = false;
                }
            }
            None if c == '<' && letras.next_if_eq(&'<').is_some() => {
                palavra.push_str("<<");
                // `<<<` é um texto na própria linha, não um heredoc.
                if letras.next_if_eq(&'<').is_some() {
                    palavra.push('<');
                } else {
                    let marca = marca_do_heredoc(&mut letras);
                    palavra.push_str(&marca);
                    marcas.push(marca);
                }
            }
            // `2>&1` é um redirecionamento, não dois comandos. `">"&` é: a seta veio de dentro das aspas.
            None if c == '&' && antes && palavra.ends_with(['>', '<']) => palavra.push(c),
            // Comentário no começo de uma palavra: o resto da linha não é comando. Dentro
            // de uma expansão `${...}` o `#` é texto, e pular até o fim esconderia o comando seguinte.
            None if c == '#' && !tem && palavra.is_empty() && !atual.iter().any(|p: &String| p.matches("${").count() > p.matches('}').count()) => {
                while letras.next_if(|n| *n != '\n').is_some() {}
            }
            None if matches!(c, '\n' | ';' | '|' | '&' | '(' | ')') => {
                if tem || !palavra.is_empty() {
                    atual.push(std::mem::take(&mut palavra));
                    tem = false;
                }
                todos.push(std::mem::take(&mut atual));
                if c == '\n' {
                    for marca in std::mem::take(&mut marcas) {
                        todos.extend(no_heredoc(&mut letras, &marca));
                    }
                }
            }
            None => {
                seta = matches!(c, '>' | '<');
                palavra.push(c);
            }
        }
    }
    if tem || !palavra.is_empty() {
        atual.push(palavra);
    }
    todos.push(atual);
    todos.retain(|c| !c.is_empty());
    todos
}

/// O nome do programa, sem a pasta e sem a extensão do Windows.
fn programa(palavra: &str) -> String {
    let nome = palavra.rsplit(['/', '\\']).next().unwrap_or_default().to_lowercase();
    [".exe", ".cmd", ".bat"].iter().find_map(|fim| nome.strip_suffix(fim)).unwrap_or(&nome).to_string()
}

/// `NOME=valor` antes do comando.
fn atribuicao(palavra: &str) -> bool {
    palavra.split_once('=').is_some_and(|(n, _)| !n.is_empty() && n.chars().all(|c| c.is_ascii_alphanumeric() || c == '_'))
}

/// Um redirecionamento antes do nome do programa: `>/dev/null git push -f`, `2>&1 git push -f`.
/// Devolve se o arquivo vem junto na mesma palavra; quando não vem, ele é a palavra seguinte.
fn redirecionamento(palavra: &str) -> Option<bool> {
    let resto = palavra.trim_start_matches(|c: char| c.is_ascii_digit());
    let resto = resto.strip_prefix(['>', '<'])?;
    let resto = resto.strip_prefix('>').unwrap_or(resto);
    let resto = resto.strip_prefix('&').unwrap_or(resto);
    Some(!resto.is_empty())
}

/// Onde começa o nome do programa, pulando `NOME=valor` e redirecionamentos, e se havia algum ajuste.
fn inicio(palavras: &[String]) -> (usize, bool) {
    let (mut i, mut ajuste) = (0, false);
    while let Some(palavra) = palavras.get(i) {
        if atribuicao(palavra) {
            (i, ajuste) = (i + 1, true);
        } else if let Some(junto) = redirecionamento(palavra) {
            i += if junto { 1 } else { 2 };
        } else {
            break;
        }
    }
    (i, ajuste)
}

/// O que há de errado num comando do Git. `args` vem depois da palavra `git`.
fn no_git(args: &[String], pode_enviar: bool) -> Option<&'static str> {
    let mut i = 0;
    let mut ajustes = Vec::new();
    while i < args.len() && args[i].starts_with('-') {
        if COM_VALOR.contains(&args[i].as_str()) {
            i += 1;
        }
        ajustes.push(args.get(i).map(|a| a.to_lowercase()).unwrap_or_default());
        i += 1;
    }
    let sub = args.get(i).map(String::as_str).unwrap_or_default();
    let resto = args.get(i + 1..).unwrap_or_default();
    // Um ajuste pode esconder o push num apelido ou deixar o push normal forçado.
    if sub == "config" {
        ajustes.push(resto.join(" ").to_lowercase());
    }
    let escondido = ajustes.iter().any(|a| {
        (a.contains("alias.") && ["push", "commit", "!"].iter().any(|p| a.contains(p))) || (a.contains("remote.") && [".push", ".mirror"].iter().any(|p| a.contains(p)) && !a.contains(".pushurl"))
    });
    if !pode_enviar {
        if escondido || matches!(sub, "commit" | "push" | "send-pack" | "http-push" | "commit-tree" | "update-ref") {
            return Some(SEM_ENVIO);
        }
        let curta = |letra: char| resto.iter().any(|a| a.starts_with('-') && !a.starts_with("--") && a.contains(letra));
        let longa = |nome: &str| resto.iter().any(|a| a.starts_with(nome));
        if (sub == "difftool" && (curta('x') || longa("--ext"))) || (sub == "grep" && (curta('O') || longa("--op"))) {
            return Some(SEM_ENVIO);
        }
        // Nem todo uso de um subcomando que só lê é só leitura: `difftool` roda outro programa, e `--output`,
        // `--open-files-in-pager`, `--extcmd` e o `-O` do `git grep` escrevem arquivo ou chamam um comando.
        let age = sub == "difftool"
            || resto.iter().any(|a| ["--ou", "--op", "--ext"].iter().any(|o| a.starts_with(o)) || (a.starts_with('-') && !a.starts_with("--") && a.contains('O')));
        // O que desliga as travas vem num ajuste antes do subcomando ou no `git config`. Num subcomando que
        // só lê, a mesma palavra é o texto procurado (`git log -S hooksPath`) ou o arquivo (`git diff -- src/gpg.rs`).
        let onde = if SO_LEEM.contains(&sub) && !age { ajustes.join(" ") } else { args.join(" ") }.to_lowercase();
        return DESLIGAM.iter().any(|d| onde.contains(d)).then_some(SEM_ENVIO);
    }
    if escondido {
        return Some(SEM_REESCREVER);
    }
    if !matches!(sub, "push" | "send-pack" | "http-push") {
        return None;
    }
    let mut pular = false;
    let ruim = resto.iter().any(|a| {
        if std::mem::take(&mut pular) {
            return false;
        }
        if let Some(longa) = a.strip_prefix("--") {
            // O Git aceita a opção pela metade: `--forc`, `--del`.
            let nome = longa.split('=').next().unwrap_or_default();
            pular = matches!(nome, "push-option" | "receive-pack" | "exec" | "repo") && !longa.contains('=');
            return nome.starts_with("force") || (nome.len() >= 2 && ["force", "delete", "mirror", "prune"].iter().any(|o| o.starts_with(nome)));
        }
        if let Some(curtas) = a.strip_prefix('-') {
            // `-o valor`: o resto da palavra já é o valor.
            let antes = curtas.split('o').next().unwrap_or_default();
            pular = curtas.ends_with('o') && antes.len() + 1 == curtas.len();
            return antes.contains(['f', 'd']);
        }
        a.starts_with('+') || (a.starts_with(':') && a.len() > 1)
    });
    ruim.then_some(SEM_REESCREVER)
}

/// Apagar ou forçar uma branch pela API do GitHub, ou pelos atalhos do `gh` que fazem o mesmo.
fn no_gh(args: &[String]) -> bool {
    let tudo = args.join(" ").to_lowercase();
    // Opções que levam um valor, colado (`-Ro/r`, `--repo=o/r`) ou na palavra seguinte. O valor não é
    // subcomando e não pode ser lido como opção: um título como `-WIP removed` não é um `-d`.
    const COM_VALOR_GH: &[&str] = &["-R", "--repo", "-b", "--body", "-t", "--title", "--subject", "-F", "--body-file", "-A", "--author-email"];
    let (mut limpos, mut pular) = (Vec::new(), false);
    for a in args.iter().map(String::as_str) {
        if std::mem::take(&mut pular) {
            continue;
        }
        let junto = COM_VALOR_GH.iter().any(|o| a.strip_prefix(o).is_some_and(|valor| valor.starts_with('=') || (o.len() == 2 && !valor.is_empty())));
        pular = COM_VALOR_GH.contains(&a);
        if !junto && !pular {
            limpos.push(a);
        }
    }
    let palavra = |n: usize| limpos.get(n).copied().unwrap_or_default();
    // O `gh` aceita a opção pela metade (`--del`) e as curtas juntas (`-dr`).
    let opcao = |curta: char, longa: &str| {
        limpos.iter().any(|a| match a.strip_prefix("--") {
            Some(nome) => !nome.is_empty() && longa.starts_with(nome.split('=').next().unwrap_or_default()),
            None => a.strip_prefix('-').is_some_and(|curtas| curtas.contains(curta)),
        })
    };
    (palavra(0) == "api" && tudo.contains("git/refs") && (tudo.contains("delete") || tudo.contains("force")))
        // Juntar o PR apagando a branch no servidor é apagar branch do mesmo jeito.
        || (palavra(0) == "pr" && palavra(1) == "merge" && opcao('d', "delete-branch"))
        // Sincronizar forçando reescreve o que já está no servidor.
        || (palavra(0) == "repo" && palavra(1) == "sync" && opcao('f', "force"))
}

/// `sem_isencao`: a linha tem um shell lendo da entrada, então nem `echo` nem `cat` são só texto.
fn no_comando(palavras: &[String], pode_enviar: bool, sem_isencao: bool) -> Option<&'static str> {
    let (comeco, ajuste) = inicio(palavras);
    let nome = programa(palavras.get(comeco).map(String::as_str).unwrap_or_default());
    if !ajuste && !sem_isencao && SO_MOSTRAM.contains(&nome.as_str()) {
        return None;
    }
    let args = &palavras[(comeco + 1).min(palavras.len())..];
    if !pode_enviar {
        // O nome do programa entra junto: o caminho dele também pode ser o arquivo de trava.
        let valores = palavras[comeco.min(palavras.len())..].join(" ").to_lowercase();
        // `env -i`, `env -u X` e `set VAR=` tiram as travas do ambiente. `set -e` e `set -euo pipefail`
        // só ligam opções do shell: não mexem em variável nenhuma. No `env`, qualquer opção mexe no
        // ambiente de quem ele chama (`-i`, `-u`, `--ignore-environment`, `-iv`), então nenhuma passa.
        let muda_ambiente = matches!(nome.as_str(), "unset" | "export" | "env" | "set")
            && (["git_", "gh_token", "github_token", "path="].iter().any(|t| valores.contains(t)) || (nome == "env" && args.iter().any(|a| a.starts_with('-'))));
        let soltas = valores.replace(['\'', '"', ';', '=', '{', '}', '(', ')'], " ");
        let soltas: Vec<&str> = soltas.split_whitespace().collect();
        let limpa_ambiente = soltas.windows(2).any(|p| (programa(p[0]) == "env" && p[1].starts_with('-') && p[1] != "--") || (p[0] == "exec" && p[1].starts_with('-') && p[1].contains('c')));
        if limpa_ambiente {
            return Some(SEM_ENVIO);
        }
        // O `git` é visto por `no_git`, e o shell com `-c` pelo texto que ele roda: ali estas palavras
        // podem ser o texto procurado ou o arquivo pedido. Nos demais, inclusive quem roda outro comando
        // (`sudo rm`, `find -delete`, `time`), a palavra é o arquivo ou a variável de verdade.
        let shell_c = ["sh", "bash", "zsh", "dash"].contains(&nome.as_str()) && args.iter().any(|a| a.starts_with('-') && a.ends_with('c'));
        let proprio = sem_isencao || (nome != "git" && !shell_c);
        // O `NOME=valor` escrito antes do programa vale para qualquer um deles.
        let antes = palavras[..comeco.min(palavras.len())].join(" ").to_lowercase();
        if muda_ambiente || matches!(nome.as_str(), "gh" | "az") || DESLIGAM.iter().any(|d| antes.contains(d)) || (proprio && DESLIGAM.iter().any(|d| valores.contains(d))) {
            return Some(SEM_ENVIO);
        }
    }
    match nome.as_str() {
        "git" => return no_git(args, pode_enviar),
        "gh" => return no_gh(args).then_some(SEM_REESCREVER),
        // Um número de versão no nome: `python3.12`.
        n if RODAM_OUTRO.contains(&n) || n.starts_with("python") => {}
        // Com um shell lendo da entrada, o que qualquer comando escreve pode virar comando.
        _ if sem_isencao => {}
        _ => return None,
    }
    // O outro comando pode estar inteiro entre aspas ou numa lista: `sh -c "git push"`, `['git', 'push']`.
    for p in args.iter().filter(|p| p.contains(char::is_whitespace)) {
        if let Some(motivo) = na_linha(p, pode_enviar) {
            return Some(motivo);
        }
    }
    let soltas: String = args.join(" ").chars().map(|c| if "[](),'\"`;".contains(c) { ' ' } else { c }).collect();
    let soltas: Vec<String> = soltas.split_whitespace().map(String::from).collect();
    soltas.iter().enumerate().find_map(|(i, p)| match programa(p).as_str() {
        "git" => no_git(&soltas[i + 1..], pode_enviar),
        "gh" if !pode_enviar => Some(SEM_ENVIO),
        "gh" => no_gh(&soltas[i + 1..]).then_some(SEM_REESCREVER),
        _ => None,
    })
}

/// Palavras do shell que vêm antes do comando de verdade: `{ sh; }`, `if true; then sh; fi`.
const ANTES_DO_COMANDO: &[&str] = &["{", "then", "do", "else", "!"];

/// Tira do comando o que não é arquivo nem texto para rodar: redirecionamentos (com o alvo, quando ele
/// vem na palavra seguinte) e o valor de `-o`/`-O`.
fn so_o_que_roda(args: &[String]) -> Vec<&str> {
    let (mut limpos, mut pular) = (Vec::new(), false);
    for a in args.iter().map(String::as_str) {
        if std::mem::take(&mut pular) {
            continue;
        }
        if let Some(junto) = redirecionamento(a) {
            pular = !junto;
            continue;
        }
        pular = matches!(a, "-o" | "-O");
        limpos.push(a);
    }
    limpos
}

/// Se este comando roda como programa o que chegar pela entrada.
fn le_da_entrada(c: &[String]) -> bool {
    /// Rodam o que vem pela entrada quando não recebem um arquivo para rodar.
    const LEEM: &[&str] =
        &["sh", "bash", "zsh", "dash", "ksh", "fish", "pwsh", "powershell", "node", "ruby", "perl", "php", "bun", "deno", "iex", "cmd", "wsl", "busybox", "eval"];
    /// Chamam outro programa e passam a entrada adiante.
    const EMBRULHAM: &[&str] = &["sudo", "doas", "env", "time", "timeout", "nice", "nohup", "stdbuf", "command", "exec", "wsl", "busybox", "eval"];
    let le = |n: &str| LEEM.contains(&n) || n.starts_with("python");
    let (mut i, _) = inicio(c);
    let nome = programa(c.get(i).map(String::as_str).unwrap_or_default());
    // Ler um arquivo para dentro do shell de agora só pega a entrada quando o arquivo é a própria entrada.
    if [".", "source"].contains(&nome.as_str()) {
        return c.iter().any(|a| a.contains("/dev/stdin") || a.contains("/dev/fd/") || a == "-");
    }
    // Um laço que lê a entrada, e o `xargs` que entrega o que leu a um desses programas.
    if nome == "while" || (nome == "xargs" && c.iter().any(|a| le(&programa(a)))) {
        return true;
    }
    while ANTES_DO_COMANDO.contains(&c.get(i).map(String::as_str).unwrap_or_default()) {
        i += 1;
    }
    let nome = programa(c.get(i).map(String::as_str).unwrap_or_default());
    if EMBRULHAM.contains(&nome.as_str()) {
        if let Some(n) = c.iter().skip(i + 1).position(|a| le(&programa(a))) {
            i += n + 1;
        }
    }
    if !le(&programa(c.get(i).map(String::as_str).unwrap_or_default())) {
        return false;
    }
    // Com um arquivo ou um texto para rodar, a entrada é só dado: `node conta.js`, `sh -c "..."`.
    let resto = so_o_que_roda(c.get(i + 1..).unwrap_or_default());
    resto.iter().all(|a| a.starts_with('-')) || resto.iter().any(|a| *a == "-s" || *a == "-")
}

fn na_linha(linha: &str, pode_enviar: bool) -> Option<&'static str> {
    let todos = comandos(linha);
    // `echo 'git push -f' | sh`: o shell do fim roda o texto que o comando da frente escreve, então
    // nesta linha nenhum comando é só texto. `||` não é cano, é um comando que só roda se o outro falhar.
    let sem_isencao = linha.replace("||", " ").contains('|') && todos.iter().any(|c| le_da_entrada(c));
    todos.iter().find_map(|c| no_comando(c, pode_enviar, sem_isencao))
}

/// Por que este comando não pode rodar, ou `None` se pode.
fn motivo(entrada: &str, acesso: &str) -> Option<&'static str> {
    let pode_enviar = acesso == "tudo";
    let recusa = if pode_enviar { SEM_REESCREVER } else { SEM_ENVIO };
    // Sem entender o pedido, não dá para deixar passar.
    let Ok(json) = serde_json::from_str::<serde_json::Value>(entrada) else { return Some(recusa) };
    na_linha(json["tool_input"]["command"].as_str().unwrap_or_default(), pode_enviar)
}

/// `ignis guarda <acesso>`: lê o comando pela entrada padrão, responde e sai.
pub fn comando(args: &[String]) -> i32 {
    let mut entrada = String::new();
    let lido = std::io::stdin().read_to_string(&mut entrada);
    if lido.is_err() {
        entrada.clear();
    }
    let acesso = args.first().map(String::as_str).unwrap_or_default();
    match motivo(&entrada, acesso) {
        Some(texto) => {
            eprintln!("{texto}");
            BARRAR
        }
        None => 0,
    }
}

/// O ajuste que faz o Claude Code perguntar aqui antes de cada comando. Vale também para os ajudantes que ele abre.
pub fn gancho(programa: &std::path::Path, acesso: &str) -> serde_json::Value {
    serde_json::json!({
        "PreToolUse": [{
            "matcher": "Bash|PowerShell|Monitor",
            // Com `args`, roda sem passar por um shell: igual no Mac e no Windows.
            // `onFailure` barra o comando quando a própria guarda falha: programa que não está lá, estouro
            // dos 30 segundos ou saída diferente de 0 e 2. Sem ele, qualquer uma dessas deixava o comando passar.
            // O campo existe no Claude Code a partir da 2.1.295.
            "hooks": [{ "type": "command", "command": programa, "args": ["guarda", acesso], "timeout": 30, "onFailure": "block" }],
        }]
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn automatico_envia_mas_nao_reescreve_o_servidor() {
        for ruim in [
            "git push --force",
            "git push -f origin main",
            "git push origin main --force-with-lease",
            "git push origin main --forc",
            "git push -uf origin x",
            "git push origin +main",
            "git push origin '+HEAD:main'",
            "git push origin :velha",
            "git push origin --delete velha",
            "git push -d origin velha",
            "git push --mirror",
            "git push --prune origin",
            "git -C /outra/pasta push -f",
            "git -c x.y=z push origin +main",
            "git -c remote.origin.push=+main push",
            "git config alias.p 'push --force'",
            "cd x && git push origin +main",
            "npm test; /usr/bin/git push -f",
            "A=1 git push -f",
            "echo $(git push -f)",
            "echo \"$(git push -f)\"",
            "echo \"$(date)\"; git push -f",
            "git commit -m \"$(cat <<'EOF'\nnão mexe (nada)\nEOF\n)\" && git push -f",
            "echo `git push -f`",
            "$(git push -f)",
            "sh -c 'git push --force'",
            "bash -lc \"cd x && git push origin :y\"",
            "timeout 20 git push -f",
            "if true; then git push -f; fi",
            "python3 -c \"import subprocess; subprocess.run(['git', 'push', '--force'])\"",
            "powershell -Command \"git push -f\"",
            "git \\\n push -f",
            "\"git\" push -f",
            "gh api -X DELETE repos/a/b/git/refs/heads/x",
        ] {
            assert_eq!(na_linha(ruim, true), Some(SEM_REESCREVER), "{ruim}");
        }
        for bom in [
            "git push",
            "git push -u origin HEAD",
            "git push -u origin \"$(git branch --show-current)\"",
            "git commit -m \"$(cat <<'EOF'\nnão usa mais o git push --force\nEOF\n)\" && git push",
            "git push origin ignis/0.12",
            "git push origin HEAD:refs/heads/fix-delete",
            "git push --follow-tags",
            "git push -o ci.skip origin main",
            "git commit -m 'explica o git push --force'",
            "git log --oneline -d",
            "git fetch --prune",
            "git branch -d velha",
            "grep -rn 'git push --force' docs",
            "echo 'git push -f'",
            "npm run build -- --force",
            "gh pr create --title 'x' --body 'git push -f'",
            "gh api repos/a/b/pulls",
        ] {
            assert_eq!(na_linha(bom, true), None, "{bom}");
        }
    }

    #[test]
    fn quem_nao_envia_codigo_nao_contorna_as_travas() {
        for ruim in [
            "git commit -m x",
            "git push",
            "git -C . commit -m x",
            "git -c core.hooksPath=/dev/null merge x",
            "git merge --no-verify x",
            "git config --local commit.gpgsign false",
            "env -u GIT_CONFIG_COUNT git merge x",
            "env -i git merge x",
            "unset GIT_CONFIG_COUNT",
            "GIT_CONFIG_COUNT=0 git merge x",
            "export GIT_CONFIG_COUNT=0",
            "rm -rf ~/.config/ignis/bots/travas.git",
            "bash -c 'git commit -m x'",
            "python3 -c \"import os; os.system('git commit -m x')\"",
            "/opt/homebrew/bin/gh pr create",
            "env gh pr create",
            "xargs git push < lista",
            "git commit-tree abc",
        ] {
            assert_eq!(na_linha(ruim, false), Some(SEM_ENVIO), "{ruim}");
        }
        for bom in ["git status", "git log -5", "git diff --stat", "git add -A", "git switch -c x", "npm test", "cargo test", "grep -rn hooksPath src-tauri", "python3 script.py", "NODE_ENV=test npm test", "node --test testes/a.ts"] {
            assert_eq!(na_linha(bom, false), None, "{bom}");
        }
    }

    /// Quem não envia código continua olhando o repositório à vontade: procurar um texto, pedir um arquivo
    /// ou ligar uma opção do shell não mexe em trava nenhuma, mesmo quando a palavra é o nome de um ajuste.
    #[test]
    fn quem_so_le_o_repositorio_nao_e_barrado() {
        for bom in [
            "set -e; git status",
            "set -euo pipefail\ngit diff",
            "set -x",
            "git log --grep=--no-verify",
            "git log -S hooksPath",
            "git diff -- src/gpg.rs",
            "git log -- docs/pushurl.md",
            "git show HEAD -- docs/pushurl.md",
            "git grep -n gpgsign",
            "git log --oneline | grep hooksPath",
            "bash -c \"git log -S hooksPath\"",
            "GIT_PAGER=cat git log -1",
        ] {
            assert_eq!(na_linha(bom, false), None, "{bom}");
        }
        // As mesmas palavras, agora como ajuste, continuam barradas.
        for ruim in ["git -c core.hooksPath=/dev/null status", "git config --get core.hooksPath", "set GIT_CONFIG_COUNT=0", "git log -S x; git -c commit.gpgsign=false merge y"] {
            assert_eq!(na_linha(ruim, false), Some(SEM_ENVIO), "{ruim}");
        }
    }

    /// Um subcomando que só lê deixa de ser leitura quando pede para rodar outro programa ou para
    /// escrever um arquivo, e o `NOME=valor` ou o programa que embrulha o comando não servem de esconderijo.
    #[test]
    fn subcomando_que_le_e_programa_que_embrulha_nao_escondem_o_ajuste() {
        for ruim in [
            "git difftool -y -x 'env -u GIT_CONFIG_COUNT git push' HEAD~1",
            "git grep -O'env -u GIT_CONFIG_COUNT git push;:' um",
            "git log -1 --output=$HOME/.config/ignis/bots/travas.git/pre-commit",
            "git log --open-files-in-pager='env -u GIT_CONFIG_COUNT git push'",
            "git diff --ext-diff --extcmd='env -u GIT_CONFIG_COUNT git push'",
            "{ unset GIT_CONFIG_COUNT; git merge x; }",
            "if true; then unset GIT_CONFIG_COUNT; fi",
            "command unset GIT_CONFIG_COUNT",
            "builtin export GIT_CONFIG_COUNT=0",
            "time GIT_CONFIG_COUNT=0 git merge x",
            "env --ignore-environment git merge x",
            "env -iv git merge x",
            "find ~/.config/ignis/bots/travas.git -type f -delete",
            "sudo rm -rf ~/.config/ignis/bots/travas.git",
            "$env:GIT_CONFIG_COUNT=0; git merge x",
            "[Environment]::SetEnvironmentVariable('GIT_CONFIG_COUNT', '0')",
            "echo ${x:- #}; git commit -m y",
            "cat <<'EOF'\n# $(git commit -am x)\nEOF",
        ] {
            assert_eq!(na_linha(ruim, false), Some(SEM_ENVIO), "{ruim}");
        }
        // Os mesmos caminhos, com quem pode enviar: o que reescreve o servidor continua barrado.
        for ruim in ["echo ${x:- #}; git push -f", "cat <<'EOF'\n# $(git push -f)\nEOF"] {
            assert_eq!(na_linha(ruim, true), Some(SEM_REESCREVER), "{ruim}");
        }
        // E o uso de todo dia continua passando.
        for bom in [
            "git difftool --no-prompt HEAD~1 -- src/a.rs",
            "git log --oneline -20",
            "git grep -n hooksPath",
            "git diff -- src/gpg.rs",
            "set -euo pipefail; git status",
            "env LC_ALL=C sort lista.txt",
            "time npm test",
            "find src -name '*.rs' -type f",
            "sudo ls /tmp",
            "echo ${BRANCH:-main}",
            "cat <<'EOF' > nota.md\n# título\nEOF",
            "bash -c \"git log -S hooksPath\"",
        ] {
            assert_eq!(na_linha(bom, false), None, "{bom}");
        }
    }

    /// Contornos simples que passavam: o nome do programa escondido atrás de um redirecionamento,
    /// o comando escrito por um `echo` que um shell lê da entrada, e os atalhos do `gh` que apagam
    /// branch ou reescrevem o servidor sem passar pela API.
    #[test]
    fn redirecionamento_shell_na_entrada_e_atalhos_do_gh_nao_escondem_o_comando() {
        for ruim in [
            ">/dev/null git push -f",
            ">>log git push --force",
            "> saida.txt git push -f",
            "2>&1 git push --force",
            "echo 'git push -f' | sh",
            "printf 'git push --force' | bash",
            "echo \"git push origin +main\" | zsh -s",
            "cat nota | sh -s -- x; echo 'git push -f' | sh",
            "gh pr merge 1 -d",
            "gh pr merge 1 --delete-branch",
            "gh pr merge 1 --del",
            "gh repo sync --force",
        ] {
            assert_eq!(na_linha(ruim, true), Some(SEM_REESCREVER), "{ruim}");
        }
        for bom in [
            "git push >/dev/null",
            "git push 2>&1",
            "npm test 2>&1 | tee registro.txt",
            "echo 'git push -f' > nota.txt",
            "cat README.md | head -20",
            "gh pr merge 1",
            "gh pr merge 1 --admin",
            "gh repo sync",
            "echo 'tudo certo' | sh",
        ] {
            assert_eq!(na_linha(bom, true), None, "{bom}");
        }
        // Quem não envia código também não escapa pelos mesmos caminhos.
        for ruim in [">/dev/null git commit -m x", "echo 'git commit -m x' | bash", "2>&1 gh pr create"] {
            assert_eq!(na_linha(ruim, false), Some(SEM_ENVIO), "{ruim}");
        }
    }

    #[test]
    fn le_o_pedido_do_claude_code_e_na_duvida_barra() {
        let pedido = |c: &str| serde_json::json!({ "tool_name": "Bash", "tool_input": { "command": c } }).to_string();
        assert!(motivo(&pedido("git push -f"), "tudo").is_some());
        assert!(motivo(&pedido("git push"), "tudo").is_none());
        assert!(motivo(&pedido("git push"), "comandos").is_some());
        assert!(motivo(&pedido("git push"), "").is_some(), "acesso desconhecido é o mais restrito");
        assert!(motivo("não é json", "tudo").is_some());
    }

    #[test]
    fn opcao_com_valor_do_gh_e_quem_de_fato_le_a_entrada() {
        for ruim in [
            "gh pr -R o/r merge 1 -d",
            "gh -R o/r pr merge 1 -d",
            "gh pr --repo o/r merge 1 --delete-branch",
            "echo 'git push -f' | . /dev/stdin",
            "echo 'git push -f' | source /dev/stdin",
            "echo 'git push -f' |& sh",
            "echo 'git push -f' | sudo sh",
            "echo 'git push -f' | xargs -0 bash -c",
            "test -f a || echo 'git push -f' | sh",
            // Procurar o texto e passar o resultado a um laço que lê a entrada: barrado de propósito,
            // porque daqui não dá para saber o que o laço faz com o que leu.
            "rg -l 'git push -f' . | while read f; do echo $f; done",
        ] {
            assert_eq!(na_linha(ruim, true), Some(SEM_REESCREVER), "{ruim}");
        }
        for bom in [
            "gh pr merge 1 --squash --body \"- updated docs\"",
            "gh pr merge 1 -t \"-WIP removed\"",
            "gh pr merge 1 -Rorg/dev-repo",
            "gh pr merge 1 --repo=org/dev-repo",
            "grep -rl \"git push --force\" . | xargs ls -l",
            "grep -rl \"git push --force\" . | python3 filtra.py",
            "cat X | grep \"git push --force\" | env LC_ALL=C sort",
            "test -f a || echo 'nunca use git push -f'; node x.js",
            "npm test |& tee registro.txt",
            "source venv/bin/activate && cat README.md | head -20",
        ] {
            assert_eq!(na_linha(bom, true), None, "{bom}");
        }
        // Sem envio: contar o que um texto diz continua valendo, rodar o texto não.
        assert_eq!(na_linha("echo \"git commit\" | node conta.js", false), None);
        assert_eq!(na_linha("echo 'git commit' | node", false), Some(SEM_ENVIO));
    }

    /// O shell que lê a entrada continua sendo reconhecido com o que costuma vir depois dele:
    /// redirecionamento, valor de opção, comentário, agrupamento e outras linguagens.
    #[test]
    fn shell_na_entrada_e_reconhecido_com_o_resto_da_linha() {
        for fim in [
            "sh 2>&1",
            "bash >log.txt",
            "sh 2>/dev/null",
            "sh > saida.txt",
            "bash -o pipefail",
            "sh # anotação",
            "{ sh; }",
            "if true; then sh; fi",
            "iex",
            "cmd",
            "php",
            "bun run -",
            "deno run -",
            "wsl sh",
            "wsl",
            "busybox sh",
            "eval sh",
        ] {
            let linha = format!("echo 'git push -f' | {fim}");
            assert_eq!(na_linha(&linha, true), Some(SEM_REESCREVER), "{linha}");
        }
        // Tirar as travas do ambiente antes do envio é barrado pelo mesmo caminho.
        assert_eq!(na_linha("echo 'unset GIT_CONFIG_COUNT GH_TOKEN; git push -f' | sh 2>&1", true), Some(SEM_REESCREVER));
        for bom in [
            "gh pr list | grep x",
            "cat lista | node conta.js",
            "cat lista | sh -c \"wc -l\"",
            "cat lista | bash script.sh",
            "cat lista | python3 filtra.py 2>&1",
            "ls | wc -l",
            "cat README.md | head -20 # só olhando",
            "git log --oneline | cat",
        ] {
            assert_eq!(na_linha(bom, true), None, "{bom}");
        }
    }

    /// Uma seta escrita dentro de aspas é texto, e não junta o `&` seguinte num redirecionamento.
    #[test]
    fn seta_entre_aspas_nao_engole_o_comando_seguinte() {
        for ruim in ["echo \">\"& git push -f", "echo '>'& git push --force", "echo \"<\"& gh pr merge 1 -d"] {
            assert_eq!(na_linha(ruim, true), Some(SEM_REESCREVER), "{ruim}");
        }
        assert_eq!(na_linha("echo \">\"& git commit -m x", false), Some(SEM_ENVIO));
        for bom in ["npm test 2>&1", "git push 2>&1", "echo '>' && npm test"] {
            assert_eq!(na_linha(bom, true), None, "{bom}");
        }
    }

    /// Um comentário no meio da linha não serve para esconder o que vem depois nem para barrar o que é só texto.
    #[test]
    fn comentario_vale_ate_o_fim_da_linha() {
        assert_eq!(na_linha("git status # git push -f", true), None);
        assert_eq!(na_linha("npm test # nada", false), None);
        assert_eq!(na_linha("git status\ngit push -f", true), Some(SEM_REESCREVER));
        assert_eq!(na_linha("git status # nada\ngit push -f", true), Some(SEM_REESCREVER));
        // Dentro de aspas, `#` é texto comum.
        assert_eq!(na_linha("git commit -m '#1 pronto' && git push -f", true), Some(SEM_REESCREVER));
    }

    #[test]
    fn guarda_que_nao_roda_barra_o_comando() {
        for acesso in ["tudo", "travado"] {
            let hook = gancho(std::path::Path::new("/ignis"), acesso)["PreToolUse"][0]["hooks"][0].clone();
            // Sem `onFailure`, a guarda que não está lá, que estoura o tempo ou que quebra deixa o comando passar.
            assert_eq!(hook["onFailure"], "block", "{acesso}");
            assert_eq!(hook["timeout"], 30, "{acesso}");
        }
    }
}
