use super::{arvore, barreira, exportar, gravar, liberar, nomes, restaurar};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

/// Pasta de teste vazia, com `base` (os dados) dentro.
fn prova(nome: &str) -> PathBuf {
    let p = std::env::temp_dir().join(format!("ignis-espelho-{}-{nome}", std::process::id()));
    let _ = fs::remove_dir_all(&p);
    fs::create_dir_all(p.join("base")).unwrap();
    p
}

fn escrever(base: &Path, rel: &str, texto: &str) {
    let p = base.join(rel);
    fs::create_dir_all(p.parent().unwrap()).unwrap();
    fs::write(p, texto).unwrap();
}

/// Todos os arquivos de uma pasta, fora o `.git`.
fn arvore_de(raiz: &Path) -> BTreeMap<String, String> {
    fn anda(d: &Path, raiz: &Path, out: &mut BTreeMap<String, String>) {
        for e in fs::read_dir(d).unwrap().flatten() {
            let p = e.path();
            if e.file_name() == ".git" {
            } else if p.is_dir() {
                anda(&p, raiz, out);
            } else {
                out.insert(p.strip_prefix(raiz).unwrap().to_string_lossy().replace('\\', "/"), String::from_utf8_lossy(&fs::read(&p).unwrap()).into_owned());
            }
        }
    }
    let mut out = BTreeMap::new();
    anda(raiz, raiz, &mut out);
    out
}

const NUNCA: &[&str] = &[
    "conta.json", "nuvem.json", "mcp.json", "contas-claude/a.json", "claude-settings-x.json", "copias/c.json", "sincronia/s.json",
    "bots/b1/historico.json", "bots/b1/estado.json", "bots/b1/sistema.md", "bots/b1/permissoes.json", "bots/b1/navegador/Cookies",
    "bots/b1/anexos/a.png", "contas/u1/bots/b9/historico.json",
];

fn exemplo(base: &Path) {
    for rel in NUNCA {
        escrever(base, rel, "NUNCA-SAI");
    }
    // A conta precisa ser legível: sem ela o IGNIS não exporta.
    escrever(base, "conta.json", r#"{"id":"u0","email":"NUNCA-SAI"}"#);
    escrever(base, "bots/b1/bot.md", "---\nnome: Dev: Rust/Ações\npasta: C:\\Users\\fulano\\repo\norigem:\ngrupo: Ferramentas\nskills: a, b\n---\n\nFaz o Rust.\n");
    escrever(base, "bots/b1/memoria.md", "- lembra disso\r\n- e disso\r\n");
    escrever(base, "bots/b2/bot.md", "---\nnome: Solto\npasta:\norigem:\ngrupo:\n---\n\nSem projeto.\n");
    escrever(base, "bots-excluidos/b3/bot.md", "---\nnome: Velho\npasta:\norigem: x\n---\n\nSaiu.\n");
    escrever(base, "skills/a.md", "# A\n");
    escrever(base, "notas/n1.md", "nota");
    escrever(base, "notas/arquivadas/n2.md", "velha");
    escrever(base, "daily/2026-12-30.md", "hoje");
    escrever(base, "quadros/q1.json", "{\"nos\":[]}\n");
    escrever(base, "quadros-excluidos/q2.json", "{}");
    escrever(base, "excluidos/notas/n3.md", "apagada");
    escrever(base, "excluidos/quadros/q3.json", "{}");
    escrever(base, "perfis.json", "[]");
    escrever(base, "contas/u1/skills/outra.md", "de outra conta\n");
    escrever(base, "contas/u1/kanban.json", "{\"version\":1,\"cards\":[{\"id\":\"c9\",\"title\":\"CON\",\"project\":\"ferramentas\"}]}");
    let anexo = base.join("anexos-kanban/c1/a.png").to_string_lossy().replace('\\', "\\\\");
    escrever(base, "anexos-kanban/c1/a.png", "png");
    escrever(
        base,
        "kanban.json",
        &format!(
            "{{\"version\":1,\"cards\":[{{\"id\":\"c1\",\"title\":\"a/b: \\\"c\\\"?\",\"description\":\"linha 1\\n---\\nlinha 2\",\"project\":\"Ferramentas\",\"column\":\"todo\",\"kind\":\"feature\",\"branch\":\"\",\"archived\":false,\"novo\":7,\"anexos\":[\"{anexo}\"]}},{{\"id\":\"c2\",\"title\":\"a/b: \\\"c\\\"?\",\"project\":\"\",\"archived\":true}}]}}"
        ),
    );
    escrever(base, "kanban-marcas.json", "{\"version\":1,\"cards\":[{\"id\":\"c1\",\"duvida\":true,\"prioridade\":\"P1\"}]}");
}

#[test]
fn exporta_restaura_e_exporta_igual() {
    let p = prova("ida-volta");
    let (base, a, b, nova) = (p.join("base"), p.join("a"), p.join("b"), p.join("nova"));
    exemplo(&base);
    fs::create_dir_all(&nova).unwrap();
    let r = exportar(&base, &a, None).unwrap();
    assert!(r.commit && r.aviso.is_none() && r.barrados.is_empty(), "{r:?}");
    let r2 = exportar(&base, &a, None).unwrap();
    assert!(!r2.commit && r2.removidos == 0, "sem mudança não há commit: {r2:?}");
    let volta = restaurar(&a, &nova).unwrap();
    assert!(volta.fora.is_empty(), "{volta:?}");
    exportar(&nova, &b, None).unwrap();
    let (antes, depois) = (arvore_de(&a), arvore_de(&b));
    assert_eq!(antes.keys().collect::<Vec<_>>(), depois.keys().collect::<Vec<_>>());
    for (nome, texto) in &antes {
        assert_eq!(texto, &depois[nome], "{nome}");
    }
    let tudo: String = antes.iter().map(|(n, t)| format!("{n}\n{t}\n")).collect();
    assert!(!tudo.contains("NUNCA-SAI") && !tudo.contains("fulano"), "{tudo}");
    assert!(antes.contains_key("projetos/Ferramentas/bots/Dev- Rust-Ações--b1/memoria.md"));
    assert!(antes.contains_key("projetos/_geral/bots/Solto--b2/bot.md"));
    assert!(antes.contains_key("projetos/_sem-projeto/cards/a-b- -c----c2.md"), "{:?}", antes.keys());
    // Só a conta em uso: nada das outras nem do que foi excluído, e o relatório diz.
    assert!(!antes.keys().any(|k| k.starts_with("outras") || k.starts_with("excluidos")), "{:?}", antes.keys());
    for marca in ["de outra conta", "apagada", "Saiu.", "ferramentas/cards/_CON"] {
        assert!(!tudo.contains(marca), "{marca}");
    }
    for pasta in ["contas", "excluidos", "bots-excluidos", "quadros-excluidos"] {
        assert!(r.fora.iter().any(|f| f.arquivo == pasta), "{pasta}: {:?}", r.fora);
    }
    assert!(r.fora.iter().any(|f| f.arquivo == "anexos-kanban"), "{:?}", r.fora);
    assert!(fs::read_to_string(nova.join("kanban-marcas.json")).unwrap().contains("P1"));
    assert!(fs::read_to_string(nova.join("kanban.json")).unwrap().contains("\"novo\": 7"));
}

#[test]
fn segredo_e_dado_pessoal_ficam_de_fora() {
    let p = prova("barreira");
    let (base, a) = (p.join("base"), p.join("a"));
    // Montadas na hora, para o repositório não ter nada com cara de chave.
    let github = format!("ghp_{}", "a1".repeat(18));
    escrever(&base, "notas/chave.md", &format!("x\nusei {github} aqui"));
    escrever(&base, "notas/senha.md", &format!("Senha: {}", "abc123xyz"));
    escrever(&base, "bots/b1/bot.md", "---\nnome: Ajudante do SISCAD\n---\n\nCuida.\n");
    escrever(&base, "bots/b1/memoria.md", &format!("CPF {}.444.777-35\n", 111));
    escrever(&base, "notas/ok.md", "Senha: o bot nunca digita. Chamado 541612, tokens: 15000.");
    let r = exportar(&base, &a, None).unwrap();
    let barrados: Vec<_> = r.barrados.iter().map(|b| b.arquivo.as_str()).collect();
    assert_eq!(barrados, ["notas/chave.md", "notas/senha.md", "bots/b1/memoria.md"].iter().copied().filter(|x| barrados.contains(x)).collect::<Vec<_>>(), "{barrados:?}");
    assert_eq!(barrados.len(), 3, "{r:?}");
    let tudo: String = arvore_de(&a).values().cloned().collect();
    assert!(!tudo.contains(&github) && !tudo.contains("abc123xyz") && !tudo.contains("444.777"));
    assert!(arvore_de(&a).contains_key("notas/ok.md"));
    assert!(r.barrados.iter().all(|b| !b.achado.trecho.contains("abc123") && !b.achado.trecho.contains(&github)));
    let senha = r.barrados.iter().find(|b| b.arquivo == "notas/senha.md").unwrap();
    liberar(&base, &senha.arquivo, &senha.achado.marca).unwrap();
    assert_eq!(exportar(&base, &a, None).unwrap().barrados.len(), 2);
    assert!(arvore_de(&a).contains_key("notas/senha.md"));
}

#[test]
fn senha_na_linha_de_baixo() {
    for texto in [format!("Senha:\n{}", "OutraLinha123"), format!("```\nsenha\n{}\n```", "Bloco2026x")] {
        assert_eq!(barreira::procurar(&texto, "notas/x.md").len(), 1, "{texto}");
    }
    assert!(barreira::procurar("Senha\n\nNunca escrever em arquivo.", "notas/x.md").is_empty());
}

#[test]
fn memoria_de_bot_do_repositorio_do_siscad() {
    let p = prova("contexto");
    let (base, a) = (p.join("base"), p.join("a"));
    escrever(&base, "bots/b1/bot.md", "---\nnome: Dev\norigem: siscad-v1\ngrupo: Cadastro\n---\n\nCuida.\n");
    escrever(&base, "bots/b1/memoria.md", "Nome: Fulano de Tal\n");
    let r = exportar(&base, &a, None).unwrap();
    assert_eq!(r.barrados.iter().map(|b| b.arquivo.as_str()).collect::<Vec<_>>(), ["bots/b1/memoria.md"], "{r:?}");
}

#[test]
fn o_que_a_barreira_acha_e_o_que_deixa() {
    let tipo = |t: &str| barreira::procurar(t, "notas/x.md").first().map(|a| a.tipo);
    for suspeita in [
        format!("chave {}{}", "AKIA", "ABCDEFGHIJKLMNOP"),
        format!("{} {} KEY-----", "-----BEGIN", "PRIVATE"),
        format!("postgres://usuario:{}@localhost/db", "s3nh4"),
        "DB_PASSWORD=abacaxi".to_string(),
        "\"token\": \"qualquercoisa\"".to_string(),
        "senha: Abacaxi9".to_string(),
        "NIS 12345678901".to_string(),
        "código familiar 1234567890".to_string(),
        "siscad\n- Beneficiário: Fulano de Tal".to_string(),
        format!("a senha do banco é {}", "Frase12345"),
        format!("Password: {}", "Parenteses(123)!"),
        format!("senha: ${}", "Cifrao2026x"),
        format!("psql -U postgres --password {}", "LinhaDeComando1"),
        format!("curl -u maria:{} https://exemplo.com", "UsuarioSenha1"),
        format!("Authorization: Bearer {}", "OpacoABCdef1234567890xyz"),
        format!("AccountName=x;AccountKey={}", "Q2hhdmVBenVyZTEyMzQ1Njc4OTA="),
        "falar com maria.souza@exemplo.com.br".to_string(),
        "ligar para (65) 99999-1234".to_string(),
        "+55 65 99999 1234".to_string(),
        "CPF 529982247-25".to_string(),
        format!("senha do wifi: casa do joao {}", 123),
        format!("a senha é {}", "abacaxi"),
        format!("| senha | {} |", "Tabela123"),
        format!("Senha do banco (homolog) = {}", "Parente321"),
        format!("mysql -p{} -u root", "Colado2026"),
        format!("sshpass -p {} ssh root@host", "Ssh2026abc"),
        format!("net use x: \\\\srv\\c {} /user:maria", "Rede2026!"),
        format!("o PIN do cartão é {}", 4821),
        "maria.souza arroba exemplo.com.br".to_string(),
        "CPF 529 982 247 25".to_string(),
        "RG 1234567-8 SSP/MT".to_string(),
        "nascido em 12/03/1985".to_string(),
        "NB 123.456.789-0".to_string(),
        format!("DB_PASS={}", "Segredo123"),
        format!("smtp_pass: {}", "Envio2026x"),
        format!("pass: {}", "Xyz12345!"),
        format!("credenciais: admin / {}", "Admin@123"),
        format!("login: joao / {}", 123456),
        format!("senha → {}", "Seta12345"),
        format!("senha - {}", "Traco12345"),
        format!("Acesso VPN: maria / {}", "Vpn#2026"),
        format!("a chave da API é {}", "9f8e7d6c5b4a3f2e1d0c9b8a"),
    ] {
        assert!(tipo(&suspeita).is_some(), "{suspeita}");
    }
    for limpo in [
        "senha: <sua senha>",
        "password = process.env.DB_PASSWORD",
        "Senha: nunca escrever em arquivo",
        "nome: Fulano (sem contexto)",
        "card 13990, chamado 545133, sessão 2eb1aaee-c815-4d41-ad86-2d5b45b3cb33",
        "---\nnome: Bot do SISCAD\n---\n",
        "http://azuredevops/INOVA/SISCAD",
        "senha = getpass()",
        "password: $DB_PASSWORD",
        "a senha é a do usuário; o token do GitHub fica no cofre",
        "git@github.com:org/repo.git e react@18.2.0, @types/node",
        "curl -u $USUARIO:$SENHA http://localhost:3001",
        "em 2025-2026, a sprint 42-44 (16/11 a 15/12)",
        "A senha é obrigatória no primeiro acesso.",
        "O token expira em 3600 segundos.",
        "A tela de senha usa o componente Campo.",
        "Commit 529982247 e build 20261230 ok.",
        "Use basic authentication no servidor.",
        "docker run -u 1000:1000 -p 8080:80 nginx  # http",
        "A secret é guardada no cofre do Azure.",
        "minha opinião: fazer em 2 etapas",
        "361 pass, 2 skip, 0 fail",
        "o próximo passo: revisar",
        "Tela de senha - Configurações",
        "login e acesso: ver docs / README",
        "| Senha |\n|---|",
    ] {
        assert_eq!(tipo(limpo), None, "{limpo}");
    }
}

#[test]
fn a_pasta_de_destino_e_o_que_sai_dela() {
    let p = prova("destino");
    let (base, a) = (p.join("base"), p.join("a"));
    exemplo(&base);
    // A própria pasta do IGNIS, ou uma com coisas de outra gente, é recusada.
    assert!(exportar(&base, &base, None).is_err());
    assert!(exportar(&base, &base.join("notas"), None).is_err());
    assert!(exportar(&base, &p, None).is_err());
    escrever(&p, "ocupada/meu.txt", "meu");
    assert!(exportar(&base, &p.join("ocupada"), None).is_err());
    assert!(!p.join("ocupada/.git").exists());
    assert!(exportar(&base, &base.join(super::PASTA), None).is_err());
    exportar(&base, &base.join(super::PASTA).join("sem-conta"), None).unwrap();
    exportar(&base, &a, None).unwrap();
    escrever(&a, "meu.txt", "do usuário");
    // Excluir aqui tira do espelho; arquivo ilegível mantém a versão anterior.
    fs::remove_file(base.join("notas/n1.md")).unwrap();
    fs::write(base.join("skills/a.md"), [0u8, 159, 146, 150, 0, 0, 1]).unwrap();
    fs::write(base.join("kanban.json"), "<<<<<<< quebrado").unwrap();
    let antes = arvore_de(&a);
    let r = exportar(&base, &a, None).unwrap();
    let depois = arvore_de(&a);
    assert!(!depois.contains_key("notas/n1.md") && depois.contains_key("meu.txt"), "{r:?}");
    assert_eq!(depois.get("skills/a.md"), antes.get("skills/a.md"), "{r:?}");
    let cards = |t: &BTreeMap<String, String>| t.keys().filter(|k| k.contains("/cards/")).count();
    assert_eq!((cards(&antes), cards(&depois)), (2, 2), "{r:?}");
    assert!(depois.contains_key("kanban.md"));
    assert!(!gravar::seguro("../x") && !gravar::seguro(".git/config") && !gravar::seguro("C:/x"));
}

#[test]
fn o_git_registra_so_o_que_o_ignis_gerou_e_nao_tem_remoto() {
    let p = prova("git");
    let (base, a) = (p.join("base"), p.join("a"));
    exemplo(&base);
    exportar(&base, &a, None).unwrap();
    escrever(&a, "skills/minha.md", "posta pelo usuário");
    escrever(&base, "skills/a.md", "# mudou\n");
    assert!(exportar(&base, &a, None).unwrap().commit);
    let git = |args: &[&str]| String::from_utf8(std::process::Command::new("git").arg("-C").arg(&a).args(args).output().unwrap().stdout).unwrap();
    assert_eq!(git(&["remote"]), "");
    assert_eq!(git(&["rev-list", "--count", "HEAD"]).trim(), "2");
    assert!(!git(&["ls-files"]).contains("minha.md"));
    assert_eq!(git(&["status", "--porcelain", "--untracked-files=no"]), "");
}

#[test]
fn nomes_e_coleta_vazia() {
    assert_eq!(nomes::limpo("a/b\\c:d*e"), "a-b-c-d-e");
    assert_eq!(nomes::limpo(" .. "), "sem-nome");
    assert_eq!(nomes::limpo("nul"), "_nul");
    assert_eq!(nomes::limpo(&"ç".repeat(100)).chars().count(), 60);
    let p = prova("vazia");
    assert_eq!(arvore::coletar(&p.join("base"), None).unwrap().arquivos.len(), 2);
}

#[test]
fn trocar_so_maiusculas_e_titulo_com_senha() {
    let p = prova("nomes-git");
    let (base, a) = (p.join("base"), p.join("a"));
    let quadro = |titulo: &str| format!("{{\"version\":1,\"cards\":[{{\"id\":\"c1\",\"title\":\"{titulo}\"}},{{\"id\":\"c2\",\"title\":\"outro\"}}]}}");
    escrever(&base, "kanban.json", &quadro("tela"));
    exportar(&base, &a, None).unwrap();
    escrever(&base, "kanban.json", &quadro("Tela"));
    exportar(&base, &a, None).unwrap();
    let git = |args: &[&str]| String::from_utf8(std::process::Command::new("git").arg("-C").arg(&a).args(args).output().unwrap().stdout).unwrap();
    assert!(arvore_de(&a).contains_key("projetos/_sem-projeto/cards/Tela--c1.md"), "{:?}", arvore_de(&a).keys());
    assert!(git(&["ls-files"]).contains("cards/Tela--c1.md"), "{}", git(&["ls-files"]));
    assert_eq!(git(&["status", "--porcelain"]), "");
    escrever(&base, "kanban.json", &quadro(&format!("senha: {}", "abc123xyz")));
    let r = exportar(&base, &a, None).unwrap();
    assert_eq!(r.barrados.len(), 1, "{r:?}");
    let tudo: String = arvore_de(&a).iter().map(|(n, t)| format!("{n}{t}")).collect();
    assert!(!tudo.contains("abc123") && tudo.contains("outro--c2.md"), "{tudo}");
}

#[test]
fn dado_pessoal_no_nome_do_arquivo() {
    let p = prova("nome-pessoal");
    let (base, a) = (p.join("base"), p.join("a"));
    escrever(&base, "kanban.json", r#"{"version":1,"cards":[{"id":"c1","title":"Responder maria.titulo@exemplo.com","project":"app"}]}"#);
    escrever(&base, "bots/b1/bot.md", "---\nnome: maria.bot@exemplo.com\n---\n\nx\n");
    escrever(&base, "bots/b1/memoria.md", "nada demais\n");
    let r = exportar(&base, &a, None).unwrap();
    let tudo: String = arvore_de(&a).iter().map(|(n, t)| format!("{n}{t}")).collect();
    assert!(!tudo.contains("exemplo.com"), "{tudo}");
    assert!(r.barrados.iter().any(|b| b.arquivo == "bots/b1/memoria.md" && b.achado.linha == 0), "{r:?}");
}

#[test]
fn cada_conta_tem_o_seu_espelho() {
    let p = prova("por-conta");
    let (base, escolhida) = (p.join("base"), p.join("minha"));
    let entrar = |id: &str| escrever(&base, "conta.json", &format!("{{\"id\":\"{id}\",\"email\":\"x\"}}"));
    let exportar_padrao = || exportar(&base, &super::pasta_da_conta(&base).unwrap(), None).unwrap();
    escrever(&base, "notas/n1.md", "da primeira");
    entrar("u1");
    exportar(&base, &escolhida, None).unwrap();
    assert_eq!(super::pasta_da_conta(&base).unwrap(), escolhida, "a pasta escolhida fica guardada");
    entrar("u2");
    escrever(&base, "notas/n1.md", "da segunda");
    assert_eq!(super::pasta_da_conta(&base).unwrap(), base.join(super::PASTA).join("u2"));
    assert!(exportar(&base, &escolhida, None).is_err(), "gravou no espelho de outra conta");
    assert!(super::restaurar(&escolhida, &base).is_err());
    exportar_padrao();
    assert_eq!(arvore_de(&escolhida)["notas/n1.md"], "da primeira");
    let tudo: String = arvore_de(&base.join(super::PASTA)).values().cloned().collect();
    assert!(tudo.contains("da segunda") && !tudo.contains("conta.json"), "{tudo}");
    // O que uma conta liberou continua barrado na outra.
    escrever(&base, "notas/n2.md", &format!("Senha: {}", "abc123xyz"));
    entrar("u1");
    let marca = exportar_padrao().barrados[0].achado.marca.clone();
    liberar(&base, "notas/n2.md", &marca).unwrap();
    assert!(exportar_padrao().barrados.is_empty());
    entrar("u2");
    assert_eq!(exportar_padrao().barrados.len(), 1);
    fs::write(base.join("conta.json"), "quebrado").unwrap();
    assert!(super::pasta_da_conta(&base).is_err(), "conta ilegível não vira \"sem conta\"");
}
