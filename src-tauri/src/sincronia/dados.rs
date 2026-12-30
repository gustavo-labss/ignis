//! O que é do usuário na pasta do IGNIS, no formato em que vai para a nuvem, e a volta.
//! Também guarda separado o que é de cada conta usada neste computador.

use super::juntar::{marcas_servem, montar_bot, partes_do_bot, Arquivos, ARQUIVADAS};
use crate::{arquivos_md::safe_name, board::is_date, board::MARCAS, bot::bot_dir, safe_token, texto};
use std::collections::BTreeSet;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

/// Um documento da nuvem tem no máximo 1 MB.
const MAX_BYTES: u64 = 900_000;
/// Arquivos de um bot que valem em qualquer computador. O resto (sessão, navegador, permissões) é só deste.
const DO_BOT: [&str; 3] = ["bot.md", "memoria.md", "historico.json"];
/// Campo do bot que só vale neste computador, e o que diz aos outros de que projeto ele é.
const PASTA: &str = "pasta";
const ORIGEM: &str = "origem";

#[derive(Default)]
pub struct Retrato {
    pub arquivos: Arquivos,
    /// Existem, mas não dá para levar (não são texto ou são grandes demais). Ficam como estão nos dois lados.
    pub de_fora: BTreeSet<String>,
}

/// É um dado que esta versão do IGNIS sabe juntar?
pub fn conhecido(nome: &str) -> bool {
    let md = |n: &str| n.strip_suffix(".md").map(str::to_string);
    if ["kanban.json", MARCAS, "perfis.json", ARQUIVADAS].contains(&nome) {
        return true;
    }
    match nome.split('/').collect::<Vec<_>>()[..] {
        ["daily", n] => md(n).is_some_and(|d| is_date(&d)),
        ["notas", n] => md(n).is_some_and(|i| safe_token(&i, 64)),
        ["skills", n] => md(n).is_some_and(|s| safe_name(&s)),
        ["quadros", n] => n.strip_suffix(".json").is_some_and(|i| safe_token(i, 64)),
        ["preferencias", n] => n.strip_suffix(".json").is_some_and(|p| safe_token(p, 40)),
        ["bots", id, n] => DO_BOT.contains(&n) && bot_dir(Path::new(""), id).is_ok(),
        _ => false,
    }
}

/// Onde o arquivo fica neste computador. A lista de arquivadas e as preferências não são arquivos daqui.
fn caminho(base: &Path, nome: &str) -> Option<PathBuf> {
    if !conhecido(nome) || nome == ARQUIVADAS || nome.starts_with("preferencias/") {
        return None;
    }
    let normal = base.join(nome);
    if let Some(id) = nome.strip_prefix("notas/") {
        let arquivada = base.join("notas/arquivadas").join(id);
        return Some(if arquivada.exists() { arquivada } else { normal });
    }
    Some(normal)
}

/// Erro de leitura interrompe tudo: um arquivo preso por outro programa não pode parecer apagado.
fn listar(dir: &Path) -> Result<Vec<String>, String> {
    let entradas = match fs::read_dir(dir) {
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
        r => r.map_err(|e| format!("{}: {e}", dir.display()))?,
    };
    let mut nomes = Vec::new();
    for e in entradas {
        if let Some(n) = e.map_err(|e| e.to_string())?.file_name().to_str() {
            nomes.push(n.to_string());
        }
    }
    Ok(nomes)
}

fn ler(caminho: &Path) -> Result<Option<Result<String, ()>>, String> {
    let erro = |e: std::io::Error| format!("{}: {e}", caminho.display());
    let meta = match fs::metadata(caminho) {
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
        r => r.map_err(erro)?,
    };
    if !meta.is_file() {
        return Ok(None);
    }
    if meta.len() > MAX_BYTES {
        return Ok(Some(Err(())));
    }
    Ok(Some(texto::decode(&fs::read(caminho).map_err(erro)?).map(|t| t.0).ok_or(())))
}

pub fn retrato(base: &Path) -> Result<Retrato, String> {
    let mut nomes: Vec<String> = vec!["kanban.json".into(), MARCAS.into(), "perfis.json".into()];
    for dir in ["daily", "notas", "skills", "quadros"] {
        nomes.extend(listar(&base.join(dir))?.into_iter().map(|n| format!("{dir}/{n}")));
    }
    let arquivadas: Vec<String> = listar(&base.join("notas/arquivadas"))?.into_iter().filter(|n| conhecido(&format!("notas/{n}"))).collect();
    nomes.extend(arquivadas.iter().map(|n| format!("notas/{n}")));
    for id in listar(&base.join("bots"))? {
        if base.join("bots").join(&id).join("bot.md").is_file() {
            nomes.extend(DO_BOT.iter().map(|f| format!("bots/{id}/{f}")));
        }
    }
    let mut out = Retrato::default();
    for nome in nomes {
        let Some(caminho) = caminho(base, &nome) else { continue };
        match ler(&caminho)? {
            Some(Ok(texto)) => {
                let texto = if nome.ends_with("/bot.md") { sem_pasta(&texto) } else { texto };
                out.arquivos.insert(nome, texto);
            }
            // O arquivo de marcas tem regra própria, a de `aplicar`: ele não entra em `de_fora`,
            // que deixaria a versão da nuvem virar a comum e apagar o que o outro computador marcou.
            Some(Err(())) if nome == MARCAS => {}
            Some(Err(())) => {
                out.de_fora.insert(nome);
            }
            None => {}
        }
    }
    let ids: BTreeSet<&str> = arquivadas.iter().filter_map(|n| n.strip_suffix(".md")).collect();
    if !ids.is_empty() {
        out.arquivos.insert(ARQUIVADAS.into(), ids.iter().map(|i| format!("{i}\n")).collect());
    }
    Ok(out)
}

/// O bot como os outros computadores veem: sem a pasta daqui, mas com o nome do projeto dela.
pub fn sem_pasta(bot: &str) -> String {
    let (mut campos, funcao) = partes_do_bot(bot);
    if campos.is_empty() {
        return bot.to_string();
    }
    let pasta = campos.iter_mut().find(|(k, _)| k == PASTA).map(|(_, v)| std::mem::take(v)).unwrap_or_default();
    let nome = pasta.trim_end_matches(['/', '\\']).rsplit(['/', '\\']).next().unwrap_or("").to_string();
    match campos.iter_mut().find(|(k, _)| k == ORIGEM) {
        Some((_, v)) if v.is_empty() => *v = nome,
        Some(_) => {}
        None => campos.push((ORIGEM.into(), nome)),
    }
    montar_bot(&campos, &funcao)
}

/// Devolve ao bot que veio da nuvem a pasta que ele tem neste computador.
fn com_pasta(bot: &str, daqui: Option<&str>) -> String {
    let (mut campos, funcao) = partes_do_bot(bot);
    let pasta = daqui.map(partes_do_bot).and_then(|(c, _)| c.into_iter().find(|(k, _)| k == PASTA)).map(|(_, v)| v).unwrap_or_default();
    if let Some((_, v)) = campos.iter_mut().find(|(k, _)| k == PASTA) {
        *v = pasta;
    }
    montar_bot(&campos, &funcao)
}

fn trocar(arquivo: &Path, texto: &str) -> Result<(), String> {
    let erro = |e: std::io::Error| format!("{}: {e}", arquivo.display());
    fs::create_dir_all(arquivo.parent().ok_or("Caminho inválido")?).map_err(erro)?;
    let mut tmp = arquivo.as_os_str().to_owned();
    tmp.push(".tmp");
    fs::write(&tmp, texto).map_err(erro)?;
    fs::rename(&tmp, arquivo).map_err(erro)
}

/// Grava neste computador o que mudou de `antes` para `depois`. Devolve o que mudou e os avisos ao usuário.
/// Se um arquivo já não é o de `antes` (alguém escreveu nesse meio-tempo), para com `MUDOU` e nada dele se perde.
pub fn aplicar(base: &Path, antes: &Arquivos, depois: &Arquivos) -> Result<(Vec<String>, Vec<String>), String> {
    let nomes: BTreeSet<&String> = antes.keys().chain(depois.keys()).filter(|n| antes.get(*n) != depois.get(*n)).collect();
    let (mut mudou, mut avisos) = (Vec::new(), Vec::new());
    for nome in &nomes {
        let Some(arquivo) = caminho(base, nome) else { continue };
        let lido = ler(&arquivo)?;
        let existe = lido.is_some();
        let atual = lido.and_then(Result::ok);
        let comparavel = atual.as_deref().map(|t| if nome.ends_with("/bot.md") { sem_pasta(t) } else { t.to_string() });
        if comparavel.as_ref() != antes.get(*nome) {
            return Err(super::MUDOU.into());
        }
        // Uma regra só para o arquivo de marcas que não dá para ler (ver `marcas_servem`): havendo
        // versão boa para pôr no lugar, ele vai antes para `excluidos` e o usuário fica sabendo onde;
        // sem ela, fica exatamente onde está, com o aviso da tela.
        if *nome == MARCAS && existe && !marcas_servem(atual.as_deref()) {
            match depois.get(*nome) {
                Some(_) => avisos.push(guardar_quebrado(base, &arquivo)?),
                None => continue,
            }
        }
        mudou.push((*nome).clone());
        match depois.get(*nome) {
            Some(texto) if nome.ends_with("/bot.md") => trocar(&arquivo, &com_pasta(texto, atual.as_deref()))?,
            Some(texto) => trocar(&arquivo, texto)?,
            // O bot sai inteiro, mais abaixo.
            None if nome.starts_with("bots/") => {}
            None => tirar_arquivo(base, nome, &arquivo)?,
        }
        if let (true, None, Some(id)) = (nome.ends_with("/bot.md"), depois.get(*nome), nome.split('/').nth(1)) {
            tirar_bot(base, id)?;
        }
    }
    if antes.get(ARQUIVADAS) != depois.get(ARQUIVADAS) {
        if arquivar(base, depois.get(ARQUIVADAS).map_or("", String::as_str))? {
            mudou.push(ARQUIVADAS.into());
        }
    }
    Ok((mudou, avisos))
}

/// Leva o arquivo de marcas que não dá para ler inteiro para `excluidos`, antes de a versão boa
/// entrar no lugar dele. Devolve o aviso que diz o que houve e onde ele ficou.
fn guardar_quebrado(base: &Path, arquivo: &Path) -> Result<String, String> {
    let agora = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis());
    let nome = format!("kanban-marcas-quebrado-{agora}.json");
    let destino = base.join(EXCLUIDOS).join(&nome);
    fs::create_dir_all(destino.parent().ok_or("Caminho inválido")?).map_err(|e| e.to_string())?;
    fs::copy(arquivo, &destino).map(|_| ()).map_err(|e| format!("Não consegui guardar o {MARCAS} que não deu para ler: {e}"))?;
    Ok(format!("Não consegui ler o {MARCAS} e pus no lugar dele a última versão boa. O arquivo de antes ficou em {EXCLUIDOS}/{nome}."))
}

/// O que foi excluído no outro computador sai daqui, mas fica guardado em `excluidos`.
fn tirar_arquivo(base: &Path, nome: &str, arquivo: &Path) -> Result<(), String> {
    let destino = base.join(EXCLUIDOS).join(nome);
    fs::create_dir_all(destino.parent().ok_or("Caminho inválido")?).map_err(|e| e.to_string())?;
    fs::rename(arquivo, destino).map_err(|e| format!("Não consegui tirar {nome}, excluído no outro computador: {e}"))
}

/// Um bot excluído no outro computador vai para a pasta dos excluídos, com o navegador e o histórico dele.
fn tirar_bot(base: &Path, id: &str) -> Result<(), String> {
    let (de, para) = (base.join("bots").join(id), base.join("bots-excluidos").join(id));
    fs::create_dir_all(base.join("bots-excluidos")).map_err(|e| e.to_string())?;
    let _ = fs::remove_dir_all(&para);
    fs::rename(de, para).map_err(|e| format!("Não consegui tirar um bot excluído no outro computador: {e}"))
}

/// Deixa arquivadas exatamente as anotações da lista.
fn arquivar(base: &Path, lista: &str) -> Result<bool, String> {
    let querem: BTreeSet<String> = lista.lines().map(|l| format!("{l}.md")).filter(|n| conhecido(&format!("notas/{n}"))).collect();
    let (fora, dentro) = (base.join("notas"), base.join("notas/arquivadas"));
    let mut mudou = false;
    let mut mover = |de: &Path, para: &Path, nome: &String| -> Result<(), String> {
        if de.join(nome).is_file() {
            fs::create_dir_all(para).map_err(|e| e.to_string())?;
            fs::rename(de.join(nome), para.join(nome)).map_err(|e| e.to_string())?;
            mudou = true;
        }
        Ok(())
    };
    for nome in &querem {
        mover(&fora, &dentro, nome)?;
    }
    for nome in listar(&dentro)?.iter().filter(|n| conhecido(&format!("notas/{n}")) && !querem.contains(*n)) {
        mover(&dentro, &fora, nome)?;
    }
    Ok(mudou)
}

// ---------- O que é de cada conta ----------

const EXCLUIDOS: &str = "excluidos";
const DA_CONTA: [&str; 13] = [EXCLUIDOS, "kanban.json", MARCAS, "anexos-kanban", "daily", "notas", "skills", "quadros", "quadros-excluidos", "bots", "bots-excluidos", "perfis.json", "importados.txt"];
/// Pasta do que foi feito sem entrar em conta nenhuma.
pub const SEM_CONTA: &str = "sem-conta";

pub fn guardado(base: &Path, conta: &str) -> PathBuf {
    base.join("contas").join(conta)
}

/// Há algo do usuário na pasta em uso?
pub fn tem_dados(base: &Path) -> bool {
    retrato(base).is_ok_and(|r| !r.arquivos.is_empty())
}

/// Guarda o que está em uso como sendo de `de` e põe em uso o que é de `para`. Se algo falhar no meio, volta atrás.
pub fn trocar_conta(base: &Path, de: &str, para: &str) -> Result<(), String> {
    let mut passos: Vec<(PathBuf, PathBuf)> = Vec::new();
    for (origem, destino) in [(base.to_path_buf(), guardado(base, de)), (guardado(base, para), base.to_path_buf())] {
        passos.extend(DA_CONTA.iter().map(|n| (origem.join(n), destino.join(n))));
    }
    fs::create_dir_all(guardado(base, de)).map_err(|e| e.to_string())?;
    let mut feitos: Vec<(PathBuf, PathBuf)> = Vec::new();
    for (origem, destino) in passos {
        if !origem.exists() {
            continue;
        }
        let r = if destino.exists() { Err(format!("{} já existe", destino.display())) } else { fs::rename(&origem, &destino).map_err(|e| e.to_string()) };
        if let Err(e) = r {
            for (o, d) in feitos.iter().rev() {
                let _ = fs::rename(d, o);
            }
            return Err(format!("Não consegui trocar de conta: {e}. Feche os terminais e os navegadores dos bots e tente de novo"));
        }
        feitos.push((origem, destino));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pasta(nome: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("ignis-dados-{nome}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }
    fn poe(base: &Path, nome: &str, texto: &str) {
        trocar(&base.join(nome), texto).unwrap();
    }

    #[test]
    fn so_leva_o_que_e_do_usuario() {
        for bom in ["kanban.json", MARCAS, "daily/2026-12-28.md", "notas/a1.md", "skills/revisão de PR.md", "bots/x1/bot.md", "bots/x1/historico.json", "quadros/q1.json", "preferencias/tema.json"] {
            assert!(conhecido(bom), "{bom}");
        }
        for ruim in ["", "../x.md", "notas/../../x.md", "notas/a/b.md", "bots/x/estado.json", "bots/../bot.md", "bots/x/navegador/Cookies", "bots/x/anexos/1-0-foto.png", "skills/con.md", "claude-settings.json", "daily/x.md", "notas\\x.md", "quadros/q1.tmp", "quadros/a/b.json"] {
            assert!(!conhecido(ruim), "{ruim}");
        }
    }

    #[test]
    fn vai_e_volta_sem_a_pasta_deste_computador() {
        let d = pasta("ida");
        poe(&d, "notas/a.md", "A");
        poe(&d, "notas/arquivadas/b.md", "B");
        poe(&d, "skills/s.md", "S");
        poe(&d, "bots/x/bot.md", "---\nnome: CTO\npasta: C:/Users/g/projetos/siscad-v1\n---\n\nfaz\n");
        poe(&d, "bots/x/estado.json", "{}");
        // Imagem anexada a uma mensagem: fica só neste computador, e não entra na contagem abaixo.
        poe(&d, "bots/x/anexos/1-0-foto.png", "imagem");
        poe(&d, "bots/travas.git/pre-commit", "x");
        let r = retrato(&d).unwrap().arquivos;
        assert_eq!(r["bots/x/bot.md"], "---\nnome: CTO\npasta:\norigem: siscad-v1\n---\n\nfaz\n");
        assert_eq!((r[ARQUIVADAS].as_str(), r["notas/b.md"].as_str(), r.len()), ("b\n", "B", 5));

        let mut n = r.clone();
        n.insert("bots/x/bot.md".into(), r["bots/x/bot.md"].replace("CTO", "Chefe"));
        n.insert("bots/y/bot.md".into(), "---\nnome: Y\npasta:\norigem: outro\n---\n\ny\n".into());
        n.insert(ARQUIVADAS.into(), "a\n".into());
        n.remove("skills/s.md");
        assert!(!aplicar(&d, &r, &n).unwrap().0.is_empty());
        let bot = fs::read_to_string(d.join("bots/x/bot.md")).unwrap();
        assert!(bot.contains("nome: Chefe") && bot.contains("pasta: C:/Users/g/projetos/siscad-v1"), "{bot}");
        assert!(fs::read_to_string(d.join("bots/y/bot.md")).unwrap().contains("pasta:\n"));
        assert!(d.join("notas/arquivadas/a.md").is_file() && d.join("notas/b.md").is_file() && !d.join("skills/s.md").exists());
        assert_eq!(fs::read_to_string(d.join("excluidos/skills/s.md")).unwrap(), "S");
        assert_eq!(retrato(&d).unwrap().arquivos, n);

        // Excluído no outro computador: sai da lista, mas fica guardado.
        let mut m = n.clone();
        m.remove("bots/x/bot.md");
        aplicar(&d, &n, &m).unwrap();
        assert!(!d.join("bots/x").exists() && d.join("bots-excluidos/x/estado.json").is_file());
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn nao_passa_por_cima_do_que_mudou_no_meio() {
        let d = pasta("meio");
        poe(&d, "notas/a.md", "1");
        let r = retrato(&d).unwrap().arquivos;
        poe(&d, "notas/a.md", "2");
        let mut n = r.clone();
        n.insert("notas/a.md".into(), "3".into());
        assert_eq!(aplicar(&d, &r, &n), Err(super::super::MUDOU.to_string()));
        assert_eq!(fs::read_to_string(d.join("notas/a.md")).unwrap(), "2");
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn o_que_nao_e_texto_fica_de_fora_sem_parecer_apagado() {
        let d = pasta("binario");
        fs::create_dir_all(d.join("skills")).unwrap();
        fs::write(d.join("skills/x.md"), [0u8, 159, 146, 150, 0, 1]).unwrap();
        let r = retrato(&d).unwrap();
        assert!(r.arquivos.is_empty() && r.de_fora.contains("skills/x.md"));
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn cada_conta_tem_o_seu() {
        let d = pasta("contas");
        poe(&d, "notas/a.md", "da ana");
        poe(&d, "usage.json", "do computador");
        trocar_conta(&d, "1", "2").unwrap();
        assert!(!tem_dados(&d) && d.join("usage.json").is_file());
        poe(&d, "notas/b.md", "do beto");
        trocar_conta(&d, "2", "1").unwrap();
        assert_eq!(retrato(&d).unwrap().arquivos.keys().collect::<Vec<_>>(), ["notas/a.md"]);
        // Não deu para mover tudo: volta como estava.
        poe(&guardado(&d, "1"), "notas/velha.md", "x");
        assert!(trocar_conta(&d, "1", "2").is_err());
        assert_eq!(retrato(&d).unwrap().arquivos.keys().collect::<Vec<_>>(), ["notas/a.md"]);
        let _ = fs::remove_dir_all(&d);
    }
}
