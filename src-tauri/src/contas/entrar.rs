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
    /// Só existem depois que o processo abriu: entre a reserva e ele, o login já conta como em andamento.
    pid: Option<u32>,
    entrada: Option<std::process::ChildStdin>,
    cancelado: Arc<AtomicBool>,
    quem: Quem,
}

/// Quem está com a vez do login. Quem chega depois precisa saber o que está esperando.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Quem {
    /// Um login que a pessoa começou: pode demorar o quanto ela levar no navegador.
    Pessoa,
    /// A conferência de um login que ficou pela metade, ao abrir o app. Termina sozinha em
    /// segundos: quem chega no meio espera, em vez de levar um "já há um login em andamento".
    Limpeza,
}

/// Um login por vez: dois ao mesmo tempo disputariam o mesmo navegador.
static ENTRANDO: Mutex<Option<Entrando>> = Mutex::new(None);

fn guardadas() -> std::sync::MutexGuard<'static, Option<Entrando>> {
    ENTRANDO.lock().unwrap_or_else(|e| e.into_inner())
}

/// Pega a vez numa trava só: conferir e marcar em dois passos deixaria dois cliques seguidos
/// abrirem dois logins ao mesmo tempo. É reservada antes de escolher o id da conta, porque dois
/// logins começando juntos escolheriam o mesmo id e um limparia a pasta do outro.
pub fn reservar() -> Result<Vez, String> {
    reservar_como(Quem::Pessoa, ESPERAR_A_LIMPEZA)
}

/// Quanto um login novo espera pela limpeza que está acontecendo. Ela tem prazo próprio, o da
/// conferência, e termina sozinha; o teto daqui é só para nada ficar pendurado.
const ESPERAR_A_LIMPEZA: Duration = Duration::from_secs(30);

/// A vez, dizendo quem a quer e quanto ela espera pela limpeza que estiver acontecendo. Esperar
/// por um login da pessoa não faria sentido: ele dura o tempo que ela levar no navegador.
pub fn reservar_como(quem: Quem, espera: Duration) -> Result<Vez, String> {
    let comeco = Instant::now();
    loop {
        {
            let mut guarda = guardadas();
            match guarda.as_ref().map(|e| e.quem) {
                None => {
                    let cancelado = Arc::new(AtomicBool::new(false));
                    *guarda = Some(Entrando { pid: None, entrada: None, cancelado: cancelado.clone(), quem });
                    return Ok(Vez { cancelado });
                }
                Some(Quem::Pessoa) => return Err("Já há um login em andamento. Termine ou cancele antes.".into()),
                Some(Quem::Limpeza) if comeco.elapsed() >= espera => {
                    return Err("Ainda estou conferindo um login que ficou pela metade. Tente de novo em alguns segundos.".into());
                }
                Some(Quem::Limpeza) => {}
            }
        }
        std::thread::sleep(Duration::from_millis(50));
    }
}

/// A vez de quem está entrando. Devolvida ao sair, por qualquer caminho, inclusive erro no meio.
pub struct Vez {
    cancelado: Arc<AtomicBool>,
}
impl Vez {
    /// A pessoa clicou em Cancelar? Vale até o fim do login, não só enquanto o processo roda:
    /// depois dele ainda vem a conferência da conta, e ali o clique também conta.
    pub fn cancelado(&self) -> bool {
        self.cancelado.load(Ordering::Relaxed)
    }
}
impl Drop for Vez {
    fn drop(&mut self) {
        *guardadas() = None;
    }
}

/// O código que a página mostrou, quando ela pede para colar.
pub fn codigo(texto: &str) -> Result<(), String> {
    let mut guarda = guardadas();
    let Some(entrada) = guarda.as_mut().and_then(|e| e.entrada.as_mut()) else {
        return Err("Não há login em andamento.".into());
    };
    let linha = format!("{}\n", texto.trim());
    entrada.write_all(linha.as_bytes()).map_err(|e| format!("Não consegui mandar o código: {e}"))?;
    entrada.flush().map_err(|e| format!("Não consegui mandar o código: {e}"))
}

/// Desiste do login em andamento.
pub fn cancelar() {
    let pid = {
        let mut guarda = guardadas();
        guarda.as_mut().and_then(|e| {
            e.cancelado.store(true, Ordering::Relaxed);
            e.pid
        })
    };
    if let Some(pid) = pid {
        platform::kill_tree(pid);
    }
}


#[cfg(test)]
fn em_andamento() -> bool {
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

/// Os sites do login do Claude. O endereço sai de um processo e vai virar botão na tela:
/// só estes três, e os subdomínios deles, podem ser mostrados e abertos.
const SITES: [&str; 3] = ["claude.ai", "claude.com", "anthropic.com"];

/// O endereço é de um dos sites do Claude? Vale o host inteiro, não o começo nem o fim dele:
/// `claude.ai.outro.com` e `naoeclaude.ai` não são o Claude, e `https://claude.ai@outro.com`
/// abriria `outro.com`.
fn do_claude(endereco: &str) -> bool {
    let Some(resto) = endereco.strip_prefix("https://") else {
        return false;
    };
    let autoridade = resto.split(['/', '?', '#']).next().unwrap_or_default();
    if autoridade.contains('@') {
        return false;
    }
    let host = autoridade.split(':').next().unwrap_or_default().trim_end_matches('.').to_ascii_lowercase();
    // O navegador acaba o host em sinais que este código não separa (a barra invertida, por
    // exemplo): um host com qualquer coisa fora de letra, número, ponto e traço não é o que ele
    // vai abrir, e aqui ele não passa.
    if !host.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-') {
        return false;
    }
    SITES.iter().any(|site| host == *site || host.ends_with(&format!(".{site}")))
}

/// O primeiro endereço do Claude no texto, sem a pontuação que vem colada no fim.
pub fn endereco_em(texto: &str) -> Option<String> {
    let mut resto = texto;
    while let Some(inicio) = resto.find("https://") {
        resto = &resto[inicio..];
        // Um endereço cortado no meio da leitura não serve: ele chega inteiro no pedaço seguinte.
        let fim = resto.find(|c: char| c.is_whitespace() || c == '"' || c == '\'')?;
        let endereco = resto[..fim].trim_end_matches(['.', ',', ')', ']']).to_string();
        if do_claude(&endereco) {
            return Some(endereco);
        }
        resto = &resto[fim..];
    }
    None
}

/// O que dizer quando o Claude Code sai sem completar o login. A última linha dele é um erro
/// técnico em inglês, que não diz a ninguém o que fazer: ela fica no log, para quem for procurar
/// defeito, e a tela recebe o passo que resolve — quase sempre o código colado errado ou vencido.
fn explicar(saida: &str, erro: &str) -> String {
    let detalhe = [erro.trim(), saida.trim()]
        .into_iter()
        .flat_map(|t| t.lines().rev())
        .map(str::trim)
        .find(|l| !l.is_empty() && !l.contains("https://"));
    if let Some(detalhe) = detalhe {
        eprintln!("login do Claude Code não concluído: {detalhe}");
    }
    "O login não foi concluído. Confira o código e tente de novo.".into()
}

/// Abre o login e espera o navegador. Devolve quando a conta está conectada.
pub fn entrar(app: Option<&AppHandle>, ambiente: &Ambiente, email: Option<&str>, vez: &Vez) -> Result<(), String> {
    let cancelado = vez.cancelado.clone();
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
    if let Some(vez) = guardadas().as_mut() {
        (vez.pid, vez.entrada) = (Some(pid), Some(entrada));
    }

    let (texto, texto_erro) = (Arc::new(Mutex::new(String::new())), Arc::new(Mutex::new(String::new())));
    let leitores = [acompanhar(saida, texto.clone(), app.cloned()), acompanhar(erro, texto_erro.clone(), None)];

    let comeco = Instant::now();
    let fim = loop {
        match filho.try_wait() {
            Ok(Some(estado)) => break Ok(estado.success()),
            Err(e) => break Err(format!("Não consegui acompanhar o login: {e}")),
            Ok(None) => {}
        }
        if cancelado.load(Ordering::Relaxed) {
            // Quem cancelou pode ter clicado antes de este processo existir: ele não foi
            // encerrado por lá, e esperar por ele seria esperar o navegador que ninguém vai abrir.
            platform::kill_tree(pid);
            break Err("Login cancelado.".into());
        }
        if comeco.elapsed() > LIMITE {
            platform::kill_tree(pid);
            break Err("O login passou de dez minutos sem terminar e foi encerrado.".into());
        }
        std::thread::sleep(Duration::from_millis(200));
    };
    // Com o processo encerrado a leitura acaba sozinha; sem isso o texto poderia vir pela metade.
    let _ = filho.wait();
    for leitor in leitores {
        let _ = leitor.join();
    }
    let ler = |t: &Arc<Mutex<String>>| t.lock().unwrap_or_else(|e| e.into_inner()).clone();
    match fim {
        Ok(true) => Ok(()),
        // Cancelar encerra o processo por fora: ele pode acabar entre o clique e a volta do laço
        // acima. Quem cancelou não precisa ouvir que o código estava errado.
        Ok(false) if cancelado.load(Ordering::Relaxed) => Err("Login cancelado.".into()),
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

    /// O erro do Claude Code não vira texto de tela: ele vem em inglês, fala de OAuth e de token,
    /// e quem está na frente do computador não tem o que fazer com isso.
    #[test]
    fn a_explicacao_diz_o_que_fazer_e_nao_mostra_o_erro_cru() {
        let certo = "O login não foi concluído. Confira o código e tente de novo.";
        assert_eq!(explicar("", "Error: OAuth token exchange failed (invalid_grant)\n"), certo);
        assert_eq!(explicar("abra https://claude.ai/x\n", ""), certo);
        assert_eq!(explicar("", ""), certo);
    }

    /// O endereço vira botão na tela: nada que não seja do Claude passa daqui.
    #[test]
    fn so_endereco_do_claude_chega_na_tela() {
        for bom in [
            "https://claude.ai/oauth/authorize?code=1",
            "https://console.anthropic.com/x",
            "https://claude.com/login",
            "https://CLAUDE.AI/x",
        ] {
            assert!(do_claude(bom), "{bom}");
        }
        for ruim in [
            "https://claude.ai.outro.com/x",
            "https://naoeclaude.ai/x",
            "https://outro.com/claude.ai",
            "https://claude.ai@outro.com/x",
            "http://claude.ai/x",
            "https://anthropic.com.br/x",
            // O navegador abre `evil.example`: para ele a barra invertida acaba o host.
            r"https://evil.example\.claude.ai/x",
            "https://evil.example%2F.claude.ai/x",
            "https://evil.example?.claude.ai",
        ] {
            assert!(!do_claude(ruim), "{ruim}");
        }
        // No meio do texto, o que vale é o do Claude, mesmo vindo depois de outro.
        assert_eq!(endereco_em("veja https://outro.com/x e https://claude.ai/oauth \n").unwrap(), "https://claude.ai/oauth");
        assert_eq!(endereco_em("só https://outro.com/x \n"), None);
    }

    /// Dois cliques seguidos em "Adicionar conta" não podem abrir dois logins.
    #[test]
    fn sem_login_em_andamento_o_codigo_avisa_e_a_vez_e_de_um_so() {
        assert!(!em_andamento());
        assert!(codigo("123").is_err());
        cancelar();

        let vez = reservar().unwrap();
        assert!(em_andamento(), "a vez vale desde a reserva, antes mesmo de o processo abrir");
        assert!(reservar().is_err());
        // Ainda sem processo: o código não tem para onde ir, mas não derruba nada.
        assert!(codigo("123").is_err());
        cancelar();
        drop(vez);
        assert!(!em_andamento());
    }
}
