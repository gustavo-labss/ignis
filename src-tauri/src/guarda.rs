//! A guarda do Git: o Claude Code dos bots chama o próprio IGNIS (`ignis guarda <acesso>`) antes de cada comando,
//! e ele recusa o que o bot não pode fazer no repositório. As regras de permissão do Claude Code só comparam o
//! começo do texto: `git -C pasta push` ou `git push origin +main` passavam por elas.
//! Não é uma parede: um programa que o bot escreva e rode não aparece aqui. Para quem não pode enviar código,
//! as travas de `bot.rs` valem também dentro desses programas.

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

/// Separa a linha em comandos e cada um em palavras, com as aspas resolvidas.
fn comandos(linha: &str) -> Vec<Vec<String>> {
    let (mut todos, mut atual, mut palavra, mut tem) = (Vec::new(), Vec::new(), String::new(), false);
    let mut aspas: Option<char> = None;
    let mut letras = linha.chars().peekable();
    while let Some(c) = letras.next() {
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
            None if matches!(c, '\n' | ';' | '|' | '&' | '(' | ')') => {
                if tem || !palavra.is_empty() {
                    atual.push(std::mem::take(&mut palavra));
                    tem = false;
                }
                todos.push(std::mem::take(&mut atual));
            }
            None => palavra.push(c),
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
        return (escondido || matches!(sub, "commit" | "push" | "send-pack" | "http-push" | "commit-tree" | "update-ref")).then_some(SEM_ENVIO);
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

/// Apagar ou forçar uma branch pela API do GitHub.
fn no_gh(args: &[String]) -> bool {
    let tudo = args.join(" ").to_lowercase();
    args.first().is_some_and(|a| a == "api") && tudo.contains("git/refs") && (tudo.contains("delete") || tudo.contains("force"))
}

fn no_comando(palavras: &[String], pode_enviar: bool) -> Option<&'static str> {
    let ajustes = palavras.iter().take_while(|p| atribuicao(p)).count();
    let nome = programa(palavras.get(ajustes).map(String::as_str).unwrap_or_default());
    if ajustes == 0 && SO_MOSTRAM.contains(&nome.as_str()) {
        return None;
    }
    let args = &palavras[(ajustes + 1).min(palavras.len())..];
    if !pode_enviar {
        let texto = palavras.join(" ").to_lowercase();
        let muda_ambiente = matches!(nome.as_str(), "unset" | "export" | "env" | "set") && ["git_", "gh_token", "github_token", " -i", " -", "path="].iter().any(|t| texto.contains(t));
        if DESLIGAM.iter().any(|d| texto.contains(d)) || muda_ambiente || matches!(nome.as_str(), "gh" | "az") {
            return Some(SEM_ENVIO);
        }
    }
    match nome.as_str() {
        "git" => return no_git(args, pode_enviar),
        "gh" => return no_gh(args).then_some(SEM_REESCREVER),
        // Um número de versão no nome: `python3.12`.
        n if RODAM_OUTRO.contains(&n) || n.starts_with("python") => {}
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

fn na_linha(linha: &str, pode_enviar: bool) -> Option<&'static str> {
    comandos(linha).iter().find_map(|c| no_comando(c, pode_enviar))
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
            "hooks": [{ "type": "command", "command": programa, "args": ["guarda", acesso], "timeout": 30 }],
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

    #[test]
    fn le_o_pedido_do_claude_code_e_na_duvida_barra() {
        let pedido = |c: &str| serde_json::json!({ "tool_name": "Bash", "tool_input": { "command": c } }).to_string();
        assert!(motivo(&pedido("git push -f"), "tudo").is_some());
        assert!(motivo(&pedido("git push"), "tudo").is_none());
        assert!(motivo(&pedido("git push"), "comandos").is_some());
        assert!(motivo(&pedido("git push"), "").is_some(), "acesso desconhecido é o mais restrito");
        assert!(motivo("não é json", "tudo").is_some());
    }
}
