//! O que não pode sair do computador: senhas, chaves, e-mail, telefone, documentos e campos pessoais do SISCAD.
//! Não pega tudo (nome solto no meio do texto passa), por isso o relatório não promete mais que isso.

use serde::Serialize;

#[derive(Serialize, Debug, PartialEq)]
pub struct Achado {
    pub linha: usize,
    pub tipo: &'static str,
    /// O começo da linha, com o valor escondido.
    pub trecho: String,
    /// Identifica a linha, para o usuário poder liberá-la.
    pub marca: String,
}

/// Uma linha suspeita por vez, a primeira coisa que aparece nela. `onde` é o caminho no espelho e o que mais se sabe do dono.
pub fn procurar(texto: &str, onde: &str) -> Vec<Achado> {
    let siscad = onde.to_lowercase().contains("siscad") || texto.to_lowercase().contains("siscad");
    let mut cabecalho = texto.starts_with("---\n") || texto.starts_with("---\r\n");
    let mut achados = Vec::new();
    // A linha anterior era só "Senha:": o valor está nesta.
    let mut rotulo = false;
    for (i, linha) in texto.lines().enumerate() {
        let conteudo = linha.trim();
        // Linha em branco, cerca de código ou traço de tabela não separam o rótulo do valor.
        let enfeite = !conteudo.chars().any(char::is_alphanumeric) || conteudo.starts_with("```");
        let embaixo = (rotulo && !enfeite && !conteudo.contains(char::is_whitespace) && conteudo.chars().count() >= 4 && !modelo(conteudo)).then_some((0, "senha ou chave"));
        if !enfeite {
            let nu = conteudo.trim_matches(|c: char| c.is_whitespace() || "#*->|`:_".contains(c)).to_lowercase();
            rotulo = HUMANAS.contains(&nu.as_str()) || ["token", "secret", "chave"].contains(&nu.as_str());
        }
        if cabecalho && i > 0 && linha.trim_end() == "---" {
            cabecalho = false;
        }
        let campo = (siscad && !cabecalho).then(|| campo_pessoal(linha)).flatten();
        let achado = chave(linha)
            .or_else(|| senha(linha))
            .or_else(|| comando(linha))
            .or_else(|| par_de_acesso(linha))
            .or_else(|| chave_citada(linha))
            .or_else(|| documento(linha))
            .or_else(|| email(linha))
            .or_else(|| telefone(linha))
            .or(campo)
            .or(embaixo);
        if let Some((pos, tipo)) = achado {
            let antes: String = linha.get(..pos).unwrap_or("").chars().take(30).collect();
            achados.push(Achado { linha: i + 1, tipo, trecho: format!("{antes}••••"), marca: marca(linha) });
        }
    }
    achados
}

/// FNV-1a: só para reconhecer a mesma linha depois.
fn marca(linha: &str) -> String {
    let h = linha.trim().bytes().fold(0xcbf29ce484222325u64, |h, b| (h ^ b as u64).wrapping_mul(0x100000001b3));
    format!("{h:016x}")
}

/// Cada pedaço da linha feito só dos caracteres aceitos, com a posição dele.
fn pedacos<'a>(linha: &'a str, aceita: impl Fn(char) -> bool + 'a) -> impl Iterator<Item = (usize, &'a str)> {
    linha.split(move |c: char| !aceita(c)).filter(|p| !p.is_empty()).map(move |p| (p.as_ptr() as usize - linha.as_ptr() as usize, p))
}

fn chave(linha: &str) -> Option<(usize, &'static str)> {
    if linha.contains("-----BEGIN") && linha.contains("PRIVATE KEY") {
        return Some((0, "chave privada"));
    }
    for (pos, p) in pedacos(linha, |c| c.is_ascii_alphanumeric() || "_-.".contains(c)) {
        let comeca = |prefixos: &[&str], minimo: usize| p.len() >= minimo && prefixos.iter().any(|x| p.starts_with(x));
        let tipo = if p.len() == 20 && comeca(&["AKIA", "ASIA"], 20) && p.bytes().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit()) {
            "chave da AWS"
        } else if comeca(&["AIza"], 35) {
            "chave do Google"
        } else if comeca(&["ghp_", "gho_", "ghu_", "ghs_", "ghr_", "github_pat_", "glpat-"], 26) {
            "chave do GitHub ou GitLab"
        } else if comeca(&["sk-"], 20) && p.bytes().any(|b| b.is_ascii_digit()) {
            "chave de API"
        } else if comeca(&["xoxa-", "xoxb-", "xoxp-", "xoxr-", "xoxs-"], 15) {
            "chave do Slack"
        } else if comeca(&["eyJ"], 40) && p.matches('.').count() >= 2 {
            "token (JWT)"
        } else {
            continue;
        };
        return Some((pos, tipo));
    }
    // Endereço com usuário e senha: esquema://usuario:senha@servidor
    for (pos, _) in linha.match_indices("://") {
        let resto = &linha[pos + 3..];
        let autoridade = resto.split(|c: char| c.is_whitespace() || "/\"'`".contains(c)).next().unwrap_or("");
        if let Some((quem, _)) = autoridade.rsplit_once('@')
            && quem.split_once(':').is_some_and(|(_, s)| !s.is_empty() && !modelo(s))
        {
            return Some((pos + 3, "endereço com senha"));
        }
    }
    None
}

/// Lugar reservado no texto de exemplo, ou nome de variável: não é o valor.
fn modelo(valor: &str) -> bool {
    let variavel = |n: &str| {
        !n.is_empty() && (n.chars().all(|c| c.is_ascii_alphabetic() || c == '_') || n.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_'))
    };
    valor.starts_with(['<', '{', '[', '•'])
        || ["${", "$(", "$env:"].iter().any(|p| valor.starts_with(p))
        || valor.strip_prefix('$').is_some_and(variavel)
        || (valor.len() > 2 && valor.starts_with('%') && valor.ends_with('%'))
        || valor.chars().all(|c| c == '*')
        || ["***", "...", "xxx", "process.env", "env:"].iter().any(|m| valor.contains(m))
}

/// `getpass()` ou `os.getenv(`: código que busca a senha, não a senha.
fn chamada(valor: &str) -> bool {
    let nome = |s: &str| s.chars().all(|c| c.is_ascii_alphabetic() || "_.".contains(c));
    valor.split_once('(').is_some_and(|(f, resto)| !f.is_empty() && nome(f) && nome(resto.strip_suffix(')').unwrap_or(resto)))
}

fn com_cara(valor: &str) -> bool {
    valor.chars().any(|c| c.is_ascii_digit() || "!@#$%&*+=?^~".contains(c))
        || (valor.chars().skip(1).any(char::is_uppercase) && valor.chars().any(char::is_lowercase))
}

const PALAVRAS: &[&str] = &[
    "senha", "password", "passwd", "pwd", "token", "secret", "segredo", "api_key", "apikey", "api-key", "accountkey", "accesskey",
    "access_key", "chave de acesso", "pin", "pass",
];

/// As que uma pessoa inventa: podem ter espaço, ser uma palavra comum ou só números.
const HUMANAS: &[&str] = &["senha", "password", "passwd", "pwd", "pin"];

/// `senha: valor`, `TOKEN=valor`, `--password valor` e "a senha é valor".
fn senha(linha: &str) -> Option<(usize, &'static str)> {
    let minusculas = linha.to_ascii_lowercase();
    for palavra in PALAVRAS {
        for (pos, _) in minusculas.match_indices(palavra) {
            let (antes, seguinte) = (&linha[..pos], &linha[pos + palavra.len()..]);
            // "pin" e "pass" só como palavra inteira: não são os de "opinião" e de "passo".
            let inteira = ["pin", "pass"].contains(palavra);
            if inteira && (antes.ends_with(char::is_alphabetic) || seguinte.starts_with(char::is_alphabetic)) {
                continue;
            }
            let humana = HUMANAS.contains(palavra);
            let resto = seguinte.trim_start_matches(|c: char| c.is_ascii_alphanumeric() || c == '_');
            let limpo = resto.trim_start_matches(['"', '\'', '`', '*', ' ']);
            let atribuido = limpo.strip_prefix([':', '=']);
            let opcao = linha[..pos].ends_with("--") && resto.starts_with([' ', '=']);
            let depois = atribuido.unwrap_or(limpo).trim_start_matches([' ', '*', '=']);
            // Depois de `$`, `_` ou `.` a palavra é parte de um nome de variável ou arquivo.
            let solta = !antes.ends_with(['$', '{', '_', '-', '/', '.']);
            // "pass" é também "passou no teste": só vale com `:` ou `=`.
            let em_prosa = *palavra != "pass" && (na_frase(depois, humana) || humana && solta && mais_adiante(resto));
            if (atribuido.is_some() || opcao) && valor_direto(palavra, depois) || em_prosa {
                return Some((pos, "senha ou chave"));
            }
        }
    }
    None
}

fn valor_direto(palavra: &str, depois: &str) -> bool {
    let aspas = depois.starts_with(['"', '\'', '`']);
    let depois = depois.trim_start_matches(['"', '\'', '`']);
    let valor = depois.split(|c: char| c.is_whitespace() || "\"'`,;".contains(c)).next().unwrap_or("");
    if valor.chars().count() < 4 || valor.starts_with('-') || modelo(valor) || chamada(valor) {
        return false;
    }
    // "tokens: 15000" é consumo, não chave.
    if palavra == "token" && valor.chars().all(|c| c.is_ascii_digit() || ".,kM".contains(c)) {
        return false;
    }
    let sozinho = depois[valor.len()..].chars().all(|c| !c.is_alphanumeric());
    aspas || sozinho || com_cara(valor)
}

/// "senha do wifi: casa do joão 123", "senha (homolog) = x" e `| senha | x |`.
fn mais_adiante(resto: &str) -> bool {
    let frase = resto.split(". ").next().unwrap_or("");
    let Some((i, _)) = frase.char_indices().take(40).find(|(i, c)| ":=|".contains(*c) && !frase[*i + 1..].starts_with("//")) else {
        return false;
    };
    let valor = frase[i + 1..].trim_start_matches([' ', '*', '"', '\'', '`', '=', '|']);
    let trecho = valor.split([';', ',', '|']).next().unwrap_or("").trim_end_matches([' ', '.', '*', '"', '\'', '`']);
    let primeira = trecho.split_whitespace().next().unwrap_or("");
    !modelo(primeira)
        && !chamada(primeira)
        && trecho.split_whitespace().count() <= 5
        && trecho.chars().any(|c| c.is_ascii_digit() || "!@#$%&*^~".contains(c))
}

/// Palavras que terminam uma frase sobre senha sem ser a senha.
const NAO_E_SENHA: &[&str] = &[
    "obrigatória", "obrigatório", "opcional", "necessária", "temporária", "pessoal", "secreta", "forte", "fraca", "errada", "correta", "essa", "esta", "mesma", "outra",
];

/// Sem `:` nem `=`: a palavra seguinte, ou a que vem depois de "é", quando tem cara de senha.
/// Senha de gente também vale como palavra comum, se é o que encerra a linha ("a senha é abacaxi").
fn na_frase(depois: &str, humana: bool) -> bool {
    let mut ligado = false;
    let palavras: Vec<&str> = depois.split_whitespace().collect();
    // Depois de "é" vale até palavra comum; depois de um traço ou seta, só o que tem cara de senha.
    let mut verbo = false;
    for (i, palavra) in palavras.iter().take(8).enumerate() {
        let valor = palavra.trim_matches(|c: char| ".,;:\"'`()[]*".contains(c));
        let longo = valor.chars().count() >= 6
            && valor.chars().any(char::is_alphabetic)
            && valor.chars().any(|c| c.is_ascii_digit() || "!@#$%&*^~".contains(c))
            && !valor.contains(['/', '\\', '<', '{'])
            && !modelo(valor);
        let numero = ligado && valor.len() >= 4 && valor.bytes().all(|b| b.is_ascii_digit());
        let ultima = humana && verbo && i + 1 == palavras.len() && valor.chars().count() >= 4 && !modelo(valor) && !NAO_E_SENHA.contains(&valor.to_lowercase().as_str());
        if (i == 0 || ligado) && (longo || numero) || ultima {
            return true;
        }
        let p = palavra.to_lowercase();
        verbo = ["é", "eh", "is", "era", "será", "ficou", "->", "=>"].contains(&p.as_str());
        ligado = verbo || ["→", "-", "–", "—"].contains(&p.as_str());
    }
    false
}

/// Senha em linha de comando (`curl -u nome:senha`) e cabeçalho de autorização.
fn comando(linha: &str) -> Option<(usize, &'static str)> {
    let l = linha.to_ascii_lowercase();
    for (marca, precisa) in [("bearer ", ""), ("basic ", "authorization")] {
        for (pos, _) in l.match_indices(marca).filter(|_| l.contains(precisa)) {
            let resto = linha[pos + marca.len()..].trim_start();
            let valor = resto.split(|c: char| !(c.is_ascii_alphanumeric() || "._~+/=-".contains(c))).next().unwrap_or("");
            if valor.len() >= 12 && com_cara(valor) {
                return Some((pos, "token de autorização"));
            }
        }
    }
    let tem = |p: &[&str]| p.iter().any(|x| l.contains(x));
    let mut anterior = "";
    for (pos, p) in pedacos(linha, |c| !c.is_whitespace()) {
        let colada = p.strip_prefix("-p").is_some_and(|s| !s.is_empty() && !modelo(s));
        let depois_do_p = anterior == "-p" && !modelo(p);
        let achou = tem(&["sshpass"]) && (colada || depois_do_p)
            || tem(&["mysql", "mariadb"]) && colada
            || tem(&["docker login", "podman login"]) && depois_do_p
            || tem(&["net use"]) && tem(&["/user:"]) && !p.starts_with(['\\', '/']) && !p.ends_with(':') && com_cara(p) && !modelo(p);
        if achou {
            return Some((pos, "senha no comando"));
        }
        anterior = p;
    }
    if tem(&["curl", "wget"]) {
        let mut usuario = false;
        for (pos, p) in pedacos(linha, |c| !c.is_whitespace()) {
            let junto = p.strip_prefix("-u").filter(|r| !r.is_empty());
            let alvo = junto.or(usuario.then_some(p)).map(|v| v.trim_matches(['"', '\'']));
            if alvo.and_then(|v| v.split_once(':')).is_some_and(|(_, s)| !s.is_empty() && !s.starts_with("//") && !modelo(s)) {
                return Some((pos, "usuário e senha no comando"));
            }
            usuario = p == "-u" || p == "--user";
        }
    }
    None
}

/// "credenciais: nome / senha" e "login: nome / 123456".
fn par_de_acesso(linha: &str) -> Option<(usize, &'static str)> {
    let l = linha.to_lowercase();
    if !["credenc", "login", "acesso", "vpn", "usuário", "usuario"].iter().any(|p| l.contains(p)) {
        return None;
    }
    linha.match_indices(" / ").find_map(|(pos, _)| {
        let valor = linha[pos + 3..].split_whitespace().next().unwrap_or("").trim_matches(|c: char| ".,;:\"'`()|*".contains(c));
        let numero = valor.len() >= 4 && valor.bytes().all(|b| b.is_ascii_digit());
        let misto = valor.chars().count() >= 5 && valor.chars().any(char::is_alphabetic) && valor.chars().any(|c| c.is_ascii_digit() || "!@#$%&*^~".contains(c));
        ((numero || misto) && !modelo(valor) && !valor.contains(['/', '\\'])).then_some((pos, "usuário e senha"))
    })
}

/// "a chave da API é 9f8e…": um código comprido numa linha que fala em chave.
fn chave_citada(linha: &str) -> Option<(usize, &'static str)> {
    let l = linha.to_lowercase();
    if !pedacos(&l, char::is_alphabetic).any(|(_, p)| p == "chave" || p == "key") {
        return None;
    }
    pedacos(linha, |c| c.is_ascii_alphanumeric())
        .find(|(_, p)| p.len() >= 20 && p.bytes().any(|b| b.is_ascii_digit()) && p.bytes().any(|b| b.is_ascii_alphabetic()))
        .map(|(pos, _)| (pos, "chave"))
}

fn email(linha: &str) -> Option<(usize, &'static str)> {
    let l = linha.to_ascii_lowercase();
    for marca in [" arroba ", "(at)", "[at]"] {
        if let Some(pos) = l.find(marca) {
            let dominio = l[pos + marca.len()..].split_whitespace().next().unwrap_or("");
            if dominio.split('.').skip(1).any(|p| p.len() >= 2 && p.bytes().take(2).all(|b| b.is_ascii_alphabetic())) {
                return Some((pos, "e-mail"));
            }
        }
    }
    for (pos, _) in linha.match_indices('@') {
        let local = linha[..pos].rsplit(|c: char| !(c.is_ascii_alphanumeric() || "._%+-".contains(c))).next().unwrap_or("");
        let dominio = linha[pos + 1..].split(|c: char| !(c.is_ascii_alphanumeric() || ".-".contains(c))).next().unwrap_or("");
        // "com" depois de um ponto: `react@18.2.0` não é endereço.
        let com_final = dominio.split('.').skip(1).any(|p| p.len() >= 2 && p.bytes().take(2).all(|b| b.is_ascii_alphabetic()));
        if !local.is_empty() && com_final && !["git", "noreply", "no-reply"].contains(&local) {
            return Some((pos - local.len(), "e-mail"));
        }
    }
    None
}

/// `(65) 99999-1234`, `+55 65 ...`, `99999-1234` e número citado como telefone.
fn telefone(linha: &str) -> Option<(usize, &'static str)> {
    let achou = |pos: usize| Some((pos, "telefone"));
    let formato = |s: &str| s.chars().map(|c| if c.is_ascii_digit() { 'd' } else { c }).collect::<String>();
    for (pos, _) in linha.match_indices('(') {
        let f = formato(&linha[pos..].chars().take(16).collect::<String>());
        if let Some(n) = f.strip_prefix("(dd)").map(str::trim_start)
            && ["ddddd-dddd", "dddd-dddd", "ddddddddd", "dddd dddd", "ddddd dddd"].iter().any(|m| n.starts_with(m))
        {
            return achou(pos);
        }
    }
    for (pos, _) in linha.match_indices("+55") {
        let digitos = linha[pos + 3..].chars().take_while(|c| c.is_ascii_digit() || " ()-.".contains(*c)).filter(char::is_ascii_digit).count();
        if digitos >= 10 {
            return achou(pos);
        }
    }
    let l = linha.to_lowercase();
    let citado = ["telefone", "celular", "whatsapp", "fone:"].iter().any(|p| l.contains(p));
    for (pos, p) in pedacos(linha, |c| c.is_ascii_digit() || c == '-') {
        let f = formato(p.trim_matches('-'));
        if (f == "ddddd-dddd" && p.trim_start_matches('-').starts_with('9')) || (citado && f.matches('d').count() >= 8) {
            return achou(pos);
        }
    }
    None
}

fn digito(digitos: &[u32], pesos: impl Iterator<Item = u32>) -> u32 {
    let resto = digitos.iter().zip(pesos).map(|(d, p)| d * p).sum::<u32>() % 11;
    if resto < 2 { 0 } else { 11 - resto }
}

fn cpf_ou_nis(n: &str) -> bool {
    let d: Vec<u32> = n.chars().filter_map(|c| c.to_digit(10)).collect();
    if d.len() != 11 || d.iter().all(|x| *x == d[0]) {
        return false;
    }
    let cpf = digito(&d[..9], (2..=10).rev()) == d[9] && digito(&d[..10], (2..=11).rev()) == d[10];
    let nis = digito(&d[..10], [3, 2, 9, 8, 7, 6, 5, 4, 3, 2].into_iter()) == d[10];
    cpf || nis
}

/// CPF, NIS, código familiar, RG, número de benefício e data de nascimento.
fn documento(linha: &str) -> Option<(usize, &'static str)> {
    let l = linha.to_lowercase();
    let citado = pedacos(&l, char::is_alphanumeric).any(|(_, p)| p == "cpf" || p == "nis");
    let familiar = ["código familiar", "codigo familiar", "cod. familiar", "codfamiliar"].iter().any(|p| l.contains(p));
    for (pos, p) in pedacos(linha, |c| c.is_ascii_digit() || c == '.' || c == '-') {
        let p = p.trim_matches(['.', '-']);
        let formato: String = p.chars().map(|c| if c.is_ascii_digit() { 'd' } else { c }).collect();
        let n = formato.matches('d').count();
        if familiar && n >= 8 {
            return Some((pos, "código familiar"));
        }
        if ["ddd.ddd.ddd-dd", "ddddddddd-dd", "ddd.ddddd.dd-d", "ddd.ddd.ddd-d"].contains(&formato.as_str()) || (n == 11 && formato.len() == 11 && (citado || cpf_ou_nis(p))) {
            return Some((pos, "documento"));
        }
    }
    // Separado por espaços: "529 982 247 25".
    for (pos, p) in pedacos(linha, |c| c.is_ascii_digit() || " .-".contains(c)) {
        let p = p.trim_matches([' ', '.', '-']);
        let formato: String = p.chars().map(|c| if c.is_ascii_digit() { 'd' } else { c }).collect();
        if formato.matches('d').count() == 11 && (citado || formato == "ddd ddd ddd dd" && cpf_ou_nis(p)) {
            return Some((pos, "documento"));
        }
    }
    let rg = pedacos(&l, char::is_alphanumeric).any(|(_, p)| p == "rg");
    let nascimento = ["nascid", "nascimento", "nasc."].iter().any(|p| l.contains(p));
    for (pos, p) in pedacos(linha, |c| c.is_ascii_digit() || "./-".contains(c)) {
        let formato: String = p.trim_matches(['.', '-', '/']).chars().map(|c| if c.is_ascii_digit() { 'd' } else { c }).collect();
        if rg && !formato.contains('/') && formato.matches('d').count() >= 5 {
            return Some((pos, "RG"));
        }
        if nascimento && formato == "dd/dd/dddd" {
            return Some((pos, "data de nascimento"));
        }
    }
    None
}

/// `Nome: ...`, `Endereço: ...` e `Beneficiário: ...` em texto do SISCAD.
fn campo_pessoal(linha: &str) -> Option<(usize, &'static str)> {
    let limpa = linha.trim_start_matches(|c: char| c.is_whitespace() || "-*#>".contains(c));
    let (campo, valor) = limpa.split_once(':')?;
    let campo = campo.trim_end_matches('*').trim().to_lowercase();
    let valor = valor.trim_start_matches(['*', ' ']);
    let pessoal = ["nome", "endereço", "endereco", "beneficiário", "beneficiario"].contains(&campo.as_str());
    (pessoal && !valor.is_empty() && !modelo(valor)).then(|| (linha.len() - limpa.len(), "dado pessoal"))
}
