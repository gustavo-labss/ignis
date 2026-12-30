//! Entrar numa conta do Claude pelo navegador.
//!
//! `claude auth login` mostra um endereço, abre o navegador e fica esperando. O endereço vai para a
//! tela num aviso, para o usuário poder abri-lo noutro navegador (é por ele que se escolhe a conta).
//! Se a página pedir para colar um código, ele chega pela tela e entra pela entrada padrão.
//! Um login que não termina em dez minutos é encerrado, com os processos que ele abriu.

use super::pasta::Ambiente;
use crate::platform;
use std::io::{Read, Write};
use std::process::{Child, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

/// Mais do que isto esperando o navegador é desistência.
const LIMITE: Duration = Duration::from_secs(10 * 60);
/// Evento com o endereço para abrir no navegador.
const EVENTO_ENDERECO: &str = "contas-claude-endereco";

struct Entrando {
    pid: u32,
    entrada: std::process::ChildStdin,
    cancelado: Arc<AtomicBool>,
}

/// Um login por vez: dois ao mesmo tempo disputariam o mesmo navegador.
static ENTRANDO: Mutex<Option<Entrando>> = Mutex::new(None);

fn guardadas() -> std::sync::MutexGuard<'static, Option<Entrando>> {
    ENTRANDO.lock().unwrap_or_else(|e| e.into_inner())
}

/// O código que a página mostrou, quando ela pede para colar.
pub fn codigo(texto: &str) -> Result<(), String> {
    let mut guarda = guardadas();
    let Some(entrando) = guarda.as_mut() else {
        return Err("Não há login em andamento.".into());
    };
    let linha = format!("{}\n", texto.trim());
    entrando.entrada.write_all(linha.as_bytes()).map_err(|e| format!("Não consegui mandar o código: {e}"))?;
    entrando.entrada.flush().map_err(|e| format!("Não consegui mandar o código: {e}"))
}

/// Desiste do login em andamento.
pub fn cancelar() {
    let pid = {
        let mut guarda = guardadas();
        guarda.as_mut().map(|e| {
            e.cancelado.store(true, Ordering::Relaxed);
            e.pid
        })
    };
    if let Some(pid) = pid {
        platform::kill_tree(pid);
    }
}

pub fn em_andamento() -> bool {
    guardadas().is_some()
}

/// Lê a saída do processo em pedaços, juntando tudo e avisando a tela no primeiro endereço que aparecer.
fn acompanhar<R: Read + Send + 'static>(mut fonte: R, tudo: Arc<Mutex<String>>, app: Option<AppHandle>) -> std::thread::JoinHandle<()> {
    std::thread::spawn(move || {
        let mut buffer = [0u8; 4096];
        let mut avisou = app.is_none();
        loop {
            match fonte.read(&mut buffer) {
                Ok(0) | Err(_) => return,
                Ok(n) => {
                    let mut texto = tudo.lock().unwrap_or_else(|e| e.into_inner());
                    texto.push_str(&String::from_utf8_lossy(&buffer[..n]));
                    if !avisou {
                        if let Some(endereco) = endereco_em(&texto) {
                            avisou = true;
                            if let Some(app) = &app {
                                let _ = app.emit(EVENTO_ENDERECO, endereco);
                            }
                        }
                    }
                }
            }
        }
    })
}

/// O primeiro endereço de internet no texto, sem a pontuação que vem colada no fim.
pub fn endereco_em(texto: &str) -> Option<String> {
    let inicio = texto.find("https://")?;
    let resto = &texto[inicio..];
    let fim = resto.find(|c: char| c.is_whitespace() || c == '"' || c == '\'').unwrap_or(resto.len());
    let endereco = resto[..fim].trim_end_matches(['.', ',', ')', ']']).to_string();
    // Um endereço cortado no meio da leitura não serve: ele chega inteiro no pedaço seguinte.
    (fim < resto.len() && endereco.len() > "https://".len()).then_some(endereco)
}

/// O que dizer quando o Claude Code sai sem completar o login.
fn explicar(saida: &str, erro: &str) -> String {
    let detalhe = [erro.trim(), saida.trim()]
        .into_iter()
        .flat_map(|t| t.lines().rev())
        .map(str::trim)
        .find(|l| !l.is_empty() && !l.contains("https://"));
    format!("O login não foi concluído. {}", detalhe.unwrap_or("Tente de novo."))
}

/// Abre o login e espera o navegador. Devolve quando a conta está conectada.
pub fn entrar(app: &AppHandle, ambiente: &Ambiente, email: Option<&str>) -> Result<(), String> {
    if em_andamento() {
        return Err("Já há um login em andamento. Termine ou cancele antes.".into());
    }
    let linha = platform::claude_command();
    let mut cmd = platform::background(&linha[0]);
    cmd.args(&linha[1..]).args(["auth", "login", "--claudeai"]);
    if let Some(email) = email {
        cmd.args(["--email", email]);
    }
    for (chave, valor) in &ambiente.por {
        cmd.env(chave, valor);
    }
    for chave in &ambiente.tirar {
        cmd.env_remove(chave);
    }
    cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());

    let mut filho: Child = cmd.spawn().map_err(|e| format!("Não consegui abrir o Claude Code. Ele está instalado? ({e})"))?;
    let pid = filho.id();
    let (Some(entrada), Some(saida), Some(erro)) = (filho.stdin.take(), filho.stdout.take(), filho.stderr.take()) else {
        platform::kill_tree(pid);
        return Err("Não consegui falar com o Claude Code.".into());
    };
    let cancelado = Arc::new(AtomicBool::new(false));
    *guardadas() = Some(Entrando { pid, entrada, cancelado: cancelado.clone() });

    let (texto, texto_erro) = (Arc::new(Mutex::new(String::new())), Arc::new(Mutex::new(String::new())));
    let leitores = [acompanhar(saida, texto.clone(), Some(app.clone())), acompanhar(erro, texto_erro.clone(), None)];

    let comeco = Instant::now();
    let fim = loop {
        match filho.try_wait() {
            Ok(Some(estado)) => break Ok(estado.success()),
            Err(e) => break Err(format!("Não consegui acompanhar o login: {e}")),
            Ok(None) => {}
        }
        if cancelado.load(Ordering::Relaxed) {
            break Err("Login cancelado.".into());
        }
        if comeco.elapsed() > LIMITE {
            platform::kill_tree(pid);
            break Err("O login passou de dez minutos sem terminar e foi encerrado.".into());
        }
        std::thread::sleep(Duration::from_millis(200));
    };
    *guardadas() = None;
    // Com o processo encerrado a leitura acaba sozinha; sem isso o texto poderia vir pela metade.
    let _ = filho.wait();
    for leitor in leitores {
        let _ = leitor.join();
    }
    let ler = |t: &Arc<Mutex<String>>| t.lock().unwrap_or_else(|e| e.into_inner()).clone();
    match fim {
        Ok(true) => Ok(()),
        Ok(false) => Err(explicar(&ler(&texto), &ler(&texto_erro))),
        Err(e) => Err(e),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn acha_o_endereco_e_espera_ele_chegar_inteiro() {
        let inteiro = "Browser didn't open? Use the url below:\n\nhttps://claude.ai/oauth/authorize?code=1&state=abc\n\nPaste code here if prompted >";
        assert_eq!(endereco_em(inteiro).unwrap(), "https://claude.ai/oauth/authorize?code=1&state=abc");
        // Ainda chegando: não avisa a tela com meio endereço.
        assert_eq!(endereco_em("abra https://claude.ai/oauth/auth"), None);
        assert_eq!(endereco_em("sem endereço nenhum\n"), None);
        // A pontuação colada no fim não faz parte.
        assert_eq!(endereco_em("Abra https://claude.ai/oauth. Depois volte.").unwrap(), "https://claude.ai/oauth");
    }

    #[test]
    fn a_explicacao_usa_a_ultima_linha_util() {
        assert_eq!(explicar("", "Error: login timed out\n"), "O login não foi concluído. Error: login timed out");
        // O endereço já foi mostrado na tela: não serve de explicação.
        assert_eq!(explicar("abra https://claude.ai/x\n", ""), "O login não foi concluído. Tente de novo.");
        assert_eq!(explicar("", ""), "O login não foi concluído. Tente de novo.");
    }

    #[test]
    fn sem_login_em_andamento_o_codigo_avisa_em_vez_de_travar() {
        assert!(!em_andamento());
        assert!(codigo("123").is_err());
        cancelar();
    }
}
