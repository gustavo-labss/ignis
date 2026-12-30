//! Grava o espelho na pasta escolhida. Só apaga o que o próprio IGNIS gerou (o que está no `indice.md`).

use super::arvore::Coleta;
use std::collections::BTreeSet;
use std::fs;
use std::io::ErrorKind;
use std::path::{Component, Path};

pub const INDICE: &str = "indice.md";
const TITULO: &str = "# Gerado pelo IGNIS\n\n";

pub struct Gravado {
    pub atuais: Vec<String>,
    pub removidos: Vec<String>,
}

/// Temporário e troca, para nunca deixar um arquivo pela metade.
pub fn trocar(arquivo: &Path, conteudo: &[u8]) -> Result<(), String> {
    let erro = |e: std::io::Error| format!("{}: {e}", arquivo.display());
    fs::create_dir_all(arquivo.parent().ok_or("Caminho inválido")?).map_err(erro)?;
    let mut tmp = arquivo.as_os_str().to_owned();
    tmp.push(".tmp");
    fs::write(&tmp, conteudo).map_err(erro)?;
    fs::rename(&tmp, arquivo).map_err(erro)
}

/// Caminho relativo que não sai da pasta nem entra no `.git`.
pub fn seguro(rel: &str) -> bool {
    !rel.is_empty()
        && !rel.contains(['\\', ':'])
        && Path::new(rel).components().all(|c| matches!(c, Component::Normal(n) if !n.eq_ignore_ascii_case(".git")))
}

pub fn ler_indice(destino: &Path) -> Result<Option<BTreeSet<String>>, String> {
    let texto = match fs::read_to_string(destino.join(INDICE)) {
        Ok(t) => t.replace("\r\n", "\n"),
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("{INDICE}: {e}")),
    };
    let lista = texto.strip_prefix(TITULO).ok_or(format!("O {INDICE} dessa pasta não é do IGNIS. Escolha outra pasta."))?;
    Ok(Some(lista.lines().filter_map(|l| l.strip_prefix("- ")).filter(|r| seguro(r)).map(String::from).collect()))
}

/// Aceita pasta nova, vazia ou que já é um espelho. Nunca a própria pasta do IGNIS, que tem credenciais.
pub fn conferir_destino(base: &Path, destino: &Path) -> Result<(), String> {
    fs::create_dir_all(destino).map_err(|e| format!("Não consegui criar a pasta: {e}"))?;
    let real = |p: &Path| dunce::canonicalize(p).map_err(|e| format!("{}: {e}", p.display()));
    let (base, alvo) = (real(base)?, real(destino)?);
    // Dentro dos dados, só a pasta de um espelho: a que junta todos não é de conta nenhuma.
    let espelhos = base.join(super::PASTA);
    let dentro = alvo.starts_with(&base) && (alvo == espelhos || !alvo.starts_with(&espelhos));
    if base.starts_with(&alvo) || dentro {
        return Err("Escolha uma pasta fora dos dados do IGNIS".into());
    }
    if ler_indice(&alvo)?.is_some() {
        return Ok(());
    }
    let ocupada = fs::read_dir(&alvo).map_err(|e| e.to_string())?.flatten().any(|e| e.file_name() != ".git");
    if ocupada {
        return Err("Essa pasta já tem outros arquivos. Escolha uma pasta vazia.".into());
    }
    Ok(())
}

fn indice(lista: &BTreeSet<String>) -> String {
    format!("{TITULO}{}", lista.iter().map(|r| format!("- {r}\n")).collect::<String>())
}

pub fn gravar(destino: &Path, coleta: &Coleta) -> Result<Gravado, String> {
    let antes = ler_indice(destino)?.unwrap_or_default();
    let mut atuais: BTreeSet<String> = coleta.arquivos.keys().filter(|r| seguro(r)).cloned().collect();
    // Primeiro o índice com tudo: se parar no meio, a próxima vez ainda sabe o que é daqui.
    trocar(&destino.join(INDICE), indice(&antes.union(&atuais).cloned().collect()).as_bytes())?;
    // Apagar vem antes: "a.md" que virou "A.md" é o mesmo arquivo no Windows e no Mac.
    let mut removidos = Vec::new();
    for rel in antes.difference(&atuais.clone()) {
        if coleta.manter.iter().any(|(comeco, contem)| rel.starts_with(comeco) && rel.contains(contem)) {
            atuais.insert(rel.clone());
            continue;
        }
        match fs::remove_file(destino.join(rel)) {
            Err(e) if e.kind() != ErrorKind::NotFound => return Err(format!("{rel}: {e}")),
            _ => removidos.push(rel.clone()),
        }
        // Pastas que ficaram vazias. `remove_dir` recusa as que têm algo.
        for pai in Path::new(rel).ancestors().skip(1).filter(|p| !p.as_os_str().is_empty()) {
            if fs::remove_dir(destino.join(pai)).is_err() {
                break;
            }
        }
    }
    for rel in coleta.arquivos.keys().filter(|r| seguro(r)) {
        let (arquivo, novo) = (destino.join(rel), coleta.arquivos[rel].texto.as_bytes());
        if fs::read(&arquivo).ok().as_deref() != Some(novo) {
            trocar(&arquivo, novo)?;
        }
    }
    trocar(&destino.join(INDICE), indice(&atuais).as_bytes())?;
    Ok(Gravado { atuais: atuais.into_iter().collect(), removidos })
}
