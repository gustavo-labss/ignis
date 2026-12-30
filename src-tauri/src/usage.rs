//! Uso do plano do Claude Code: script do statusline, amostras e histórico.
//! O script grava o JSON do Claude Code só quando ele traz `rate_limits`.
//! Um terminal novo, antes da primeira resposta, manda `rate_limits` vazio,
//! e esse JSON não pode apagar o último uso conhecido.

use serde_json::{json, Value};
use std::fs;
use std::path::Path;

/// Arquivo com o último JSON de uso, escrito pelo script.
pub const USAGE_FILE: &str = "claude-usage.json";
/// Histórico de amostras, uma linha JSON por amostra.
pub const HISTORY_FILE: &str = "claude-usage-history.jsonl";

/// Cada conta do Claude gasta o plano dela, então cada uma tem o seu arquivo de uso.
/// A principal fica nos arquivos de sempre, que já existem desde antes das várias contas.
/// O `id` vem do script, por `IGNIS_CONTA`, e lá ele só passa se for `[A-Za-z0-9-]`.
pub fn arquivo_da_conta(nome: &str, conta: &str) -> String {
    if conta.is_empty() || conta == crate::contas::PRINCIPAL {
        return nome.to_string();
    }
    match nome.split_once('.') {
        Some((antes, depois)) => format!("{antes}-{conta}.{depois}"),
        None => format!("{nome}-{conta}"),
    }
}

/// Nome do arquivo de uso de uma conta.
pub fn usage_file(conta: &str) -> String {
    arquivo_da_conta(USAGE_FILE, conta)
}

/// Nome do histórico de uma conta.
pub fn history_file(conta: &str) -> String {
    arquivo_da_conta(HISTORY_FILE, conta)
}
/// Intervalo mínimo entre duas amostras do histórico.
pub const SAMPLE_GAP_SECS: u64 = 60;
/// Quantas linhas o histórico guarda (as mais recentes).
pub const HISTORY_MAX_LINES: usize = 2000;

#[derive(Debug, Clone, PartialEq)]
pub struct Sample {
    /// Segundos desde a época: horário da medição.
    pub at: u64,
    /// Porcentagem usada da janela de 5 horas.
    pub five_hour: f64,
    /// Porcentagem usada da janela semanal.
    pub seven_day: f64,
}

/// Escreve o script do statusline na pasta e devolve a linha de comando que o Claude Code roda.
#[cfg(not(windows))]
pub fn instalar_statusline(dir: &Path) -> std::io::Result<String> {
    use std::os::unix::fs::PermissionsExt;
    let script = dir.join("statusline.sh");
    fs::write(&script, statusline_script(dir))?;
    fs::set_permissions(&script, fs::Permissions::from_mode(0o755))?;
    Ok(format!("'{}'", script.display()))
}

/// O Claude Code usa Git Bash ou PowerShell no Windows; esta linha funciona nos dois.
/// O script grava os bytes como vieram, para não estragar acentos nem pôr BOM.
#[cfg(windows)]
pub fn instalar_statusline(dir: &Path) -> std::io::Result<String> {
    let script = dir.join("statusline.ps1");
    let (antes, depois) = USAGE_FILE.split_once('.').unwrap_or((USAGE_FILE, ""));
    let texto = STATUSLINE_PS1.replace("__ANTES__", antes).replace("__DEPOIS__", depois).replace("__CONTEXT__", CONTEXT_DIR);
    fs::write(&script, texto)?;
    let caminho = crate::platform::shown(&script);
    Ok(format!("powershell -NoProfile -ExecutionPolicy Bypass -File \"{caminho}\""))
}

/// Pasta com o último JSON de cada terminal, de onde sai o tamanho do contexto. O nome é o id do terminal.
pub const CONTEXT_DIR: &str = "contexto";

/// Quanto da janela de contexto uma conversa ocupa.
#[derive(serde::Serialize, Debug, PartialEq)]
pub struct Context {
    /// 0 a 100. None logo depois de abrir ou de compactar, até a próxima resposta.
    pub usado: Option<f64>,
    /// Tamanho da janela, em tokens.
    pub janela: Option<u64>,
}

pub fn context_from(json: &str) -> Option<Context> {
    let v: Value = serde_json::from_str(json).ok()?;
    let c = v.get("context_window")?.as_object()?;
    Some(Context {
        usado: c.get("used_percentage").and_then(Value::as_f64).map(|p| p.clamp(0.0, 100.0)),
        janela: c.get("context_window_size").and_then(Value::as_u64),
    })
}

#[cfg(windows)]
const STATUSLINE_PS1: &str = r#"# IGNIS: grava o uso do plano so quando o Claude Code envia rate_limits.
# Cada conta do Claude tem o arquivo dela; a principal usa o arquivo sem nome de conta.
$entrada = New-Object IO.MemoryStream
[Console]::OpenStandardInput().CopyTo($entrada)
$bytes = $entrada.ToArray()
$conta = ''
if ($env:IGNIS_CONTA -and $env:IGNIS_CONTA -ne 'principal' -and $env:IGNIS_CONTA -match '^[A-Za-z0-9-]+$') { $conta = "-$env:IGNIS_CONTA" }
if ([Text.Encoding]::UTF8.GetString($bytes) -match '"rate_limits"\s*:\s*\{') {
  $destino = Join-Path $PSScriptRoot "__ANTES__$conta.__DEPOIS__"
  [IO.File]::WriteAllBytes("$destino.tmp", $bytes)
  Move-Item -LiteralPath "$destino.tmp" -Destination $destino -Force
}
if ($env:IGNIS_TERM_ID -match '^[A-Za-z0-9]+$') {
  $pasta = Join-Path $PSScriptRoot '__CONTEXT__'
  [void][IO.Directory]::CreateDirectory($pasta)
  $destino = Join-Path $pasta "$env:IGNIS_TERM_ID.json"
  [IO.File]::WriteAllBytes("$destino.tmp", $bytes)
  Move-Item -LiteralPath "$destino.tmp" -Destination $destino -Force
}
"#;

/// Script do statusline: grava o JSON só se `rate_limits` for um objeto (não null, não ausente).
/// O arquivo depende da conta do Claude que abriu o terminal, que chega em `IGNIS_CONTA`.
#[cfg(not(windows))]
fn statusline_script(dir: &Path) -> String {
    let (antes, depois) = USAGE_FILE.split_once('.').unwrap_or((USAGE_FILE, ""));
    r#"#!/bin/sh
# IGNIS: grava o uso do plano só quando o Claude Code envia rate_limits.
# Cada conta do Claude tem o arquivo dela; a principal usa o arquivo sem nome de conta.
dir='__DIR__'
conta=''
case "$IGNIS_CONTA" in
  '' | principal | *[!A-Za-z0-9-]*) ;;
  *) conta="-$IGNIS_CONTA" ;;
esac
input=$(cat)
if printf '%s' "$input" | grep -Eq '"rate_limits"[[:space:]]*:[[:space:]]*\{'; then
  f="$dir/__ANTES__$conta.__DEPOIS__"
  printf '%s' "$input" > "$f.tmp" && mv "$f.tmp" "$f"
fi
case "$IGNIS_TERM_ID" in
  '' | *[!A-Za-z0-9]*) ;;
  *)
    mkdir -p "$dir/__CONTEXT__"
    f="$dir/__CONTEXT__/$IGNIS_TERM_ID.json"
    printf '%s' "$input" > "$f.tmp" && mv "$f.tmp" "$f"
    ;;
esac
"#
    .replace("__DIR__", &dir.display().to_string())
    .replace("__ANTES__", antes)
    .replace("__DEPOIS__", depois)
    .replace("__CONTEXT__", CONTEXT_DIR)
}

/// Amostra do JSON do Claude Code, ou None se `rate_limits` estiver vazio ou incompleto.
/// `resets_at` (número ou texto ISO) não entra aqui: a tela o interpreta.
pub fn sample_from(json: &str, at: u64) -> Option<Sample> {
    let v: Value = serde_json::from_str(json).ok()?;
    let limits = v.get("rate_limits")?.as_object()?;
    let five_hour = limits.get("five_hour")?.get("used_percentage")?.as_f64()?;
    let seven_day = limits.get("seven_day")?.get("used_percentage")?.as_f64()?;
    Some(Sample { at, five_hour, seven_day })
}

/// Acrescenta a amostra ao histórico, com intervalo mínimo e limite de linhas.
/// Devolve false quando a amostra é recente demais e não foi gravada.
pub fn append_sample(history: &Path, s: &Sample) -> std::io::Result<bool> {
    let mut lines: Vec<String> = fs::read_to_string(history)
        .unwrap_or_default()
        .lines()
        .filter(|l| !l.trim().is_empty())
        .map(str::to_string)
        .collect();

    let last_at = lines
        .last()
        .and_then(|l| serde_json::from_str::<Value>(l).ok())
        .and_then(|v| v.get("t").and_then(Value::as_u64));
    if let Some(last) = last_at {
        if s.at < last + SAMPLE_GAP_SECS {
            return Ok(false);
        }
    }

    lines.push(json!({ "t": s.at, "five_hour": s.five_hour, "seven_day": s.seven_day }).to_string());
    if lines.len() > HISTORY_MAX_LINES {
        let excess = lines.len() - HISTORY_MAX_LINES;
        lines.drain(..excess);
    }
    let mut out = lines.join("\n");
    out.push('\n');
    fs::write(history, out)?;
    Ok(true)
}

/// Conteúdo do histórico (vazio se ainda não existe).
pub fn read_history(history: &Path) -> String {
    fs::read_to_string(history).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::process::{Command, Stdio};

    /// Pasta temporária única para cada teste.
    fn scratch(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("ignis-usage-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    const COM_LIMITES: &str = r#"{"session_id":"x","rate_limits":{"five_hour":{"used_percentage":9,"resets_at":1767000000},"seven_day":{"used_percentage":34,"resets_at":"2026-12-28T12:00:00Z"}}}"#;
    const LIMITES_VAZIOS: &str = r#"{"session_id":"x","rate_limits":null}"#;
    const SEM_LIMITES: &str = r#"{"session_id":"x","cost":{"total_cost_usd":0}}"#;

    #[test]
    fn amostra_com_rate_limits_numericos_e_texto_iso() {
        let s = sample_from(COM_LIMITES, 1000).expect("deve haver amostra");
        assert_eq!(s, Sample { at: 1000, five_hour: 9.0, seven_day: 34.0 });
        // resets_at em número ou texto não muda a amostra.
        let so_iso = COM_LIMITES.replace("1767000000", "\"2026-12-28T12:00:00Z\"");
        assert!(sample_from(&so_iso, 1000).is_some());
    }

    #[test]
    fn contexto_do_json_do_claude_code() {
        let c = context_from(r#"{"context_window":{"used_percentage":62,"context_window_size":200000}}"#);
        assert_eq!(c, Some(Context { usado: Some(62.0), janela: Some(200_000) }));
        assert_eq!(context_from(r#"{"context_window":{"used_percentage":null}}"#), Some(Context { usado: None, janela: None }));
        assert_eq!(context_from("{}"), None);
    }

    #[test]
    fn json_sem_rate_limits_nao_gera_amostra() {
        assert!(sample_from(LIMITES_VAZIOS, 1000).is_none());
        assert!(sample_from(SEM_LIMITES, 1000).is_none());
        assert!(sample_from("", 1000).is_none());
        assert!(sample_from("não é json", 1000).is_none());
    }

    #[test]
    fn script_so_grava_quando_ha_rate_limits() {
        let dir = scratch("José da Silva");
        let usage = dir.join(USAGE_FILE);
        let linha = instalar_statusline(&dir).unwrap();

        let rodar_na_conta = |entrada: &str, conta: &str| {
            let (shell, opcao) = if cfg!(windows) { ("powershell", "-Command") } else { ("sh", "-c") };
            let mut filho = Command::new(shell)
                .args([opcao, linha.as_str()])
                .env("IGNIS_CONTA", conta)
                .stdin(Stdio::piped())
                .spawn()
                .expect("o shell deve existir");
            filho.stdin.take().unwrap().write_all(entrada.as_bytes()).unwrap();
            assert!(filho.wait().unwrap().success());
        };
        let rodar = |entrada: &str| rodar_na_conta(entrada, "");

        // 1) Com limites: grava.
        rodar(COM_LIMITES);
        assert_eq!(fs::read_to_string(&usage).unwrap(), COM_LIMITES);

        // 2) rate_limits null (terminal novo): não sobrescreve.
        rodar(LIMITES_VAZIOS);
        assert_eq!(fs::read_to_string(&usage).unwrap(), COM_LIMITES);

        // 3) Sem a chave rate_limits: também não sobrescreve.
        rodar(SEM_LIMITES);
        assert_eq!(fs::read_to_string(&usage).unwrap(), COM_LIMITES);

        // 4) Espaços no JSON (rate_limits : { ... }) continuam valendo.
        let com_espacos = COM_LIMITES.replace("\"rate_limits\":", "\"rate_limits\" : ");
        rodar(&com_espacos);
        assert_eq!(fs::read_to_string(&usage).unwrap(), com_espacos);

        // 5) Outra conta do Claude gasta outro plano: vai para o arquivo dela, e o da principal fica como estava.
        let outra = COM_LIMITES.replace("\"used_percentage\":9", "\"used_percentage\":77");
        rodar_na_conta(&outra, "c2");
        assert_eq!(fs::read_to_string(dir.join(usage_file("c2"))).unwrap(), outra);
        assert_eq!(fs::read_to_string(&usage).unwrap(), com_espacos);

        // 6) Nome de conta estranho não inventa arquivo: cai no da principal.
        rodar_na_conta(COM_LIMITES, "../fora");
        assert_eq!(fs::read_to_string(&usage).unwrap(), COM_LIMITES);
        assert!(!dir.join("..").join("fora").exists());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn cada_conta_tem_o_arquivo_dela_e_a_principal_fica_onde_sempre_esteve() {
        assert_eq!(usage_file(""), USAGE_FILE);
        assert_eq!(usage_file("principal"), USAGE_FILE);
        assert_eq!(usage_file("c2"), "claude-usage-c2.json");
        assert_eq!(history_file("c2"), "claude-usage-history-c2.jsonl");
        assert_eq!(history_file("principal"), HISTORY_FILE);
    }

    #[test]
    fn historico_respeita_intervalo_e_limite() {
        let dir = scratch("historico");
        let hist = dir.join(HISTORY_FILE);
        let amostra = |at| Sample { at, five_hour: 10.0, seven_day: 20.0 };

        assert!(append_sample(&hist, &amostra(1000)).unwrap());
        // Dentro de 60 s da última: não grava.
        assert!(!append_sample(&hist, &amostra(1030)).unwrap());
        assert!(append_sample(&hist, &amostra(1100)).unwrap());
        assert_eq!(read_history(&hist).lines().count(), 2);

        // Muitas amostras: fica só com as HISTORY_MAX_LINES mais recentes.
        for i in 0..(HISTORY_MAX_LINES as u64 + 50) {
            append_sample(&hist, &amostra(2000 + i * 60)).unwrap();
        }
        let conteudo = read_history(&hist);
        let linhas: Vec<&str> = conteudo.lines().collect();
        assert_eq!(linhas.len(), HISTORY_MAX_LINES);
        let ultima: Value = serde_json::from_str(linhas.last().unwrap()).unwrap();
        assert_eq!(ultima["t"].as_u64(), Some(2000 + (HISTORY_MAX_LINES as u64 + 49) * 60));

        let _ = fs::remove_dir_all(&dir);
    }
}
