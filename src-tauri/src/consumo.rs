//! Consumo do Claude: tokens de cada resposta, tirados das conversas do Claude Code e somados por dia.
//! Do texto das conversas nada é guardado: só números, datas e nomes de modelo, agente e habilidade.
//!
//! Dois arquivos, na pasta do IGNIS:
//!   `consumo-lidos.json`             só deste computador: até onde cada conversa foi lida e as respostas já contadas.
//!   `consumo/<computador>_AAAA-MM.json`  o total de cada dia; vai para a conta, um por computador.
//! O Claude Code apaga conversas antigas; o total do dia só muda quando a soma nova não é menor que a guardada.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs;
use std::io::{BufRead, BufReader, ErrorKind, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

/// Pasta dos totais, dentro da pasta do IGNIS.
pub const PASTA: &str = "consumo";
const LIDOS: &str = "consumo-lidos.json";
/// Respostas mais velhas que isto saem da lista das já contadas: o dia delas já está fechado no total.
const GUARDAR_DIAS: i64 = 100;
/// Acima disto o Haiku 5.5 cobra mais caro (tokens enviados numa só resposta).
const PEDIDO_LONGO: u64 = 100_000;

#[derive(Serialize, Deserialize, Clone, Copy, Default, Debug, PartialEq)]
pub struct Tokens {
    pub entrada: u64,
    pub saida: u64,
    /// Gravação de cache de 5 minutos e de 1 hora, que têm preços diferentes.
    pub cache5m: u64,
    pub cache1h: u64,
    pub leitura: u64,
}

impl Tokens {
    fn total(&self) -> u64 {
        self.entrada + self.saida + self.cache5m + self.cache1h + self.leitura
    }
    fn somar(&mut self, o: &Tokens) {
        self.entrada += o.entrada;
        self.saida += o.saida;
        self.cache5m += o.cache5m;
        self.cache1h += o.cache1h;
        self.leitura += o.leitura;
    }
}

/// O que separa uma linha do total de outra, dentro do dia.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Chave {
    pub modelo: String,
    /// Subagente do Claude Code; vazio é a conversa principal.
    pub agente: String,
    pub habilidade: String,
    /// Modo rápido, que cobra mais.
    #[serde(default)]
    pub rapido: bool,
    /// Pedido acima de 100 mil tokens.
    #[serde(default)]
    pub longo: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Resposta {
    /// Segundos desde a época.
    pub t: i64,
    #[serde(flatten)]
    pub chave: Chave,
    #[serde(flatten)]
    pub tokens: Tokens,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Linha {
    #[serde(flatten)]
    pub chave: Chave,
    pub respostas: u64,
    #[serde(flatten)]
    pub tokens: Tokens,
}

pub type Dias = BTreeMap<String, Vec<Linha>>;

#[derive(Serialize, Deserialize, Default)]
struct Lidos {
    /// Nome usado nos arquivos deste computador, fixo mesmo que o computador mude de nome.
    #[serde(default)]
    computador: String,
    /// Caminho da conversa → bytes já lidos (sempre no fim de uma linha).
    #[serde(default)]
    arquivos: BTreeMap<String, u64>,
    #[serde(default)]
    respostas: HashMap<String, Resposta>,
    /// Quando foi a primeira e a última leitura, em segundos.
    #[serde(default)]
    primeira: i64,
    #[serde(default)]
    ultima: i64,
}

#[derive(Serialize, Deserialize, Default)]
struct Mes {
    versao: u32,
    dias: Dias,
}

/// O que a tela recebe.
#[derive(Serialize, Default, Debug)]
pub struct Consumo {
    /// Soma de todos os computadores, por dia.
    pub dias: Dias,
    /// Primeira e última leitura deste computador, em segundos.
    pub primeira: i64,
    pub ultima: i64,
    pub computadores: usize,
    /// Arquivos que não deu para ler: ficam como estão, fora da soma.
    pub avisos: Vec<String>,
}

/// Dias desde 01/01/1970 de uma data do calendário.
fn dias_de(ano: i64, mes: i64, dia: i64) -> i64 {
    let a = if mes <= 2 { ano - 1 } else { ano };
    let era = a.div_euclid(400);
    let doe = a.rem_euclid(400);
    let doy = (153 * ((mes + 9) % 12) + 2) / 5 + dia - 1;
    era * 146_097 + doe * 365 + doe / 4 - doe / 100 + doy - 719_468
}

/// "AAAA-MM-DD" do dia número `n`.
fn data_de(n: i64) -> String {
    let z = n + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let dia = doy - (153 * mp + 2) / 5 + 1;
    let mes = if mp < 10 { mp + 3 } else { mp - 9 };
    let ano = yoe + era * 400 + i64::from(mes <= 2);
    format!("{ano:04}-{mes:02}-{dia:02}")
}

/// "2026-12-30T14:03:22.123Z" em segundos. O Claude Code grava sempre em UTC.
fn instante(texto: &str) -> Option<i64> {
    let n = |de: usize, ate: usize| texto.get(de..ate)?.parse::<i64>().ok();
    Some(dias_de(n(0, 4)?, n(5, 7)?, n(8, 10)?) * 86_400 + n(11, 13)? * 3600 + n(14, 16)? * 60 + n(17, 19)?)
}

/// Uma linha da conversa, se for uma resposta do Claude com tokens.
pub fn resposta_de(linha: &str) -> Option<(String, Resposta)> {
    // Barato antes de abrir o JSON: a maior parte das linhas não tem uso.
    if !linha.contains("\"usage\"") {
        return None;
    }
    let v: Value = serde_json::from_str(linha).ok()?;
    if v["type"].as_str() != Some("assistant") {
        return None;
    }
    let msg = &v["message"];
    let uso = msg["usage"].as_object()?;
    let n = |k: &str| uso.get(k).and_then(Value::as_u64).unwrap_or(0);
    let gravado = n("cache_creation_input_tokens");
    // Sem a separação por duração, conta tudo como 5 minutos.
    let uma_hora = msg["usage"]["cache_creation"]["ephemeral_1h_input_tokens"].as_u64().unwrap_or(0).min(gravado);
    let tokens = Tokens { entrada: n("input_tokens"), saida: n("output_tokens"), cache5m: gravado - uma_hora, cache1h: uma_hora, leitura: n("cache_read_input_tokens") };
    if tokens.total() == 0 {
        return None;
    }
    let texto = |v: &Value| v.as_str().unwrap_or("").to_string();
    let mut agente = texto(&v["attributionAgent"]);
    if agente.is_empty() && v["isSidechain"].as_bool() == Some(true) {
        agente = "subagente".into();
    }
    let chave = Chave {
        modelo: texto(&msg["model"]),
        agente,
        habilidade: texto(&v["attributionSkill"]),
        rapido: msg["usage"]["speed"].as_str() == Some("fast"),
        longo: tokens.entrada + tokens.cache5m + tokens.cache1h + tokens.leitura > PEDIDO_LONGO,
    };
    let id = [&msg["id"], &v["requestId"], &v["uuid"]].into_iter().find_map(Value::as_str)?.to_string();
    Some((id, Resposta { t: instante(v["timestamp"].as_str()?)?, chave, tokens }))
}

/// Lê o que entrou numa conversa desde a última vez. A mesma resposta vem em várias linhas: vale a última.
fn ler_conversa(caminho: &Path, desde: u64, respostas: &mut HashMap<String, Resposta>) -> std::io::Result<u64> {
    let mut arquivo = fs::File::open(caminho)?;
    let tamanho = arquivo.metadata()?.len();
    if tamanho == desde {
        return Ok(desde);
    }
    // Encolheu: foi regravada, lê do começo.
    let mut lido = if tamanho < desde { 0 } else { desde };
    arquivo.seek(SeekFrom::Start(lido))?;
    let mut leitor = BufReader::new(arquivo.take(tamanho - lido));
    let mut linha = Vec::new();
    loop {
        linha.clear();
        let n = leitor.read_until(b'\n', &mut linha)?;
        // Linha pela metade: o Claude ainda está escrevendo; fica para a próxima.
        if n == 0 || linha.last() != Some(&b'\n') {
            return Ok(lido);
        }
        lido += n as u64;
        if let Some((id, r)) = std::str::from_utf8(&linha).ok().and_then(resposta_de) {
            respostas.insert(id, r);
        }
    }
}

/// Todas as conversas, inclusive as dos subagentes, que ficam em subpastas.
fn conversas(dir: &Path, achadas: &mut Vec<PathBuf>) {
    let Ok(entradas) = fs::read_dir(dir) else { return };
    for e in entradas.flatten() {
        let Ok(tipo) = e.file_type() else { continue };
        let caminho = e.path();
        if tipo.is_dir() {
            conversas(&caminho, achadas);
        } else if caminho.extension().is_some_and(|x| x == "jsonl") {
            achadas.push(caminho);
        }
    }
}

/// Soma as respostas por dia local. `fuso` são os segundos a somar ao UTC.
fn somar_por_dia<'a>(respostas: impl Iterator<Item = &'a Resposta>, fuso: i64) -> Dias {
    let mut dias: BTreeMap<String, BTreeMap<Chave, (u64, Tokens)>> = BTreeMap::new();
    for r in respostas {
        let linha = dias.entry(data_de((r.t + fuso).div_euclid(86_400))).or_default().entry(r.chave.clone()).or_default();
        linha.0 += 1;
        linha.1.somar(&r.tokens);
    }
    dias.into_iter()
        .map(|(d, linhas)| (d, linhas.into_iter().map(|(chave, (respostas, tokens))| Linha { chave, respostas, tokens }).collect()))
        .collect()
}

fn total(linhas: &[Linha]) -> u64 {
    linhas.iter().map(|l| l.tokens.total()).sum()
}

/// Grava num temporário e troca, para ninguém ler um arquivo pela metade.
fn gravar(destino: &Path, texto: &str) -> Result<(), String> {
    let tmp = destino.with_extension("tmp");
    let erro = |e: std::io::Error| format!("{}: {e}", destino.display());
    fs::write(&tmp, texto).map_err(erro)?;
    fs::rename(&tmp, destino).map_err(erro)
}

/// Um arquivo que ainda não existe vale vazio; um que não dá para ler é erro, e não é sobrescrito.
fn abrir<T: Default + for<'a> Deserialize<'a>>(caminho: &Path) -> Result<T, ()> {
    match fs::read_to_string(caminho) {
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(T::default()),
        Err(_) => Err(()),
        Ok(t) => serde_json::from_str(&t).map_err(|_| ()),
    }
}

/// Lê o que há de novo nas conversas, atualiza os totais e devolve a soma de todos os computadores.
pub fn coletar(projetos: &Path, base: &Path, computador: &str, agora: i64, fuso: i64) -> Result<Consumo, String> {
    let pasta = base.join(PASTA);
    fs::create_dir_all(&pasta).map_err(|e| format!("{}: {e}", pasta.display()))?;
    let caminho_lidos = base.join(LIDOS);
    let mut avisos = Vec::new();
    let mut lidos: Lidos = match abrir(&caminho_lidos) {
        Ok(l) => l,
        Err(()) => {
            // Guarda o estragado ao lado e relê as conversas que ainda existem.
            let _ = fs::rename(&caminho_lidos, base.join(format!("{LIDOS}.ilegivel-{agora}")));
            Lidos::default()
        }
    };
    if lidos.computador.is_empty() {
        lidos.computador = computador.to_string();
    }

    let mut achadas = Vec::new();
    conversas(projetos, &mut achadas);
    let mut ainda = BTreeSet::new();
    let mut novas = HashMap::new();
    for caminho in achadas {
        let nome = caminho.to_string_lossy().into_owned();
        let desde = lidos.arquivos.get(&nome).copied().unwrap_or(0);
        // Preso por outro programa: tenta na próxima.
        let ate = ler_conversa(&caminho, desde, &mut novas).unwrap_or(desde);
        lidos.arquivos.insert(nome.clone(), ate);
        ainda.insert(nome);
    }
    lidos.arquivos.retain(|n, _| ainda.contains(n));

    // Os dias saem sempre da lista inteira: um mês que não deu para gravar entra na próxima vez.
    lidos.respostas.extend(novas);
    let dias = somar_por_dia(lidos.respostas.values(), fuso);

    let mut meses: BTreeMap<&str, Vec<(&String, &Vec<Linha>)>> = BTreeMap::new();
    for (dia, linhas) in &dias {
        meses.entry(&dia[..7]).or_default().push((dia, linhas));
    }
    for (mes, do_mes) in meses {
        let caminho = pasta.join(format!("{}_{mes}.json", lidos.computador));
        let Ok(mut guardado) = abrir::<Mes>(&caminho) else { continue };
        let mut mudou = false;
        for (dia, linhas) in do_mes {
            let antes = guardado.dias.get(dia);
            if antes.is_none_or(|a| total(linhas) >= total(a) && a != linhas) {
                guardado.dias.insert(dia.clone(), linhas.clone());
                mudou = true;
            }
        }
        if mudou {
            guardado.versao = 1;
            gravar(&caminho, &serde_json::to_string(&guardado).map_err(|e| e.to_string())?)?;
        }
    }

    let limite = agora - GUARDAR_DIAS * 86_400;
    lidos.respostas.retain(|_, r| r.t >= limite);
    if lidos.primeira == 0 {
        lidos.primeira = agora;
    }
    lidos.ultima = agora;
    gravar(&caminho_lidos, &serde_json::to_string(&lidos).map_err(|e| e.to_string())?)?;

    // A soma de todos os computadores.
    let mut todos: BTreeMap<String, BTreeMap<Chave, (u64, Tokens)>> = BTreeMap::new();
    let mut computadores = BTreeSet::new();
    let entradas = fs::read_dir(&pasta).map_err(|e| format!("{}: {e}", pasta.display()))?;
    for e in entradas.flatten() {
        let nome = e.file_name().to_string_lossy().into_owned();
        let Some((dono, _)) = nome.strip_suffix(".json").and_then(|n| n.rsplit_once('_')) else { continue };
        let Ok(mes) = abrir::<Mes>(&e.path()) else {
            avisos.push(nome);
            continue;
        };
        computadores.insert(dono.to_string());
        for (dia, linhas) in mes.dias {
            let do_dia = todos.entry(dia).or_default();
            for l in linhas {
                let soma = do_dia.entry(l.chave).or_default();
                soma.0 += l.respostas;
                soma.1.somar(&l.tokens);
            }
        }
    }
    let dias = todos
        .into_iter()
        .map(|(d, linhas)| (d, linhas.into_iter().map(|(chave, (respostas, tokens))| Linha { chave, respostas, tokens }).collect()))
        .collect();
    Ok(Consumo { dias, primeira: lidos.primeira, ultima: lidos.ultima, computadores: computadores.len(), avisos })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pasta(nome: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("ignis-consumo-{nome}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join("projetos/p/s/subagents")).unwrap();
        d
    }

    fn linha(id: &str, hora: &str, saida: u64) -> String {
        format!(
            r#"{{"type":"assistant","timestamp":"{hora}","requestId":"r{id}","message":{{"id":"{id}","model":"claude-sonnet-5-6","content":[{{"type":"text","text":"SEGREDO da conversa"}}],"usage":{{"input_tokens":10,"output_tokens":{saida},"cache_creation_input_tokens":300,"cache_read_input_tokens":1000,"cache_creation":{{"ephemeral_1h_input_tokens":200}}}}}}}}"#
        ) + "\n"
    }

    const AGORA: i64 = 1_798_600_000;
    const BRASILIA: i64 = -3 * 3600;

    fn ler(d: &Path) -> Consumo {
        coletar(&d.join("projetos"), &d.join("ignis"), "PC", AGORA, BRASILIA).unwrap()
    }

    #[test]
    fn datas() {
        assert_eq!(instante("1970-01-02T00:00:01.000Z"), Some(86_401));
        assert_eq!(data_de(dias_de(2028, 2, 29)), "2028-02-29");
        assert_eq!(data_de(0), "1970-01-01");
        assert_eq!(data_de(dias_de(2026, 12, 31) + 1), "2027-01-01");
    }

    #[test]
    fn linhas_repetidas_contam_uma_vez_e_o_dia_e_o_local() {
        let d = pasta("repetidas");
        // Três linhas da mesma resposta: vale o último número. A segunda resposta, copiada em dois arquivos.
        let a = linha("a", "2026-12-30T02:00:00.000Z", 1) + &linha("a", "2026-12-30T02:00:01.000Z", 1) + &linha("a", "2026-12-30T02:00:02.000Z", 50) + &linha("b", "2026-12-30T12:00:00.000Z", 7);
        fs::write(d.join("projetos/p/s.jsonl"), a).unwrap();
        fs::write(d.join("projetos/p/s/subagents/agent-1.jsonl"), linha("b", "2026-12-30T12:00:00.000Z", 7)).unwrap();
        let c = ler(&d);
        // 02:00 UTC ainda é dia 29 em Brasília.
        assert_eq!(c.dias.keys().collect::<Vec<_>>(), ["2026-12-29", "2026-12-30"]);
        let l = &c.dias["2026-12-29"][0];
        assert_eq!((l.respostas, l.tokens), (1, Tokens { entrada: 10, saida: 50, cache5m: 100, cache1h: 200, leitura: 1000 }));
        assert_eq!(c.dias["2026-12-30"][0].respostas, 1);
        // Nada do texto da conversa fica guardado.
        for e in fs::read_dir(d.join("ignis/consumo")).unwrap().flatten() {
            assert!(!fs::read_to_string(e.path()).unwrap().contains("SEGREDO"));
        }
        assert!(!fs::read_to_string(d.join("ignis").join(LIDOS)).unwrap().contains("SEGREDO"));
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn so_le_o_que_mudou_e_apagar_a_conversa_nao_muda_o_dia() {
        let d = pasta("apagada");
        let conversa = d.join("projetos/p/s.jsonl");
        let primeira = linha("a", "2026-12-30T12:00:00.000Z", 5);
        // A linha pela metade fica para a próxima leitura.
        let segunda = linha("b", "2026-12-30T13:00:00.000Z", 6);
        fs::write(&conversa, format!("{primeira}{}", &segunda[..40])).unwrap();
        assert_eq!(ler(&d).dias["2026-12-30"][0].respostas, 1);
        fs::write(&conversa, format!("{primeira}{segunda}")).unwrap();
        assert_eq!(ler(&d).dias["2026-12-30"][0].respostas, 2);
        fs::remove_file(&conversa).unwrap();
        assert_eq!(ler(&d).dias["2026-12-30"][0].respostas, 2);
        // Sem a lista do que já foi lido e com só parte das conversas, o dia continua igual.
        fs::write(d.join("ignis").join(LIDOS), "{ quebrado").unwrap();
        fs::write(&conversa, &primeira).unwrap();
        assert_eq!(ler(&d).dias["2026-12-30"][0].respostas, 2);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn soma_os_computadores_e_nao_grava_por_cima_do_ilegivel() {
        let d = pasta("computadores");
        fs::write(d.join("projetos/p/s.jsonl"), linha("a", "2026-12-30T12:00:00.000Z", 5)).unwrap();
        let guardados = d.join("ignis/consumo");
        fs::create_dir_all(&guardados).unwrap();
        fs::write(guardados.join("PC_2026-12.json"), "{ quebrado").unwrap();
        fs::write(guardados.join("Mac_2026-12.json"), r#"{"versao":1,"dias":{"2026-12-30":[{"modelo":"claude-sonnet-5-6","agente":"","habilidade":"","respostas":3,"entrada":1,"saida":2,"cache5m":0,"cache1h":0,"leitura":0}]}}"#).unwrap();
        let c = ler(&d);
        assert_eq!(c.avisos, ["PC_2026-12.json"]);
        assert_eq!(c.dias["2026-12-30"][0].respostas, 3);
        assert_eq!(fs::read_to_string(guardados.join("PC_2026-12.json")).unwrap(), "{ quebrado");
        let _ = fs::remove_dir_all(&d);
    }
}
