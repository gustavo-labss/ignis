//! O que é do usuário na pasta do IGNIS, já nos nomes e no formato do espelho.
//! É uma lista do que pode: o que não está aqui não vai, e o desconhecido aparece no relatório.
//! Vai só o da conta em uso, que é o que está na raiz. O que é de outras contas e o que foi
//! excluído ficam neste computador: o que entra no histórico do git não sai mais.

use super::{cards, nomes, Fora};
use crate::{sincronia::sem_pasta, texto};
use serde_json::{Map, Value};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::io::ErrorKind;
use std::path::Path;

const MAX_BYTES: u64 = 5_000_000;
/// De cada bot só estes dois saem.
const DO_BOT: [&str; 2] = ["bot.md", "memoria.md"];
/// O que se sabe que existe num bot e nunca sai (conversas, permissões, sessão).
const DO_BOT_NUNCA: [&str; 8] = ["historico.json", "estado.json", "sistema.md", "permissoes.json", "mcp.json", "navegador", "navegador.json", "anexos"];
/// O que se sabe que existe na pasta do IGNIS e nunca sai, além das imagens (avisadas à parte).
const NUNCA: [&str; 20] = [
    "contas-claude", "conta.json", "nuvem.json", "copias", "sincronia", "plugin", "sem-hooks", "migrado.json", "statusline.ps1",
    "status.json", "importados.txt", "scripts", "mcp.json", "permissoes.json", "navegador", "navegador.json", super::PASTA, super::LIBERADOS, super::PASTAS, "contas-claude-excluidas",
];
const LIDOS: [&str; 7] = ["bots", "kanban.json", "kanban-marcas.json", "skills", "notas", "daily", "quadros"];
/// Ficam de fora por decisão do usuário, e o relatório diz.
const SO_DAQUI: [(&str, &str); 4] = [
    ("contas", "Outras contas deste computador não vão: o repositório leva só a conta em uso"),
    ("excluidos", "Excluídos não vão"),
    ("bots-excluidos", "Excluídos não vão"),
    ("quadros-excluidos", "Excluídos não vão"),
];

pub struct Arquivo {
    /// De onde veio, como o relatório mostra.
    pub origem: String,
    pub texto: String,
    /// Grupo e repositório do bot: dizem se o texto é do SISCAD mesmo sem ele citar.
    pub contexto: String,
}

#[derive(Default)]
pub struct Coleta {
    /// Caminho no espelho → conteúdo.
    pub arquivos: BTreeMap<String, Arquivo>,
    pub fora: Vec<Fora>,
    /// O que não deu para ler: a versão anterior fica. (começo do caminho, trecho que ele contém)
    pub manter: Vec<(String, String)>,
}

impl Coleta {
    fn por(&mut self, destino: String, origem: impl Into<String>, texto: String) {
        self.arquivos.insert(destino, Arquivo { origem: origem.into(), texto, contexto: String::new() });
    }
    fn fora(&mut self, arquivo: impl Into<String>, motivo: impl Into<String>) {
        self.fora.push(Fora { arquivo: arquivo.into(), motivo: motivo.into() });
    }
    fn manter(&mut self, comeco: &str, contem: &str) {
        self.manter.push((comeco.into(), contem.into()));
    }
}

enum Lido {
    Nada,
    Texto(String),
    Preso(String),
}

fn ler(caminho: &Path) -> Lido {
    let meta = match fs::metadata(caminho) {
        Err(e) if e.kind() == ErrorKind::NotFound => return Lido::Nada,
        Err(e) => return Lido::Preso(format!("Não consegui ler: {e}")),
        Ok(m) => m,
    };
    if !meta.is_file() {
        return Lido::Nada;
    }
    if meta.len() > MAX_BYTES {
        return Lido::Preso("Grande demais".into());
    }
    match fs::read(caminho) {
        Err(e) => Lido::Preso(format!("Não consegui ler: {e}")),
        Ok(b) => texto::decode(&b).map_or(Lido::Preso("Não é um arquivo de texto".into()), |t| Lido::Texto(t.0)),
    }
}

/// Nomes de uma pasta, em ordem. Pasta que não dá para listar interrompe tudo: não pode parecer vazia.
fn listar(dir: &Path) -> Result<Vec<String>, String> {
    let erro = |e: std::io::Error| format!("{}: {e}", dir.display());
    let entradas = match fs::read_dir(dir) {
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
        r => r.map_err(erro)?,
    };
    let mut nomes = Vec::new();
    for e in entradas {
        match e.map_err(erro)?.file_name().into_string() {
            Ok(n) => nomes.push(n),
            Err(n) => return Err(format!("Nome de arquivo que não dá para ler: {n:?}")),
        }
    }
    nomes.sort();
    Ok(nomes)
}

/// Lê um arquivo e o põe no espelho; o que não der para ler fica registrado.
fn copiar(c: &mut Coleta, caminho: &Path, origem: String, destino: String, mudar: impl Fn(String) -> String) {
    match ler(caminho) {
        Lido::Nada => {}
        Lido::Texto(t) => c.por(destino, origem, mudar(t)),
        Lido::Preso(m) => {
            c.manter(&destino, "");
            c.fora(origem, m);
        }
    }
}

fn bloco_json(t: String) -> String {
    format!("```json\n{t}\n```\n")
}

pub fn coletar(base: &Path, preferencias: Option<&BTreeMap<String, String>>) -> Result<Coleta, String> {
    let mut c = Coleta::default();
    let mut projetos = Projetos::default();
    bots(&mut c, base, &mut projetos)?;
    quadro(&mut c, base, &mut projetos)?;
    for (nome, p) in &projetos.0 {
        if p.origens.is_empty() && p.skills.is_empty() {
            continue;
        }
        let lista = |s: &BTreeSet<String>| s.iter().map(|i| format!("- {i}\n")).collect::<String>();
        let texto = format!("# {}\n\n## Repositório de origem\n\n{}\n## Skills dos bots\n\n{}", p.nome, lista(&p.origens), lista(&p.skills));
        c.por(format!("projetos/{nome}/projeto.md"), format!("projeto {}", p.nome), texto);
    }
    for pasta in ["skills", "notas", "notas/arquivadas", "daily"] {
        for n in listar(&base.join(pasta))?.into_iter().filter(|n| n.ends_with(".md")) {
            copiar(&mut c, &base.join(pasta).join(&n), format!("{pasta}/{n}"), format!("{pasta}/{n}"), |t| t);
        }
    }
    for n in listar(&base.join("quadros"))? {
        if let Some(nome) = n.strip_suffix(".json") {
            copiar(&mut c, &base.join("quadros").join(&n), format!("quadros/{n}"), format!("quadros/{nome}.md"), bloco_json);
        }
    }
    copiar(&mut c, &base.join("perfis.json"), "perfis.json".into(), "config/perfis.md".into(), bloco_json);
    if let Some(p) = preferencias {
        let texto = serde_json::to_string(p).map_err(|e| e.to_string())?;
        c.por("config/preferencias.md".into(), "preferências", bloco_json(texto));
    }
    let imagens = contar(&base.join("anexos-kanban"))?;
    if imagens > 0 {
        c.fora("anexos-kanban", format!("{imagens} imagem(ns) dos cards: falta decidir se vão para o repositório"));
    }
    for (pasta, motivo) in SO_DAQUI {
        if contar(&base.join(pasta))? > 0 {
            c.fora(pasta, motivo);
        }
    }
    for n in listar(base)? {
        let conhecido = LIDOS.contains(&n.as_str())
            || NUNCA.contains(&n.as_str())
            || SO_DAQUI.iter().any(|(p, _)| *p == n)
            || ["anexos-kanban", "perfis.json"].contains(&n.as_str());
        if !conhecido && !n.starts_with("claude-settings-") && !n.ends_with(".tmp") {
            c.fora(n, "Não está na lista do que vai");
        }
    }
    // Um checkout feito à mão não pode trocar o fim de linha: a volta lê os bytes como saíram.
    c.por(".gitattributes".into(), ".gitattributes", "* -text\n".into());
    c.por("README.md".into(), "README.md", "# Dados do IGNIS\n\nCópia em `.md` dos bots, skills, anotações e cards. Gerada pelo IGNIS; o formato é a versão 1.\nSem conversas, senhas ou chaves.\n".into());
    Ok(c)
}

fn contar(dir: &Path) -> Result<usize, String> {
    let mut n = 0;
    for nome in listar(dir)? {
        let p = dir.join(nome);
        n += if p.is_dir() { contar(&p)? } else { 1 };
    }
    Ok(n)
}

#[derive(Default)]
struct Projeto {
    nome: String,
    origens: BTreeSet<String>,
    skills: BTreeSet<String>,
}

/// Pasta → projeto. "Siscad" e "siscad" caem na mesma pasta: no Windows e no Mac seriam a mesma.
#[derive(Default)]
struct Projetos(BTreeMap<String, Projeto>);

impl Projetos {
    fn pasta(&mut self, nome: &str, vazio: &str) -> String {
        let pasta = if nome.is_empty() { vazio.to_string() } else { nomes::limpo(nome) };
        let achada = self.0.keys().find(|k| k.to_lowercase() == pasta.to_lowercase()).cloned();
        achada.unwrap_or_else(|| {
            let nome = if nome.is_empty() { vazio } else { nome };
            self.0.insert(pasta.clone(), Projeto { nome: nome.into(), ..Default::default() });
            pasta
        })
    }
}

/// Valor de um campo do cabeçalho do bot.
fn campo<'a>(bot: &'a str, nome: &str) -> &'a str {
    bot.lines().skip(1).take_while(|l| *l != "---").find_map(|l| l.split_once(':').filter(|(k, _)| k.trim() == nome)).map_or("", |(_, v)| v.trim())
}

fn bots(c: &mut Coleta, dir: &Path, projetos: &mut Projetos) -> Result<(), String> {
    for id in listar(&dir.join("bots"))? {
        let pasta = dir.join("bots").join(&id);
        if !pasta.is_dir() {
            continue;
        }
        let origem = format!("bots/{id}");
        let texto = match ler(&pasta.join("bot.md")) {
            Lido::Texto(t) => sem_pasta(&t),
            Lido::Nada => continue,
            Lido::Preso(m) => {
                c.manter("", &format!("--{id}/"));
                c.fora(format!("{origem}/bot.md"), m);
                continue;
            }
        };
        let (grupo, repo, nome) = (campo(&texto, "grupo"), campo(&texto, "origem"), campo(&texto, "nome"));
        let chave = projetos.pasta(if grupo.is_empty() { repo } else { grupo }, "_geral");
        if let Some(p) = projetos.0.get_mut(&chave) {
            if !repo.is_empty() {
                p.origens.insert(repo.into());
            }
            p.skills.extend(campo(&texto, "skills").split(',').map(str::trim).filter(|s| !s.is_empty()).map(String::from));
        }
        let destino = format!("projetos/{chave}/bots/{}--{id}", nomes::limpo(if nome.is_empty() { &id } else { nome }));
        let contexto = format!("{grupo} {repo}");
        c.por(format!("{destino}/bot.md"), format!("{origem}/bot.md"), texto);
        copiar(c, &pasta.join("memoria.md"), format!("{origem}/memoria.md"), format!("{destino}/memoria.md"), |t| t);
        for f in DO_BOT {
            if let Some(a) = c.arquivos.get_mut(&format!("{destino}/{f}")) {
                a.contexto.clone_from(&contexto);
            }
        }
        for n in listar(&pasta)? {
            if !DO_BOT.contains(&n.as_str()) && !DO_BOT_NUNCA.contains(&n.as_str()) && !n.ends_with(".tmp") {
                c.fora(format!("{origem}/{n}"), "Não está na lista do que vai");
            }
        }
    }
    Ok(())
}

fn objetos(texto: &str) -> Option<Vec<Map<String, Value>>> {
    match serde_json::from_str::<Value>(texto).ok()?.get_mut("cards")?.take() {
        Value::Array(a) => Some(a.into_iter().filter_map(|v| match v { Value::Object(o) => Some(o), _ => None }).collect()),
        _ => None,
    }
}

fn quadro(c: &mut Coleta, dir: &Path, projetos: &mut Projetos) -> Result<(), String> {
    let ler_lista = |nome: &str| match ler(&dir.join(nome)) {
        Lido::Nada => Ok(Vec::new()),
        Lido::Texto(t) => objetos(&t).ok_or_else(|| "O arquivo está quebrado".to_string()),
        Lido::Preso(m) => Err(m),
    };
    let (lista, marcas) = match (ler_lista("kanban.json"), ler_lista("kanban-marcas.json")) {
        (Ok(l), Ok(m)) => (l, m),
        (l, m) => {
            for (nome, r) in [("kanban.json", l), ("kanban-marcas.json", m)] {
                if let Err(motivo) = r {
                    c.fora(nome, motivo);
                }
            }
            c.manter("", "/cards/");
            c.manter("kanban.md", "");
            return Ok(());
        }
    };
    let texto = |o: &Map<String, Value>, k: &str| o.get(k).and_then(Value::as_str).unwrap_or("").to_string();
    let mut ordem = Vec::new();
    for card in &lista {
        let id = texto(card, "id");
        let chave = projetos.pasta(&texto(card, "project"), "_sem-projeto");
        let marca = marcas.iter().find(|m| texto(m, "id") == id);
        let titulo = texto(card, "title");
        let nome = format!("{}--{}", nomes::limpo(&titulo), nomes::limpo(&id));
        let mut destino = format!("projetos/{chave}/cards/{nome}.md");
        for n in 2.. {
            if !c.arquivos.contains_key(&destino) {
                break;
            }
            destino = format!("projetos/{chave}/cards/{nome}~{n}.md");
        }
        ordem.push((destino.clone(), id.clone()));
        c.por(destino, format!("kanban.json: card {id}"), cards::para_md(card, marca));
    }
    if !ordem.is_empty() {
        let linhas: String = ordem.iter().map(|(d, id)| format!("- {} {d}\n", Value::String(id.clone()))).collect();
        c.por("kanban.md".into(), "kanban.json: ordem", format!("# Ordem dos cards\n\n{linhas}"));
    }
    Ok(())
}
