//! Espelho dos dados em `.md`, numa pasta com git local (fase 1 do repositório de dados).
//! Só sai o que `arvore` lista; o que `barreira` acusa fica de fora. Nada é enviado a lugar nenhum.

mod arvore;
mod barreira;
mod cards;
pub mod comandos;
mod git;
mod gravar;
mod nomes;
mod restaurar;
#[cfg(test)]
mod testes;

use crate::sincronia::conta_em_uso;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

/// Onde ficam os espelhos padrão, um por conta, dentro da pasta do IGNIS.
pub const PASTA: &str = "repo-dados";
/// Qual pasta é o espelho de cada conta neste computador. Não vai para lugar nenhum.
const PASTAS: &str = "repo-dados-pastas.json";
/// Linhas que o usuário disse não serem senha nem dado pessoal. Fica só neste computador.
const LIBERADOS: &str = "repo-dados-liberados.txt";

#[derive(Serialize, Debug)]
pub struct Barrado {
    pub arquivo: String,
    #[serde(flatten)]
    pub achado: barreira::Achado,
}

#[derive(Serialize, Debug)]
pub struct Fora {
    pub arquivo: String,
    pub motivo: String,
}

#[derive(Serialize, Debug)]
pub struct Relatorio {
    pub pasta: String,
    /// Arquivos que o espelho tem agora.
    pub arquivos: usize,
    pub removidos: usize,
    /// Ficaram de fora por parecerem ter senha ou dado pessoal.
    pub barrados: Vec<Barrado>,
    /// Ficaram de fora por outro motivo.
    pub fora: Vec<Fora>,
    pub commit: bool,
    /// Os arquivos foram gravados, mas o git não registrou.
    pub aviso: Option<String>,
}

pub fn exportar(base: &Path, destino: &Path, preferencias: Option<&BTreeMap<String, String>>) -> Result<Relatorio, String> {
    let conta = conta_em_uso(base)?;
    gravar::conferir_destino(base, destino)?;
    reservar(base, &conta, destino)?;
    let mut coleta = arvore::coletar(base, preferencias)?;
    let liberados = ler_liberados(base)?;
    let mut barrados = Vec::new();
    // Primeiro tudo menos a ordem dos cards: ela cita nomes de arquivo, e o nome tem o título.
    let ordens: Vec<String> = coleta.arquivos.keys().filter(|k| k.ends_with("kanban.md")).cloned().collect();
    let ordens: Vec<_> = ordens.iter().filter_map(|k| coleta.arquivos.remove_entry(k)).collect();
    let mut passar = |destino: &String, a: &mut arvore::Arquivo| {
        let presos = |achados: Vec<barreira::Achado>| -> Vec<barreira::Achado> {
            achados.into_iter().filter(|x| !liberados.contains(&liberado(&conta, &a.origem, &x.marca))).collect()
        };
        let mut ficam = presos(barreira::procurar(&a.texto, &format!("{destino} {}", a.contexto)));
        // O nome do arquivo também sai (título do card, nome do bot). Linha 0: está no nome.
        if ficam.is_empty() {
            ficam = presos(barreira::procurar(destino, "").into_iter().map(|x| barreira::Achado { linha: 0, ..x }).collect());
        }
        let passa = ficam.is_empty();
        barrados.extend(ficam.into_iter().map(|achado| Barrado { arquivo: a.origem.clone(), achado }));
        passa
    };
    coleta.arquivos.retain(&mut passar);
    for (destino, mut a) in ordens {
        a.texto = a.texto.lines().filter(|l| !l.starts_with("- ") || coleta.arquivos.keys().any(|k| l.ends_with(&format!(" {k}")))).map(|l| format!("{l}\n")).collect();
        if passar(&destino, &mut a) {
            coleta.arquivos.insert(destino, a);
        }
    }
    if conta_em_uso(base)? != conta {
        return Err("A conta mudou durante a exportação. Exporte de novo.".into());
    }
    let gravado = gravar::gravar(destino, &coleta)?;
    let (commit, aviso) = match git::registrar(destino, &gravado.atuais, &gravado.removidos) {
        Ok(c) => (c, None),
        Err(e) => (false, Some(format!("Os arquivos foram gravados, mas o git não registrou: {e}"))),
    };
    Ok(Relatorio {
        pasta: destino.display().to_string(),
        arquivos: gravado.atuais.len(),
        removidos: gravado.removidos.len(),
        barrados,
        fora: coleta.fora,
        commit,
        aviso,
    })
}

fn ler_liberados(base: &Path) -> Result<BTreeSet<String>, String> {
    match std::fs::read_to_string(base.join(LIBERADOS)) {
        Ok(t) => Ok(t.lines().map(str::to_string).collect()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(BTreeSet::new()),
        Err(e) => Err(format!("{LIBERADOS}: {e}")),
    }
}

/// Cada conta libera o que é dela: o mesmo nome de arquivo pode existir em duas.
fn liberado(conta: &str, arquivo: &str, marca: &str) -> String {
    format!("{conta}\t{arquivo}\t{marca}")
}

/// Guarda que aquela linha não é senha nem dado pessoal. Se a linha mudar, volta a ser conferida.
pub fn liberar(base: &Path, arquivo: &str, marca: &str) -> Result<(), String> {
    let mut linhas = ler_liberados(base)?;
    linhas.insert(liberado(&conta_em_uso(base)?, arquivo, marca));
    let texto: String = linhas.iter().map(|l| format!("{l}\n")).collect();
    gravar::trocar(&base.join(LIBERADOS), texto.as_bytes())
}

pub fn restaurar(origem: &Path, base: &Path) -> Result<restaurar::Restauro, String> {
    de_outra_conta(&pastas(base)?, &conta_em_uso(base)?, origem)?;
    restaurar::restaurar(origem, base)
}

fn pastas(base: &Path) -> Result<BTreeMap<String, PathBuf>, String> {
    match std::fs::read_to_string(base.join(PASTAS)) {
        Ok(t) => serde_json::from_str(&t).map_err(|e| format!("{PASTAS} está quebrado: {e}")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(BTreeMap::new()),
        Err(e) => Err(format!("{PASTAS}: {e}")),
    }
}

/// A pasta do espelho da conta em uso: a última que ela escolheu ou a padrão dela.
pub fn pasta_da_conta(base: &Path) -> Result<PathBuf, String> {
    let conta = conta_em_uso(base)?;
    Ok(pastas(base)?.remove(&conta).unwrap_or_else(|| base.join(PASTA).join(nomes::limpo(&conta))))
}

/// Uma conta nunca usa a pasta de outra, nem uma dentro da outra.
fn de_outra_conta(pastas: &BTreeMap<String, PathBuf>, conta: &str, pasta: &Path) -> Result<(), String> {
    let real = |p: &Path| dunce::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    let alvo = real(pasta);
    let alheia = pastas.iter().filter(|(dona, _)| *dona != conta).map(|(_, p)| real(p)).any(|o| alvo.starts_with(&o) || o.starts_with(&alvo));
    if alheia {
        return Err("Essa pasta é o espelho de outra conta. Escolha outra.".into());
    }
    Ok(())
}

/// Marca a pasta como desta conta, antes de gravar qualquer coisa nela.
fn reservar(base: &Path, conta: &str, destino: &Path) -> Result<(), String> {
    let mut todas = pastas(base)?;
    de_outra_conta(&todas, conta, destino)?;
    if todas.get(conta).map(PathBuf::as_path) != Some(destino) {
        todas.insert(conta.into(), destino.to_path_buf());
        let texto = serde_json::to_string_pretty(&todas).map_err(|e| e.to_string())?;
        gravar::trocar(&base.join(PASTAS), texto.as_bytes())?;
    }
    Ok(())
}
