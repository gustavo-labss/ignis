//! Várias contas do Claude no IGNIS.
//!
//! Quem troca de conta é o usuário, com um clique; o IGNIS nunca troca sozinho. A conta escolhida
//! vale para os bots e para os terminais do Claude abertos daí em diante; um terminal já aberto
//! continua na conta em que abriu.
//!
//! O que fica no disco é deste computador: `<dados>/contas-claude/contas.json` com a conta em uso,
//! a conta fixada em cada bot e a lista de contas, e uma pasta por conta ao lado. Nada disso vai
//! para a nuvem nem para a troca de conta do IGNIS (ver `sincronia/dados.rs`): levaria login.

mod entrar;
mod pasta;
#[cfg(test)]
mod testes_do_login;

pub use pasta::Ambiente;
#[cfg(test)]
pub use pasta::CONFIG_DIR;

use crate::{platform, status_dir};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

/// A conta de sempre, a que está em `~/.claude`. Não pode ser removida.
pub const PRINCIPAL: &str = "principal";
/// Pasta das contas, dentro da pasta de dados. O nome `contas/` já é da troca de conta do IGNIS.
const PASTA: &str = "contas-claude";
/// Para onde vai a pasta de uma conta removida: nada do usuário é apagado.
const EXCLUIDAS: &str = "contas-claude-excluidas";
const ARQUIVO: &str = "contas.json";
/// Avisa todas as janelas de qualquer mudança nas contas.
const EVENTO: &str = "contas-claude";

/// Uma conta, como fica gravada.
#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
pub struct Conta {
    pub id: String,
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub plano: String,
    /// Organização do login: com o mesmo email, é ela que diz se a conta é a mesma.
    #[serde(default)]
    pub org: String,
}

/// O arquivo `contas.json`.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Registro {
    /// Conta usada nos próximos pedidos.
    pub em_uso: String,
    /// Conta fixada em cada bot. Sem entrada, o bot usa a que estiver em uso.
    pub bots: BTreeMap<String, String>,
    pub contas: Vec<Conta>,
    /// Contas em que o login começou e não terminou em conta cadastrada. Enquanto um id está
    /// aqui, a pasta dele pode ter login dentro sem nada na tela — é o caso de o IGNIS ter
    /// fechado no meio do login. A próxima abertura limpa.
    pub pendentes: Vec<String>,
    /// Ids que não voltam a ser de outra conta: os que já foram de uma conta cadastrada e os de
    /// tentativa que o IGNIS não viu terminar. O consumo é guardado por id (ver usage.rs), então
    /// reaproveitar um id faria a conta nova nascer com o gasto da antiga no painel; e a pasta de
    /// uma tentativa interrompida ainda pode receber o login de antes. Cancelar um login aqui
    /// dentro não põe nada nesta lista: o processo acabou junto, e a pasta serve de novo.
    pub usados: Vec<String>,
}

/// Uma conta como a tela a mostra.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ContaNaTela {
    pub id: String,
    pub email: String,
    pub plano: String,
    /// `None` enquanto o login ainda não foi conferido nesta sessão.
    pub conectada: Option<bool>,
}

/// O que a tela recebe a cada mudança.
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Estado {
    pub em_uso: String,
    pub contas: Vec<ContaNaTela>,
    pub bots: BTreeMap<String, String>,
    /// Nomes (nunca valores) do que está no `settings.json` de todas as contas e passaria na
    /// frente da conta escolhida. Vazio é o normal.
    pub avisos: Vec<String>,
    /// O mesmo, para o que vem do ambiente em que o IGNIS abriu: a saída é outra, porque não
    /// adianta mexer no arquivo.
    pub avisos_do_ambiente: Vec<String>,
    /// Recado de uma vez só sobre o que acabou de acontecer, para a tela mostrar e esquecer.
    /// Não é estado: não vale para quem só estava ouvindo as mudanças.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub recado: Option<String>,
}

/// Uma gravação por vez: duas janelas podem mexer nas contas ao mesmo tempo.
static TRAVA: Mutex<()> = Mutex::new(());
/// Quem estava conectada na última conferência desta sessão. Não vai para o disco.
static CONECTADAS: Mutex<BTreeMap<String, bool>> = Mutex::new(BTreeMap::new());

/// Id de conta: o mesmo que os scripts de consumo aceitam em `IGNIS_CONTA` (ver usage.rs).
pub fn id_valido(id: &str) -> bool {
    !id.is_empty() && id.len() <= 40 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

fn base() -> Result<PathBuf, String> {
    Ok(status_dir()?.join(PASTA))
}

/// As pastas que guardam conta: a das contas em uso e a das removidas, cuja pasta fica guardada
/// por um tempo. Nenhuma das duas é assunto de bot: ninguém além do IGNIS tem o que ler aí.
pub fn pastas_das_contas() -> Result<[PathBuf; 2], String> {
    let base = base()?;
    let excluidas = base.with_file_name(EXCLUIDAS);
    Ok([base, excluidas])
}

/// A pasta de uma conta. `None` na principal, que usa a pasta de sempre do Claude Code.
pub fn pasta_da_conta(base: &Path, id: &str) -> Result<Option<PathBuf>, String> {
    if id == PRINCIPAL {
        return Ok(None);
    }
    if !id_valido(id) {
        return Err("Conta inválida".into());
    }
    Ok(Some(base.join(id)))
}

// ---------- O arquivo ----------

/// O arquivo atual não dá para entender: guarda uma cópia ao lado antes de refazê-lo.
fn guardar_ilegivel(arquivo: &Path) {
    let agora = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis());
    let _ = fs::copy(arquivo, arquivo.with_extension(format!("ilegivel-{agora}")));
}

/// A principal sempre existe e vem primeiro; o que aponta para conta que sumiu volta para ela.
fn arrumar(r: &mut Registro) {
    r.contas.retain(|c| id_valido(&c.id));
    r.contas.dedup_by(|a, b| a.id == b.id);
    match r.contas.iter().position(|c| c.id == PRINCIPAL) {
        Some(i) => r.contas[..=i].rotate_right(1),
        None => r.contas.insert(0, Conta { id: PRINCIPAL.into(), ..Conta::default() }),
    }
    let existe: Vec<String> = r.contas.iter().map(|c| c.id.clone()).collect();
    if !existe.contains(&r.em_uso) {
        r.em_uso = PRINCIPAL.into();
    }
    r.bots.retain(|_, conta| existe.contains(conta));
    // A principal nunca fica pendente: o login dela é o do Claude Code deste computador.
    r.pendentes.retain(|p| id_valido(p) && p != PRINCIPAL);
    r.pendentes.sort();
    r.pendentes.dedup();
    // Quem está na lista hoje também já gastou com este id: ele nunca serve para outra conta.
    r.usados.extend(r.contas.iter().map(|c| c.id.clone()));
    r.usados.retain(|u| id_valido(u) && u != PRINCIPAL);
    r.usados.sort();
    r.usados.dedup();
}

/// Lê o cadastro. Falha quando o arquivo está lá e não dá para lê-lo: seguir com a lista vazia
/// faria a próxima gravação apagar as contas da pessoa. Conteúdo que não dá para entender é
/// outra coisa — aí uma cópia fica ao lado e o cadastro é refeito.
fn ler(base: &Path) -> Result<Registro, String> {
    let arquivo = base.join(ARQUIVO);
    let texto = match fs::read_to_string(&arquivo) {
        Ok(t) => t,
        // Nunca houve arquivo: instalação nova, e a lista nasce só com a principal.
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
        // O motivo do sistema vem em inglês e não diz o que fazer: quem lê é a pessoa.
        Err(_) => return Err(SEM_O_ARQUIVO.to_string()),
    };
    let mut r = if texto.trim().is_empty() {
        Registro::default()
    } else {
        serde_json::from_str(&texto).unwrap_or_else(|_| {
            guardar_ilegivel(&arquivo);
            Registro::default()
        })
    };
    arrumar(&mut r);
    Ok(r)
}

/// Grava em arquivo temporário e troca: nem falta de disco nem queda de energia perdem o que havia.
fn gravar(base: &Path, r: &Registro) -> Result<(), String> {
    // A pasta guarda login e servidores MCP: nasce só para o dono.
    pasta::criar_pasta_do_dono(base)?;
    let (arquivo, tmp) = (base.join(ARQUIVO), base.join(format!("{ARQUIVO}.tmp")));
    let texto = serde_json::to_string_pretty(r).map_err(|e| e.to_string())?;
    fs::write(&tmp, texto).map_err(|e| format!("Não consegui gravar as contas: {e}"))?;
    fs::rename(&tmp, &arquivo).map_err(|e| format!("Não consegui gravar as contas: {e}"))
}

/// Lê, muda e grava com a trava segurada; devolve o estado novo.
fn mudar<T>(f: impl FnOnce(&Path, &mut Registro) -> Result<T, String>) -> Result<(T, Estado), String> {
    let _trava = TRAVA.lock().unwrap_or_else(|e| e.into_inner());
    let base = base()?;
    let mut r = ler(&base)?;
    let saida = f(&base, &mut r)?;
    arrumar(&mut r);
    gravar(&base, &r)?;
    Ok((saida, estado(&r)))
}

/// Quando o arquivo das contas está lá e não abre. Seguir assim mesmo gastaria o plano de uma
/// conta que ninguém escolheu: o IGNIS para e diz onde olhar.
const SEM_O_ARQUIVO: &str =
    "Não consegui ler a lista de contas do Claude. Confira quem pode ler o arquivo contas.json, dentro de contas-claude na pasta de dados do IGNIS, e tente de novo.";

/// O cadastro como está no disco. Sem conseguir ler, vale a lista vazia — e ela não passou por
/// `arrumar`, então a conta em uso fica vazia e quem for usá-la para valer para em `ambiente`.
/// Quem vai gravar passa por `mudar`, e lá a leitura que falha para tudo.
fn agora() -> Registro {
    ler_agora().unwrap_or_default()
}

/// O mesmo, dizendo por que não deu, para quem tem onde mostrar.
fn ler_agora() -> Result<Registro, String> {
    let _trava = TRAVA.lock().unwrap_or_else(|e| e.into_inner());
    base().and_then(|b| ler(&b))
}

/// O `settings.json` da pessoa e o ambiente em que o IGNIS abriu valem na conta principal. Se
/// algum deles traz chave de API, outro provedor ou um `apiKeyHelper`, a conta escolhida na tela
/// não é a que vai pagar: a tela precisa dizer isso, e de onde tirar.
fn avisos() -> pasta::PassamNaFrente {
    let Ok(home) = pasta::claude_home() else {
        return pasta::PassamNaFrente::default();
    };
    pasta::chaves_que_passam_na_frente(&home.join("settings.json"))
}

fn estado(r: &Registro) -> Estado {
    let conhecidas = CONECTADAS.lock().unwrap_or_else(|e| e.into_inner());
    let passam = avisos();
    Estado {
        em_uso: r.em_uso.clone(),
        bots: r.bots.clone(),
        avisos: passam.no_arquivo,
        avisos_do_ambiente: passam.no_ambiente,
        recado: None,
        contas: r
            .contas
            .iter()
            .map(|c| ContaNaTela { id: c.id.clone(), email: c.email.clone(), plano: c.plano.clone(), conectada: conhecidas.get(&c.id).copied() })
            .collect(),
    }
}

/// Avisa as janelas. `None` nos testes, que rodam sem app montado: a conta não depende da tela.
fn avisar(app: Option<&AppHandle>, estado: &Estado) {
    if let Some(app) = app {
        let _ = app.emit(EVENTO, estado);
    }
}

// ---------- Qual conta vale ----------

/// A conta em uso agora.
pub fn em_uso() -> String {
    agora().em_uso
}

/// Todas as contas cadastradas, a principal primeiro.
pub fn ids() -> Vec<String> {
    agora().contas.into_iter().map(|c| c.id).collect()
}

/// A conta com que um bot roda: a fixada nele ou a que estiver em uso.
pub fn do_bot(bot: &str) -> String {
    let r = agora();
    r.bots.get(bot).cloned().unwrap_or(r.em_uso)
}

/// Deixa a pasta da conta pronta e devolve o ambiente do Claude Code.
/// Na principal nunca há o que preparar, então ela nunca falha.
pub fn ambiente(id: &str) -> Result<Ambiente, String> {
    // Conta em uso vazia só acontece quando o cadastro não pôde ser lido (ver `agora`).
    if id.is_empty() {
        return Err(SEM_O_ARQUIVO.into());
    }
    let pasta = pasta_da_conta(&base()?, id)?;
    if let Some(pasta) = &pasta {
        pasta::preparar(pasta, &pasta::claude_home()?)?;
    }
    Ok(pasta::ambiente_da_conta(id, pasta.as_deref()))
}

/// O ambiente da conta de um bot.
pub fn ambiente_do_bot(bot: &str) -> Result<Ambiente, String> {
    ambiente_para_usar(&do_bot(bot))
}

/// Quanto esperar por uma conta que ainda está sendo conferida. A conferência tem prazo próprio,
/// e a limpeza que segura a vez do login termina dentro dele; passou disso, a conta não é usada.
const LIMITE_DA_ESPERA: std::time::Duration = std::time::Duration::from_secs(25);

/// O ambiente de quem vai gastar o plano: bot ou terminal do Claude Code. Conta com login pela
/// metade não entra em uso antes de conferida — a pasta dela pode estar com o login de outra
/// conta dentro, e o gasto iria para a assinatura errada, com a tela mostrando a de antes.
/// Quem não tem pendência nenhuma passa direto.
pub fn ambiente_para_usar(id: &str) -> Result<Ambiente, String> {
    esperar_a_conferencia(id)?;
    ambiente(id)
}

/// Espera a marca de pendente sair. Ela sai quando a conferência responde — e, se não responder,
/// fica: então há um teto, e no teto a conta não é usada.
fn esperar_a_conferencia(id: &str) -> Result<(), String> {
    let comeco = std::time::Instant::now();
    while agora().pendentes.iter().any(|p| p == id) {
        if comeco.elapsed() >= LIMITE_DA_ESPERA {
            let r = agora();
            let nome = r.contas.iter().find(|c| c.id == id).map(|c| c.email.clone()).filter(|e| !e.is_empty()).unwrap_or_else(|| id.to_string());
            return Err(format!(
                "A conta {nome} está com um login pela metade, e ainda não dá para saber qual login está dentro dela. Espere o login terminar, ou entre nela de novo na seção Contas do Claude, e tente outra vez."
            ));
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    Ok(())
}

impl Ambiente {
    /// Põe o processo na conta.
    pub fn aplicar(&self, cmd: &mut std::process::Command) {
        for (chave, valor) in &self.por {
            cmd.env(chave, valor);
        }
        for chave in &self.tirar {
            cmd.env_remove(chave);
        }
    }

    /// O mesmo, no terminal com PTY.
    pub fn aplicar_no_terminal(&self, cmd: &mut portable_pty::CommandBuilder) {
        for (chave, valor) in &self.por {
            cmd.env(chave, valor);
        }
        for chave in &self.tirar {
            cmd.env_remove(chave);
        }
    }
}

// ---------- Conferir o login ----------

/// "max_20x" vira "Max 20x".
fn plano_bonito(bruto: &str) -> String {
    bruto
        .split(['_', '-', ' '])
        .filter(|p| !p.is_empty())
        .map(|p| {
            let mut c = p.chars();
            match c.next() {
                Some(primeira) => primeira.to_uppercase().collect::<String>() + c.as_str(),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

/// O que `claude auth status --json` conta sobre uma conta.
fn do_json_do_status(json: &str) -> Option<(bool, String, String, String)> {
    let v: serde_json::Value = serde_json::from_str(json.trim()).ok()?;
    let texto = |chave: &str| v.get(chave).and_then(serde_json::Value::as_str).unwrap_or_default().to_string();
    let plano = [texto("subscriptionType"), texto("planTier")].into_iter().find(|p| !p.is_empty()).unwrap_or_default();
    Some((v.get("loggedIn")?.as_bool().unwrap_or(false), texto("email"), plano_bonito(&plano), texto("orgId")))
}

/// O que uma conferência pode achar: conectada, e-mail, plano e organização.
type Achado = (bool, String, String, String);

/// Quanto cada conferência pode demorar. O `claude auth status` fala com a Anthropic, e já
/// apareceu preso sem responder. Passou disso, o processo sai e a conta fica "não conferida":
/// é melhor não saber do que deixar o app parado esperando.
const LIMITE_DA_CONFERENCIA: std::time::Duration = std::time::Duration::from_secs(20);

/// Pergunta ao Claude Code quem está conectado nessa conta. `None` quando nem deu para perguntar.
/// Roda sem a trava das contas na mão: enquanto ele responde, o resto do app continua andando.
fn conferir_uma(id: &str) -> Option<Achado> {
    let ambiente = ambiente(id).ok()?;
    let linha = platform::claude_command();
    let mut cmd = platform::background(&linha[0]);
    cmd.args(&linha[1..]).args(["auth", "status", "--json"]);
    // Sem entrada, para ele nunca ficar esperando alguém digitar.
    cmd.stdin(std::process::Stdio::null()).stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::null());
    ambiente.aplicar(&mut cmd);
    let saida = esperar_ate(cmd.spawn().ok()?, LIMITE_DA_CONFERENCIA)?;
    // Sem login ele sai com código 1, mas o JSON vem assim mesmo: o que vale é a saída.
    do_json_do_status(&String::from_utf8_lossy(&saida.stdout))
}

/// Espera o processo responder e desiste no limite, tirando-o do caminho. Sem isto, um `claude`
/// preso deixaria a conferência pendurada para sempre e, com ela, quem esperasse o resultado.
fn esperar_ate(filho: std::process::Child, limite: std::time::Duration) -> Option<std::process::Output> {
    let pid = filho.id();
    let (manda, chega) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let _ = manda.send(filho.wait_with_output());
    });
    match chega.recv_timeout(limite) {
        Ok(Ok(saida)) => Some(saida),
        _ => {
            platform::kill_tree(pid);
            None
        }
    }
}

/// Confere todas as contas ao mesmo tempo. Fica fora de `mudar` de propósito: cada conferência
/// é um processo à parte e pode demorar, e quem abre um terminal não pode ficar preso nela.
fn conferir_todas(ids: &[String]) -> Vec<(String, Achado)> {
    std::thread::scope(|escopo| {
        let tarefas: Vec<_> = ids.iter().map(|id| escopo.spawn(move || conferir_uma(id).map(|a| (id.clone(), a)))).collect();
        tarefas.into_iter().filter_map(|t| t.join().ok().flatten()).collect()
    })
}

/// Guarda o que a conferência achou. Rápido, porque aqui a trava das contas está na mão.
///
/// Devolve as contas que apareceram com outro e-mail dentro: trocar a linha em silêncio faria
/// bots e terminais continuarem na conta que a tela mostra e gastar na outra. Essas ficam como
/// estavam, desconectadas, e quem chamou tira o login — a mesma regra do "Entrar de novo" com
/// outra conta. A principal não entra nisso: o login dela é o do Claude Code deste computador, e
/// trocar de conta por lá é coisa que a pessoa fez de propósito, fora do IGNIS.
fn guardar_o_conferido(r: &mut Registro, achados: Vec<(String, Achado)>) -> Vec<(String, String, String)> {
    let mut conhecidas = CONECTADAS.lock().unwrap_or_else(|e| e.into_inner());
    let mut trocadas = Vec::new();
    for (id, (conectada, email, plano, org)) in achados {
        let Some(conta) = r.contas.iter_mut().find(|c| c.id == id) else {
            conhecidas.insert(id, conectada);
            continue;
        };
        // Maiúscula no endereço não faz outra conta — e aqui o engano tiraria o login da pessoa.
        // É a mesma regra de `mesma_de_outra`.
        let outra =
            conectada && id != PRINCIPAL && !conta.email.is_empty() && !email.is_empty() && !email.eq_ignore_ascii_case(&conta.email);
        if outra {
            trocadas.push((id.clone(), conta.email.clone(), email));
            conhecidas.insert(id, false);
            continue;
        }
        if conectada {
            (conta.email, conta.plano, conta.org) = (email, plano, org);
        }
        conhecidas.insert(id, conectada);
    }
    trocadas
}

// ---------- Comandos ----------

#[tauri::command(async)]
pub fn contas_claude_listar(conferir: bool, app: AppHandle) -> Result<Estado, String> {
    listar(conferir, Some(&app))
}

/// O mesmo, sem depender da tela: é por aqui que os testes entram.
fn listar(conferir: bool, app: Option<&AppHandle>) -> Result<Estado, String> {
    // Sem conseguir ler o cadastro, a tela não mostra lista vazia como se não houvesse conta
    // nenhuma: ela diz o que houve e onde olhar.
    let r = ler_agora()?;
    if !conferir {
        return Ok(estado(&r));
    }
    // Abrir a tela é a hora de limpar o login que sobrou de uma tentativa interrompida.
    let mut recados: Vec<String> = limpar_pendentes(app);
    // Perguntar ao Claude Code demora, então acontece aqui fora, sem a trava das contas na mão.
    let achados = conferir_todas(&ids());
    let (trocadas, mut estado) = mudar(|_, r| Ok(guardar_o_conferido(r, achados)))?;
    // Conta com outro login dentro: ele sai, a linha fica "Desconectada" e a pessoa fica sabendo.
    for (id, registrado, achado) in trocadas {
        recados.extend(limpar_login_que_sobrou(&id));
        recados.push(com_outro_login(&registrado, &achado));
        estado = estado_sem_login(&id);
    }
    avisar(app, &estado);
    estado.recado = (!recados.is_empty()).then(|| recados.join(" "));
    Ok(estado)
}

#[tauri::command(async)]
pub fn contas_claude_usar(id: String, app: AppHandle) -> Result<Estado, String> {
    let (_, estado) = mudar(|_, r| {
        if !r.contas.iter().any(|c| c.id == id) {
            return Err("Essa conta não existe mais.".into());
        }
        r.em_uso = id;
        Ok(())
    })?;
    avisar(Some(&app), &estado);
    Ok(estado)
}

#[tauri::command(async)]
pub fn contas_claude_do_bot(bot: String, conta: Option<String>, app: AppHandle) -> Result<Estado, String> {
    let (_, estado) = mudar(|_, r| {
        match conta.filter(|c| !c.is_empty()) {
            None => {
                r.bots.remove(&bot);
            }
            Some(conta) => {
                if !r.contas.iter().any(|c| c.id == conta) {
                    return Err("Essa conta não existe mais.".into());
                }
                r.bots.insert(bot.clone(), conta);
            }
        }
        Ok(())
    })?;
    avisar(Some(&app), &estado);
    Ok(estado)
}

/// Ids que já foram de uma conta removida e cuja pasta ficou guardada ao lado. Serve para quem
/// vem de uma versão anterior, em que o registro ainda não anotava os ids usados.
fn ja_removidos(base: &Path) -> Vec<String> {
    let Ok(dentro) = fs::read_dir(base.with_file_name(EXCLUIDAS)) else {
        return Vec::new();
    };
    dentro
        .flatten()
        .filter_map(|item| {
            let nome = item.file_name().to_string_lossy().into_owned();
            // A pasta guardada chama-se "<id>-<quando>".
            nome.rsplit_once('-').map(|(id, _)| id.to_string())
        })
        .collect()
}

/// Id livre para uma conta nova. A pasta de uma tentativa cancelada aqui dentro é reaproveitada;
/// a de um id que já foi de conta cadastrada ou de uma tentativa interrompida, não (ver `usados`).
fn proximo_id(r: &Registro, base: &Path) -> String {
    let removidos = ja_removidos(base);
    let ocupado = |id: &str| r.contas.iter().any(|c| c.id == id) || r.usados.iter().any(|u| u == id) || removidos.iter().any(|u| u == id);
    for n in 2..1000 {
        let id = format!("c{n}");
        if !ocupado(&id) {
            return id;
        }
    }
    format!("c{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs()))
}

/// Esta conta é a mesma de outra que já está cadastrada?
fn mesma_de_outra(r: &Registro, id: &str, email: &str, org: &str) -> Option<String> {
    if email.is_empty() {
        return None;
    }
    r.contas
        .iter()
        .find(|c| c.id != id && c.email.eq_ignore_ascii_case(email) && c.org == org)
        .map(|c| c.email.clone())
}

/// A mesma regra do lado da tela (`src/contasClaude.ts`): o endereço vai para a linha de comando
/// do Claude Code, então nada de espaço nem de sinal que o terminal leia como outra coisa.
pub fn email_valido(email: &str) -> bool {
    let email = email.trim();
    if email.is_empty() || email.len() > 254 || email.starts_with('-') {
        return false;
    }
    let Some((antes, depois)) = email.split_once('@') else {
        return false;
    };
    // ^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+$, com o domínio sem + nem _.
    let ok = |texto: &str, extras: &[char]| !texto.is_empty() && texto.chars().all(|c| c.is_ascii_alphanumeric() || extras.contains(&c));
    ok(antes, &['.', '_', '+', '-']) && ok(depois, &['.', '-'])
}

/// A vez do login e a conta em que ele vai acontecer. `nova` diz que a conta ainda não existe.
///
/// A ordem aqui dentro é a correção: a vez vem antes do id, porque dois "Adicionar conta" ao
/// mesmo tempo escolheriam o mesmo id, e a limpeza do segundo apagaria a pasta que o primeiro
/// está usando. Quem não pega a vez para antes de escolher qualquer coisa. A vez é devolvida
/// quando quem chamou solta a `Vez`.
fn vez_e_conta(base: &Path, id: Option<String>) -> Result<(entrar::Vez, String, bool), String> {
    let vez = entrar::reservar()?;
    let (id, nova) = match id.filter(|i| !i.is_empty()) {
        Some(id) => {
            if !agora().contas.iter().any(|c| c.id == id) {
                return Err("Essa conta não existe mais.".into());
            }
            (id, false)
        }
        // Conta nova: o id sai daqui, e a pasta dele só é preparada depois.
        None => (proximo_id(&agora(), base), true),
    };
    Ok((vez, id, nova))
}

#[tauri::command(async)]
pub fn contas_claude_entrar(id: Option<String>, email: Option<String>, app: AppHandle) -> Result<ContaNaTela, String> {
    entrar_na_conta(id, email, Some(&app))
}

/// O mesmo, sem depender da tela: é por aqui que os testes entram.
fn entrar_na_conta(id: Option<String>, email: Option<String>, app: Option<&AppHandle>) -> Result<ContaNaTela, String> {
    let email = email.map(|e| e.trim().to_string()).filter(|e| !e.is_empty());
    if let Some(e) = &email {
        if !email_valido(e) {
            return Err("Esse endereço de e-mail não parece certo.".into());
        }
    }
    let (vez, id, nova) = vez_e_conta(&base()?, id)?;
    // A pasta pode ficar com login dentro antes de haver conta na tela. Marcada assim, uma queda
    // do IGNIS no meio do caminho é limpa na próxima abertura.
    if id != PRINCIPAL {
        marcar_pendente(&id, true);
    }
    let mut trocou_o_login = false;
    let feito = entrar_de_fato(app, &id, email.as_deref(), &vez, &mut trocou_o_login);
    let Err(erro) = feito else { return feito };
    match o_que_fazer_com_a_sobra(&id, nova, trocou_o_login) {
        // A vez do login continua na mão até o fim desta função: a conferência acontece antes de
        // qualquer outra tentativa começar.
        Sobra::Conferir => Err(match conferir_a_sobra(app, &id) {
            Some(r) => format!("{erro} {r}"),
            None => erro,
        }),
        Sobra::DeixarComoEsta => Err(erro),
        Sobra::Tirar => {
            let recado = limpar_login_que_sobrou(&id);
            // A conta já estava na lista e acabou de perder o login que tinha: a tela não pode
            // continuar mostrando ela como conectada.
            if !nova {
                avisar_sem_login(app, &id);
            }
            Err(match recado {
                Some(r) => format!("{erro} {r}"),
                None => erro,
            })
        }
    }
}

/// O que fazer com a pasta quando a tentativa de login termina em erro.
#[derive(Debug, PartialEq)]
enum Sobra {
    /// Conta que já estava cadastrada e cujo login não chegou ao fim. Entre gravar a credencial
    /// e o processo sair há um instante em que a pasta já tem o login novo: conferir diz se a
    /// pasta ficou como estava ou se ela está com outra conta dentro.
    Conferir,
    /// Tirar o login que ficou dentro da pasta: ou a conta é nova e não existe na tela, ou o
    /// login da conta que já existia acabou de ser trocado por este, que não dá para usar.
    Tirar,
    /// A principal fica como está: o login dela é o do Claude Code deste computador, de antes do
    /// IGNIS, e tirá-lo seria deslogar a pessoa de onde ela já estava.
    DeixarComoEsta,
}

fn o_que_fazer_com_a_sobra(id: &str, nova: bool, trocou_o_login: bool) -> Sobra {
    if id == PRINCIPAL {
        return Sobra::DeixarComoEsta;
    }
    if nova || trocou_o_login { Sobra::Tirar } else { Sobra::Conferir }
}

/// Login que não terminou bem numa conta que já existe: a credencial nova pode ter sido gravada
/// antes de o processo sair. Se o login que ficou na pasta é de outra conta, ele sai — senão o
/// consumo iria para a conta errada, com a tela mostrando a de antes.
///
/// Roda com a vez do login na mão, do começo ao fim: enquanto ela não responde, nenhuma outra
/// tentativa começa, e assim a conferência nunca apaga um login novo e bom que entrou no meio.
/// A marca de pendente só sai depois da resposta: sem resposta ela fica, e a próxima abertura
/// confere de novo. Sem e-mail cadastrado não há com o que comparar, e a lista confere depois.
fn conferir_a_sobra(app: Option<&AppHandle>, id: &str) -> Option<String> {
    let registrado = agora().contas.iter().find(|c| c.id == id).map(|c| c.email.clone()).unwrap_or_default();
    if id == PRINCIPAL || registrado.is_empty() {
        marcar_pendente(id, false);
        return None;
    }
    let Some((conectada, email, ..)) = conferir_uma(id) else {
        return None;
    };
    if !conectada || email.is_empty() || email.eq_ignore_ascii_case(&registrado) {
        marcar_pendente(id, false);
        return None;
    }
    // Daqui em diante a marca é de `limpar_login_que_sobrou`: ela fica se o logout não der certo.
    let aviso = com_outro_login(&registrado, &email);
    let aviso = match limpar_login_que_sobrou(id) {
        Some(r) => format!("{aviso} {r}"),
        None => aviso,
    };
    // O recado vai junto com a lista nova: quem cancelou o login não recebe a resposta do comando,
    // e a conta não pode ficar "Desconectada" na tela sem ninguém dizer por quê.
    let mut estado = estado_sem_login(id);
    estado.recado = Some(aviso.clone());
    avisar(app, &estado);
    Some(aviso)
}

/// O recado de quando a pasta de uma conta aparece com o login de outra dentro.
fn com_outro_login(registrado: &str, achado: &str) -> String {
    format!("A conta {registrado} estava com o login de {achado} no Claude Code. Tirei esse login: ela ficou desconectada, entre nela de novo.")
}

/// O que dizer quando o login terminou mas a conferência não respondeu. Só na principal o login
/// fica de pé, e aí a lista consegue conferir depois; nas outras ele é desfeito logo em seguida,
/// então mandar conferir na lista seria mandar conferir uma conta que não está lá.
fn nao_deu_para_conferir(id: &str) -> String {
    let fim = if id == PRINCIPAL { "Tente conferir de novo na lista." } else { "Entre de novo." };
    format!("O login terminou, mas não consegui conferir a conta. {fim}")
}

/// A conta perdeu o login que tinha: a tela precisa parar de mostrá-la como conectada.
fn estado_sem_login(id: &str) -> Estado {
    CONECTADAS.lock().unwrap_or_else(|e| e.into_inner()).insert(id.to_string(), false);
    estado(&agora())
}

fn avisar_sem_login(app: Option<&AppHandle>, id: &str) {
    avisar(app, &estado_sem_login(id));
}

/// O login em si, da pasta pronta até a conta cadastrada.
/// `trocou_o_login` sai verdadeiro quando o `claude auth login` chegou ao fim: daí em diante a
/// pasta tem um login novo dentro, mesmo que a conta não possa ser cadastrada.
fn entrar_de_fato(app: Option<&AppHandle>, id: &str, email: Option<&str>, vez: &entrar::Vez, trocou_o_login: &mut bool) -> Result<ContaNaTela, String> {
    let ambiente = ambiente(id)?;
    entrar::entrar(app, &ambiente, email, vez)?;
    *trocou_o_login = true;

    let Some((conectada, email, plano, org)) = conferir_uma(id) else {
        return Err(nao_deu_para_conferir(id));
    };
    if !conectada {
        return Err("O login terminou sem conectar a conta. Tente de novo.".into());
    }
    // Cancelar durante a conferência é cancelar: a conta não entra, e quem chamou tira o login
    // que ficou na pasta.
    if vez.cancelado() {
        return Err("Login cancelado.".into());
    }
    // Conta cadastrada que nunca foi conferida está sem e-mail, e sem e-mail não há com o que
    // comparar: a mesma assinatura entraria duas vezes só porque ninguém clicou em "Conferir"
    // antes. A pergunta acontece aqui fora, sem a trava das contas na mão.
    let sem_conferir: Vec<String> = agora().contas.iter().filter(|c| c.id != id && c.email.is_empty()).map(|c| c.id.clone()).collect();
    let achados = conferir_todas(&sem_conferir);
    let ((conta, repetida), estado) = mudar(|_, r| {
        guardar_o_conferido(r, achados);
        let repetida = mesma_de_outra(r, id, &email, &org);
        // Na principal o login novo já está valendo e desfazer seria deslogar o Claude Code deste
        // computador: a lista grava o que está em pé, e o aviso vai junto na resposta. Nas outras,
        // nada é gravado — quem chamou tira o login que sobrou.
        if repetida.is_some() && id != PRINCIPAL {
            return Err(format!(
                "Essa conta já está no IGNIS: o navegador entrou em {}. Saia dela no navegador e tente de novo. No novo login, você também pode copiar o endereço e abrir numa janela anônima.",
                repetida.unwrap_or_default()
            ));
        }
        let conta = Conta { id: id.to_string(), email, plano, org };
        match r.contas.iter_mut().find(|c| c.id == id) {
            Some(antiga) => *antiga = conta.clone(),
            None => r.contas.push(conta.clone()),
        }
        r.pendentes.retain(|p| p != id);
        Ok((conta, repetida))
    })?;
    CONECTADAS.lock().unwrap_or_else(|e| e.into_inner()).insert(conta.id.clone(), true);
    avisar(app, &estado);
    if let Some(outra) = repetida {
        return Err(format!("A conta principal agora está no login que você acabou de fazer, e ele é o mesmo da conta {outra} que o IGNIS já tem. Para a principal voltar ao login de antes, entre nela de novo."));
    }
    Ok(ContaNaTela { id: conta.id, email: conta.email, plano: conta.plano, conectada: Some(true) })
}

/// Marca (ou desmarca) que o login desta conta começou e ainda não deu em conta cadastrada.
fn marcar_pendente(id: &str, pendente: bool) {
    let _ = mudar(|_, r| {
        r.pendentes.retain(|p| p != id);
        if pendente {
            r.pendentes.push(id.to_string());
        }
        Ok(())
    });
}

/// Tentativa que não virou conta: sai dela e tira a credencial. A pasta fica, vazia de login,
/// para a próxima tentativa reaproveitar. Devolve o recado para a pessoa, se houver.
/// Enquanto o logout não der certo, a conta continua pendente: a próxima abertura tenta de novo,
/// porque uma credencial que sobrou é um login em pé que a tela não mostra.
fn limpar_login_que_sobrou(id: &str) -> Option<String> {
    let saiu = sair_da_conta(id);
    if let Ok(Some(pasta)) = base().and_then(|b| pasta_da_conta(&b, id)) {
        let _ = apagar_credencial(&pasta);
    }
    marcar_pendente(id, saiu.is_err());
    match saiu {
        Ok(recado) => recado,
        Err(e) => {
            eprintln!("{e}");
            Some(format!("{e} Enquanto isso, essa conta continua conectada no Claude Code."))
        }
    }
}

/// Pasta de tentativa que o IGNIS não viu terminar: o `claude auth login` de antes pode continuar
/// vivo e gravar o login nela mais tarde. O id sai de circulação, para a conta seguinte nunca
/// nascer nessa pasta — senão ela passaria a usar o login da tentativa antiga, com a tela
/// mostrando o e-mail da conta nova.
///
/// A pasta só é apagada quando a limpeza deu certo. Se o logout falhou, ela fica para a próxima
/// tentativa de limpeza; o id, de qualquer jeito, não volta.
fn aposentar(id: &str, limpou: bool) {
    let _ = mudar(|base, r| {
        if !r.usados.iter().any(|u| u == id) {
            r.usados.push(id.to_string());
        }
        if limpou {
            if let Ok(Some(pasta)) = pasta_da_conta(base, id) {
                let _ = fs::remove_dir_all(pasta);
            }
        }
        Ok(())
    });
}

/// Logins que ficaram pela metade: o IGNIS fechou entre o login e o cadastro da conta, e a pasta
/// ficou com credencial sem nada na tela. Roda ao abrir a tela das contas.
/// Nunca com a trava na mão: cada limpeza grava sozinha.
///
/// Com login em andamento ela não faz nada: a conta que está entrando ainda está marcada como
/// pendente, e limpar ali desfaria o login que está acontecendo. Na próxima vez ela roda.
fn limpar_pendentes(app: Option<&AppHandle>) -> Vec<String> {
    // Sem esperar: com um login da pessoa em andamento, a limpeza fica para a próxima vez.
    let Ok(_vez) = entrar::reservar_como(entrar::Quem::Limpeza, std::time::Duration::ZERO) else {
        return Vec::new();
    };
    let r = agora();
    let (sobrou, cadastrada): (Vec<String>, Vec<String>) = r.pendentes.into_iter().partition(|p| !r.contas.iter().any(|c| &c.id == p));
    // Id que já virou conta pode ter ficado com o login de outra dentro: a marca sai depois de
    // conferir o que está na pasta, não antes.
    let mut recados: Vec<String> = cadastrada.iter().filter_map(|id| conferir_a_sobra(app, id)).collect();
    recados.extend(sobrou.iter().filter_map(|id| {
        let recado = limpar_login_que_sobrou(id);
        // Continuar pendente quer dizer que o logout não deu certo.
        aposentar(id, !agora().pendentes.iter().any(|p| p == id));
        recado
    }));
    recados
}

/// Ao abrir o app: a sobra de uma tentativa interrompida sai sem ninguém precisar clicar em nada.
/// Fora do fio principal, porque fala com o Claude Code e a janela não pode esperar por isso.
///
/// O que ela achou vai para a tela: uma conta pode ter ficado desconectada sem ninguém pedir, e a
/// pessoa precisa ver isso e saber por quê. `None` nos testes, que rodam sem app montado.
pub fn limpar_ao_abrir(app: Option<AppHandle>) {
    std::thread::spawn(move || {
        let recados = limpar_pendentes(app.as_ref());
        if recados.is_empty() {
            return;
        }
        let recado = recados.join(" ");
        eprintln!("{recado}");
        let mut estado = estado(&agora());
        estado.recado = Some(recado);
        avisar(app.as_ref(), &estado);
    });
}

#[tauri::command]
pub fn contas_claude_codigo(codigo: String) -> Result<(), String> {
    entrar::codigo(&codigo)
}

#[tauri::command]
pub fn contas_claude_cancelar() {
    entrar::cancelar();
}

/// O app está saindo: o login em andamento sai junto.
pub fn cancelar_login() {
    entrar::cancelar();
}

use pasta::CREDENCIAL;

/// Tira o arquivo de login de dentro da pasta da conta.
fn apagar_credencial(pasta: &Path) -> Result<(), String> {
    match fs::remove_file(pasta.join(CREDENCIAL)) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(format!("Não consegui tirar o login da pasta da conta: {e}")),
    }
}

/// O `claude auth logout` sai bem quando tira o login daqui, mesmo sem a Anthropic ter confirmado
/// que ele foi revogado. Nesse caso o login continua valendo lá fora e só a pessoa pode encerrá-lo.
const NAO_CONFIRMOU: &str = "confirm the login was revoked";
const REVOGAR: &str = "O login saiu deste computador, mas a Anthropic não confirmou que ele foi revogado: ele pode continuar valendo. Para encerrá-lo de vez, entre em claude.ai/settings/claude-code e revogue por lá.";

/// O que o `logout` disse, quando vale um recado. Ele escreve isso em inglês, e sair bem não
/// quer dizer que o login lá fora acabou.
fn recado_do_logout(stdout: &str, stderr: &str) -> Option<String> {
    let texto = format!("{stdout}{stderr}");
    texto.contains(NAO_CONFIRMOU).then(|| REVOGAR.to_string())
}

/// Sai da conta no Claude Code e confere que saiu mesmo. Devolve o recado para a pessoa quando
/// sair daqui não bastou.
/// No Mac o login fica no Chaveiro, fora da pasta: só o `logout` tira. Se ele falhar e a conta
/// continuar conectada, isso é erro — ninguém pode guardar a pasta achando que o login saiu.
fn sair_da_conta(id: &str) -> Result<Option<String>, String> {
    let ambiente = ambiente(id)?;
    let linha = platform::claude_command();
    let mut cmd = platform::background(&linha[0]);
    cmd.args(&linha[1..]).args(["auth", "logout"]);
    // Sem entrada, para ele nunca ficar esperando alguém digitar.
    cmd.stdin(std::process::Stdio::null()).stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::piped());
    ambiente.aplicar(&mut cmd);
    // O mesmo limite da conferência: o `logout` também fala com a Anthropic, e um `logout` preso
    // deixaria pendurado quem removeu a conta ou fechou um login que sobrou.
    let saida = cmd.spawn().ok().and_then(|filho| esperar_ate(filho, LIMITE_DA_CONFERENCIA));
    let recado = saida
        .as_ref()
        .and_then(|s| recado_do_logout(&String::from_utf8_lossy(&s.stdout), &String::from_utf8_lossy(&s.stderr)));
    if saida.as_ref().is_some_and(|s| s.status.success()) {
        return Ok(recado);
    }
    // Ele reclama em casos bobos (já estava fora, por exemplo). O que vale é o resultado.
    match conferir_uma(id) {
        Some((false, ..)) => Ok(recado),
        _ => Err("Não consegui sair dessa conta no Claude Code, então a conta continua conectada e nada foi mexido. Tente de novo.".into()),
    }
}

#[tauri::command(async)]
pub fn contas_claude_remover(id: String, app: AppHandle) -> Result<Estado, String> {
    if id == PRINCIPAL {
        return Err("A conta principal é a do Claude Code deste computador: ela não sai daqui.".into());
    }
    if crate::bot::rodando() {
        return Err("Há bot trabalhando agora. Espere ele terminar, ou pare, antes de remover uma conta.".into());
    }
    // Um terminal aberto nessa conta está usando a pasta agora: tirá-la debaixo dele quebra a sessão.
    if crate::terminal_aberto_na_conta(&app, &id) {
        return Err("Há terminal do Claude aberto nessa conta. Feche esse terminal antes de remover a conta.".into());
    }
    let recado = sair_da_conta(&id)?;
    let (_, mut estado) = mudar(|base, r| {
        if !r.contas.iter().any(|c| c.id == id) {
            return Err("Essa conta não existe mais.".into());
        }
        if let Some(pasta) = pasta_da_conta(base, &id)? {
            if pasta.is_dir() {
                // A pasta guardada não leva login nem segredo dentro: só o que der para olhar depois.
                pasta::esvaziar(&pasta)?;
                let quando = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
                let guardada = base.with_file_name(EXCLUIDAS).join(format!("{id}-{quando}"));
                fs::create_dir_all(guardada.parent().unwrap_or(base)).map_err(|e| e.to_string())?;
                fs::rename(&pasta, &guardada).map_err(|e| format!("Não consegui tirar a pasta da conta: {e}. Feche os terminais abertos nela e tente de novo."))?;
            }
        }
        r.contas.retain(|c| c.id != id);
        Ok(())
    })?;
    CONECTADAS.lock().unwrap_or_else(|e| e.into_inner()).remove(&id);
    avisar(Some(&app), &estado);
    estado.recado = recado;
    Ok(estado)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rascunho(nome: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("ignis-registro-{nome}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn conta(id: &str, email: &str) -> Conta {
        Conta { id: id.into(), email: email.into(), plano: "Pro".into(), org: "org-1".into() }
    }

    /// Um login que começou e não virou conta deixa credencial na pasta sem nada na tela. A marca
    /// de pendente é o que faz a abertura seguinte achar essa sobra; ela só vale para conta que
    /// existe de verdade, e nunca para a principal, cujo login não é do IGNIS.
    #[test]
    fn a_marca_de_pendente_so_vale_para_conta_de_verdade() {
        let mut r = Registro {
            pendentes: vec!["c2".into(), "c2".into(), PRINCIPAL.into(), "../fora".into(), "".into(), "c3".into()],
            ..Registro::default()
        };
        arrumar(&mut r);
        assert_eq!(r.pendentes, ["c2", "c3"]);
    }

    /// Quando o login não vira conta, o que decide é se a pasta ficou com login novo dentro.
    /// A conta que já existe e não chegou a logar de novo não pode perder o login que tinha.
    #[test]
    fn o_login_que_sobra_sai_ate_da_conta_que_ja_existia() {
        // Conta nova: nunca fica login na pasta, tenha o login rodado ou não (cancelou antes).
        assert_eq!(o_que_fazer_com_a_sobra("c2", true, false), Sobra::Tirar);
        assert_eq!(o_que_fazer_com_a_sobra("c2", true, true), Sobra::Tirar);
        // "Entrar de novo" que chegou ao fim e deu erro (conta repetida): o login novo sai, senão
        // a lista mostraria uma conta e o gasto iria para a assinatura da outra.
        assert_eq!(o_que_fazer_com_a_sobra("c2", false, true), Sobra::Tirar);
        // Cancelou ou falhou no meio: a credencial nova pode ter sido gravada antes de o processo
        // sair, e só conferindo dá para saber se a pasta ficou com o login de antes ou com outro.
        assert_eq!(o_que_fazer_com_a_sobra("c2", false, false), Sobra::Conferir);
        // A principal é a do Claude Code deste computador: o IGNIS não a desloga nunca.
        assert_eq!(o_que_fazer_com_a_sobra(PRINCIPAL, false, true), Sobra::DeixarComoEsta);
    }

    /// Conta em uso vazia só acontece quando o `contas.json` existe e não abriu: `arrumar` nunca
    /// deixa o cadastro assim. Em vez de rodar o Claude Code sem conta escolhida — que gastaria o
    /// plano de quem estiver logado na pasta principal —, a pessoa recebe onde olhar.
    #[test]
    fn sem_conseguir_ler_as_contas_ninguem_roda_por_engano() {
        let erro = ambiente("").unwrap_err();
        assert_eq!(erro, SEM_O_ARQUIVO);
        assert!(erro.contains("contas.json"), "o recado não diz qual arquivo: {erro}");
    }

    /// O arquivo está lá e não abre. O que a leitura devolve é o mesmo recado que a tela mostra:
    /// em português e dizendo onde olhar. O motivo do sistema vem em inglês e não serve para quem
    /// lê. Instalação nova, sem arquivo nenhum, continua nascendo com a lista de sempre.
    #[cfg(unix)]
    #[test]
    fn contas_que_nao_abrem_dizem_o_que_fazer_em_portugues() {
        use std::os::unix::fs::PermissionsExt;
        let base = rascunho("ilegivel");
        assert!(ler(&base).is_ok(), "sem arquivo nenhum a lista nasce vazia, sem erro");

        let arquivo = base.join(ARQUIVO);
        fs::write(&arquivo, "{}").unwrap();
        fs::set_permissions(&arquivo, fs::Permissions::from_mode(0o000)).unwrap();
        let erro = ler(&base).unwrap_err();
        // Devolver a leitura, senão a pasta do teste não sai do disco.
        let _ = fs::set_permissions(&arquivo, fs::Permissions::from_mode(0o600));
        assert_eq!(erro, SEM_O_ARQUIVO, "o recado não é o que a tela mostra: {erro}");
    }

    /// `auth logout` sai bem mesmo sem ter conseguido revogar o login lá fora. Só a mensagem dele
    /// conta isso, e a pessoa precisa saber para encerrar o login por conta própria.
    #[test]
    fn o_logout_que_nao_revogou_vira_recado() {
        let aviso = "Logged out on this computer, but Anthropic didn't confirm the login was revoked. It may still work until you revoke it at claude.ai/settings/claude-code";
        assert!(recado_do_logout(aviso, "").unwrap().contains("claude.ai/settings/claude-code"));
        assert_eq!(recado_do_logout("", aviso), recado_do_logout(aviso, ""));
        assert_eq!(recado_do_logout("Logged out", ""), None);
        assert_eq!(recado_do_logout("", ""), None);
    }

    #[test]
    fn a_principal_existe_sempre_e_vem_na_frente() {
        let mut r = Registro { em_uso: "c9".into(), contas: vec![conta("c2", "a@b.c")], ..Registro::default() };
        arrumar(&mut r);
        assert_eq!(r.contas.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), [PRINCIPAL, "c2"]);
        // Em uso numa conta que não existe: volta para a principal.
        assert_eq!(r.em_uso, PRINCIPAL);

        // Já na lista, mas fora de ordem: sobe para a frente sem perder o que tem.
        let mut r = Registro { em_uso: "c2".into(), contas: vec![conta("c2", "a@b.c"), conta(PRINCIPAL, "p@b.c")], ..Registro::default() };
        arrumar(&mut r);
        assert_eq!(r.contas.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), [PRINCIPAL, "c2"]);
        assert_eq!((r.em_uso.as_str(), r.contas[0].email.as_str()), ("c2", "p@b.c"));
    }

    #[test]
    fn id_estranho_nao_entra_e_bot_de_conta_que_sumiu_volta_para_a_em_uso() {
        let mut r = Registro {
            em_uso: PRINCIPAL.into(),
            bots: BTreeMap::from([("b1".into(), "c2".into()), ("b2".into(), "sumiu".into())]),
            contas: vec![conta("c2", "a@b.c"), conta("../fora", "x@b.c"), conta("com.ponto", "y@b.c")],
            ..Registro::default()
        };
        arrumar(&mut r);
        assert_eq!(r.contas.iter().map(|c| c.id.as_str()).collect::<Vec<_>>(), [PRINCIPAL, "c2"]);
        assert_eq!(r.bots.keys().collect::<Vec<_>>(), ["b1"]);
    }

    #[test]
    fn o_arquivo_ilegivel_e_guardado_antes_de_ser_refeito() {
        let base = rascunho("ilegivel");
        fs::write(base.join(ARQUIVO), "{isto não é json").unwrap();
        let r = ler(&base).unwrap();
        assert_eq!(r.em_uso, PRINCIPAL);
        gravar(&base, &r).unwrap();
        let copias: Vec<_> = fs::read_dir(&base).unwrap().flatten().filter(|e| e.file_name().to_string_lossy().contains(".ilegivel-")).collect();
        assert_eq!(copias.len(), 1);
        assert_eq!(fs::read_to_string(copias[0].path()).unwrap(), "{isto não é json");
        // E o que foi gravado é lido de volta inteiro.
        let mut r = ler(&base).unwrap();
        r.contas.push(conta("c2", "a@b.c"));
        r.em_uso = "c2".into();
        r.bots.insert("b1".into(), "c2".into());
        gravar(&base, &r).unwrap();
        let lido = ler(&base).unwrap();
        assert_eq!((lido.em_uso.as_str(), lido.contas.len(), lido.bots["b1"].as_str()), ("c2", 2, "c2"));
        let _ = fs::remove_dir_all(&base);
    }

    /// Arquivo que existe e não dá para ler (permissão, disco) não pode virar "lista vazia":
    /// a gravação seguinte passaria por cima do cadastro inteiro.
    #[test]
    #[cfg(unix)]
    fn o_arquivo_que_nao_abre_para_tudo_em_vez_de_apagar_o_cadastro() {
        use std::os::unix::fs::PermissionsExt;
        let base = rascunho("sem-permissao");
        let mut r = Registro::default();
        r.contas.push(conta("c2", "a@b.c"));
        gravar(&base, &r).unwrap();
        let arquivo = base.join(ARQUIVO);
        fs::set_permissions(&arquivo, fs::Permissions::from_mode(0o000)).unwrap();

        assert!(ler(&base).is_err(), "sem conseguir ler, a leitura tem de falhar");

        // Com a permissão de volta, o cadastro continua lá: nada foi apagado no meio.
        fs::set_permissions(&arquivo, fs::Permissions::from_mode(0o600)).unwrap();
        assert_eq!(ler(&base).unwrap().contas.iter().map(|c| c.id.clone()).collect::<Vec<_>>(), [PRINCIPAL, "c2"]);
        // E a pasta sem arquivo nenhum continua sendo instalação nova, não erro.
        assert_eq!(ler(&rascunho("sem-arquivo")).unwrap().em_uso, PRINCIPAL);
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn a_pasta_da_conta_nao_sai_do_lugar_dela() {
        let base = Path::new("/dados/contas-claude");
        assert_eq!(pasta_da_conta(base, PRINCIPAL).unwrap(), None);
        assert_eq!(pasta_da_conta(base, "c2").unwrap(), Some(base.join("c2")));
        for ruim in ["..", ".", "a/b", "a\\b", "com.ponto", "com_sublinhado", "", "c2 "] {
            assert!(pasta_da_conta(base, ruim).is_err(), "{ruim}");
        }
    }

    #[test]
    fn so_o_mesmo_email_na_mesma_organizacao_conta_como_repetido() {
        let r = Registro { em_uso: PRINCIPAL.into(), contas: vec![conta(PRINCIPAL, "eu@exemplo.com")], ..Registro::default() };
        assert_eq!(mesma_de_outra(&r, "c2", "eu@exemplo.com", "org-1"), Some("eu@exemplo.com".into()));
        assert_eq!(mesma_de_outra(&r, "c2", "EU@exemplo.com", "org-1"), Some("eu@exemplo.com".into()));
        // Mesmo email noutra organização é outra assinatura.
        assert_eq!(mesma_de_outra(&r, "c2", "eu@exemplo.com", "org-2"), None);
        assert_eq!(mesma_de_outra(&r, "c2", "outra@exemplo.com", "org-1"), None);
        // Entrar de novo na mesma conta não é repetir.
        assert_eq!(mesma_de_outra(&r, PRINCIPAL, "eu@exemplo.com", "org-1"), None);
    }

    #[test]
    fn o_id_novo_nao_pisa_numa_conta_que_ja_existe() {
        let base = rascunho("id-novo");
        let mut r = Registro { em_uso: PRINCIPAL.into(), contas: vec![conta(PRINCIPAL, ""), conta("c2", "a@b.c")], ..Registro::default() };
        arrumar(&mut r);
        assert_eq!(proximo_id(&r, &base), "c3");
        assert!(id_valido(&proximo_id(&Registro::default(), &base)));
        let _ = fs::remove_dir_all(&base);
    }

    /// O consumo é guardado por id: o id de uma conta removida não volta a ser usado, senão a
    /// conta nova nasceria com o gasto da antiga no painel.
    #[test]
    fn o_id_de_conta_removida_nao_serve_para_outra() {
        let base = rascunho("id-removido").join("contas-claude");
        let mut r = Registro { em_uso: PRINCIPAL.into(), contas: vec![conta(PRINCIPAL, ""), conta("c2", "a@b.c")], ..Registro::default() };
        arrumar(&mut r);
        // Removendo a c2, o id dela fica anotado e o próximo passa a ser o c3.
        r.contas.retain(|c| c.id != "c2");
        arrumar(&mut r);
        assert_eq!(r.usados, ["c2"]);
        assert_eq!(proximo_id(&r, &base), "c3");

        // Quem vem de uma versão sem essa anotação: a pasta guardada ao lado já conta.
        let antigo = Registro { em_uso: PRINCIPAL.into(), contas: vec![conta(PRINCIPAL, "")], ..Registro::default() };
        fs::create_dir_all(base.with_file_name(EXCLUIDAS).join("c2-1700000000")).unwrap();
        assert_eq!(proximo_id(&antigo, &base), "c3");

        // Uma tentativa de login cancelada não cadastra conta nenhuma: a pasta dela se reaproveita.
        fs::create_dir_all(base.join("c3")).unwrap();
        assert_eq!(proximo_id(&antigo, &base), "c3");
        let _ = fs::remove_dir_all(base.parent().unwrap());
    }

    /// Dois "Adicionar conta" ao mesmo tempo (dois cliques, ou duas janelas): o segundo precisa
    /// parar antes de escolher o id. Escolhendo, os dois cairiam no mesmo, e a limpeza do que
    /// falhasse apagaria a pasta — com o login dentro — do que ainda estava em andamento.
    #[test]
    fn o_segundo_adicionar_conta_para_antes_de_chegar_a_uma_pasta() {
        let base = rascunho("dois-logins").join("contas-claude");
        let (primeira, id, nova) = vez_e_conta(&base, None).expect("a primeira pega a vez");
        assert!(nova && id_valido(&id) && id != PRINCIPAL);

        // Com o primeiro login em andamento, o segundo nem chega a escolher conta.
        let segunda = vez_e_conta(&base, None);
        assert_eq!(segunda.err().as_deref(), Some("Já há um login em andamento. Termine ou cancele antes."));

        // E é mesmo o mesmo id que ele teria pegado: sem a vez na frente, os dois usariam a
        // mesma pasta, e um apagaria o login que o outro acabou de guardar lá.
        drop(primeira);
        let (_vez, de_novo, _) = vez_e_conta(&base, None).unwrap();
        assert_eq!(de_novo, id);
        let _ = fs::remove_dir_all(base.parent().unwrap());
    }

    /// Conta cadastrada que ninguém conferiu está sem e-mail no arquivo, e sem e-mail não há o
    /// que comparar: a mesma assinatura entraria duas vezes, a lista mostrando duas e o gasto
    /// saindo de uma só. Por isso o login confere as contas sem e-mail antes de comparar.
    #[test]
    fn a_conta_repetida_e_pega_mesmo_sem_ter_conferido_antes() {
        let mut r = Registro { contas: vec![Conta { id: "c9".into(), ..Conta::default() }], ..Registro::default() };
        assert_eq!(mesma_de_outra(&r, "c8", "eu@exemplo.com", "org-1"), None, "sem e-mail não há o que comparar");

        // O que o login faz antes de comparar: pergunta ao Claude Code quem está nas contas sem e-mail.
        guardar_o_conferido(&mut r, vec![("c9".to_string(), (true, "eu@exemplo.com".into(), "Max".into(), "org-1".into()))]);
        assert_eq!(mesma_de_outra(&r, "c8", "eu@exemplo.com", "org-1").as_deref(), Some("eu@exemplo.com"));
        // Mesmo e-mail em outra organização é outra assinatura: essa pode entrar.
        assert_eq!(mesma_de_outra(&r, "c8", "eu@exemplo.com", "org-2"), None);
    }

    #[test]
    fn a_conferencia_que_falha_manda_entrar_de_novo_so_onde_o_login_foi_desfeito() {
        // Na principal o login fica de pé: dá mesmo para conferir depois.
        assert!(nao_deu_para_conferir(PRINCIPAL).ends_with("Tente conferir de novo na lista."));
        // Nas outras o login é desfeito em seguida, e não há conta na lista para conferir.
        assert!(nao_deu_para_conferir("c2").ends_with("Entre de novo."));
    }

    /// A mesma regra que a tela usa: nada de espaço nem de sinal que o terminal leia como comando.
    #[test]
    fn o_email_do_login_segue_a_regra_da_seguranca() {
        for bom in ["pessoa@exemplo.com", "p.e+marca_1-x@sub.exemplo.com.br", "a@b"] {
            assert!(email_valido(bom), "{bom}");
        }
        for ruim in ["", "   ", "sem-arroba.com", "a b@exemplo.com", "a&b@exemplo.com", "a%b@exemplo.com", "-a@exemplo.com", "a@exemplo+1.com", "a@", "@b.com", "a@b@c.com", "a@exemplo.com;rm -rf /", &format!("{}@exemplo.com", "a".repeat(260))] {
            assert!(!email_valido(ruim), "{ruim}");
        }
    }

    /// Sem credencial dentro, a pasta guardada em `contas-claude-excluidas` não leva login nenhum.
    #[test]
    fn a_credencial_sai_da_pasta_antes_de_ela_ser_guardada() {
        let base = rascunho("credencial");
        assert!(apagar_credencial(&base).is_ok(), "sem arquivo, nada a fazer");
        fs::write(base.join(CREDENCIAL), "{\"token\":\"x\"}").unwrap();
        apagar_credencial(&base).unwrap();
        assert!(!base.join(CREDENCIAL).exists());
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn le_o_status_do_claude_code() {
        let json = r#"{"loggedIn":true,"email":"pessoa@exemplo.com","orgId":"org-1","subscriptionType":"max_20x","planTier":"max"}"#;
        assert_eq!(do_json_do_status(json), Some((true, "pessoa@exemplo.com".into(), "Max 20x".into(), "org-1".into())));
        // Sem login o JSON vem assim mesmo, e é só isso que importa.
        assert_eq!(do_json_do_status(r#"{"loggedIn":false}"#), Some((false, String::new(), String::new(), String::new())));
        assert_eq!(do_json_do_status("não é json"), None);
        assert_eq!(plano_bonito("pro"), "Pro");
        assert_eq!(plano_bonito(""), "");
    }

    /// Um `claude auth status` que não responde não pode pendurar quem o chamou: ele tem prazo,
    /// e no prazo o processo sai do caminho. Sem isto, abrir um terminal congela o app inteiro.
    #[test]
    #[cfg(unix)]
    fn a_conferencia_presa_desiste_no_prazo_e_tira_o_processo_do_caminho() {
        // `background` é como a conferência de verdade nasce: em grupo próprio, que é o que
        // deixa o IGNIS encerrar o processo e os filhos dele sem alcançar o resto.
        let mut preso = platform::background("/bin/sh");
        preso.args(["-c", "sleep 60"]).stdout(std::process::Stdio::piped());
        let filho = preso.spawn().unwrap();
        let pid = filho.id();

        let comecou = std::time::Instant::now();
        assert_eq!(esperar_ate(filho, std::time::Duration::from_millis(300)).is_none(), true, "era para ter desistido");
        assert!(comecou.elapsed() < std::time::Duration::from_secs(5), "demorou demais para desistir");
        // O processo não fica rodando às escondidas depois de desistirmos dele.
        for _ in 0..50 {
            if !platform::processo_existe(pid) {
                return;
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
        panic!("o processo preso continuou rodando");
    }

    /// E quem responde dentro do prazo entrega a saída inteira, como antes.
    #[test]
    #[cfg(unix)]
    fn a_conferencia_que_responde_a_tempo_entrega_a_saida() {
        let mut rapido = platform::background("/bin/sh");
        rapido.args(["-c", "printf '{\"loggedIn\":true}'"]).stdout(std::process::Stdio::piped());
        let saida = esperar_ate(rapido.spawn().unwrap(), std::time::Duration::from_secs(10)).unwrap();
        assert_eq!(do_json_do_status(&String::from_utf8_lossy(&saida.stdout)).map(|a| a.0), Some(true));
    }
}
