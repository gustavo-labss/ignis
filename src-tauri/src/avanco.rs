//! O sinal de avanço de um bot rodando, para o vigia (src/vigia): os eventos do Claude Code
//! (`--output-format stream-json`) e o processador dos comandos que ele abriu.

use crate::bot::texto_da_acao;
use serde::Serialize;
use std::collections::HashMap;
use std::time::Instant;

/// Mudança no tempo de processador, em segundos, entre duas conferências para contar como avanço.
const CPU_MINIMA: f64 = 0.5;

pub struct Avanco {
    ultimo: Instant,
    passo: Option<String>,
    /// Comandos sem resultado ainda, pelo id da chamada.
    comandos: HashMap<String, Instant>,
    cpu: Option<f64>,
    /// Há comando aberto e não deu para medir o processador.
    cego: bool,
}

/// O que a tela recebe. Tempos em milissegundos; `sem_avanco` vazio é "não dá para saber".
#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Sinal {
    pub sem_avanco: Option<u64>,
    pub comando: Option<u64>,
    pub passo: Option<String>,
}

impl Avanco {
    pub fn novo(agora: Instant) -> Self {
        Avanco { ultimo: agora, passo: None, comandos: HashMap::new(), cpu: None, cego: false }
    }

    /// Lê uma linha da saída. Devolve se ela interessa à resposta final: os eventos do meio do
    /// caminho não são guardados, porque o resultado de uma ferramenta pode ser enorme.
    pub fn linha(&mut self, linha: &str, agora: Instant) -> bool {
        let Ok(json) = serde_json::from_str::<serde_json::Value>(linha.trim()) else { return true };
        let Some(tipo) = json["type"].as_str() else { return true };
        self.ultimo = agora;
        for parte in json["message"]["content"].as_array().into_iter().flatten() {
            match parte["type"].as_str() {
                Some("tool_use") => {
                    let nome = parte["name"].as_str().unwrap_or_default();
                    self.passo = Some(texto_da_acao(nome, &parte["input"]));
                    if matches!(nome, "Bash" | "PowerShell") {
                        self.comandos.insert(parte["id"].as_str().unwrap_or_default().into(), agora);
                    }
                }
                Some("tool_result") => {
                    self.comandos.remove(parte["tool_use_id"].as_str().unwrap_or_default());
                    if self.comandos.is_empty() {
                        (self.cpu, self.cego) = (None, false);
                    }
                }
                _ => {}
            }
        }
        tipo == "result"
    }

    pub fn com_comando(&self) -> bool {
        !self.comandos.is_empty()
    }

    /// Com um comando aberto, o processador dele é o único sinal. None: não deu para medir.
    pub fn processador(&mut self, segundos: Option<f64>, agora: Instant) {
        if !self.com_comando() {
            return;
        }
        self.cego = segundos.is_none();
        let Some(atual) = segundos else { return };
        // Para menos também conta: um processo terminou.
        if self.cpu.is_some_and(|antes| (atual - antes).abs() > CPU_MINIMA) {
            self.ultimo = agora;
        }
        self.cpu = Some(atual);
    }

    pub fn sinal(&self, agora: Instant) -> Sinal {
        let ms = |desde: Instant| agora.saturating_duration_since(desde).as_millis() as u64;
        Sinal {
            sem_avanco: (!self.cego).then(|| ms(self.ultimo)),
            comando: self.comandos.values().min().map(|d| ms(*d)),
            passo: self.passo.clone(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    const COMANDO: &str = r#"{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"npm\n run build"}}]}}"#;
    const PRONTO: &str = r#"{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"t1","content":"ok"}]}}"#;

    #[test]
    fn evento_e_avanco_e_so_o_resultado_fica_para_a_resposta() {
        let t0 = Instant::now();
        let em = |s: u64| t0 + Duration::from_secs(s);
        let mut a = Avanco::novo(t0);
        assert!(a.linha("aviso qualquer", em(5)), "o que não é evento continua indo para o erro");
        assert_eq!(a.sinal(em(60)).sem_avanco, Some(60_000));
        assert!(!a.linha(COMANDO, em(60)));
        assert_eq!(a.sinal(em(90)), Sinal { sem_avanco: Some(30_000), comando: Some(30_000), passo: Some("Bash: npm run build".into()) });
        assert!(!a.linha(PRONTO, em(100)));
        assert_eq!(a.sinal(em(100)).comando, None);
        assert!(a.linha(r#"{"type":"result","result":"oi"}"#, em(101)));
        assert!(a.linha(r#"{"result":"oi"}"#, em(102)));
    }

    #[test]
    fn comando_usando_o_processador_avanca_e_sem_medida_nao_se_sabe() {
        let t0 = Instant::now();
        let em = |s: u64| t0 + Duration::from_secs(s);
        let mut a = Avanco::novo(t0);
        a.processador(Some(9.0), em(1));
        a.linha(COMANDO, em(10));
        a.processador(Some(2.0), em(70));
        a.processador(Some(2.1), em(130));
        assert_eq!(a.sinal(em(130)).sem_avanco, Some(120_000), "quase parado não é avanço");
        a.processador(Some(30.0), em(190));
        assert_eq!(a.sinal(em(190)).sem_avanco, Some(0));
        a.processador(None, em(250));
        assert_eq!(a.sinal(em(250)).sem_avanco, None);
        a.linha(PRONTO, em(260));
        assert_eq!(a.sinal(em(260)).sem_avanco, Some(0));
    }
}
