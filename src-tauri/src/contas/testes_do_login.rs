//! Cancelar e fechar no meio do login, com um `claude` de mentira e um processo de verdade.
//!
//! Os outros testes das contas conferem decisões soltas; aqui o login roda: um processo abre,
//! espera o "navegador", grava uma credencial e sai. É o único jeito de provar que cancelar mata
//! o processo, que fechar o app não deixa login rodando atrás e que a limpeza não atropela quem
//! está entrando.
//!
//! Tudo acontece numa casa de mentira: uma pasta temporária no lugar de `HOME`, com um `claude`
//! de mentira dentro. Nada toca o `~/.claude` de verdade nem o Chaveiro, e as credenciais são
//! linhas de texto inventadas. Como a casa é escolhida por variável de ambiente, os cinco casos
//! rodam num processo só deles, aberto por este mesmo teste.

use super::*;
use std::time::{Duration, Instant};

/// A variável que diz ao processo de dentro que é a vez dele.
const DENTRO: &str = "IGNIS_PROVA_DO_LOGIN";
const NOME: &str = "contas::testes_do_login::cancelar_e_fechar_no_meio_do_login";

/// O `claude` de mentira. O que ele faz é guiado por arquivos em `$HOME/ctl`:
/// `ok` libera o "navegador", `quem` diz o e-mail que vai ser gravado, `demora` segura o processo
/// depois de gravar (é a brecha do T3) e `status` atrasa a conferência.
const CLAUDE_DE_MENTIRA: &str = r#"#!/bin/sh
C="$HOME/ctl"; D="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"; mkdir -p "$C" "$D"
quem=$(cat "$C/quem" 2>/dev/null || echo a@x.com)
case "$1 $2" in
"auth login")
  echo "Browser didn't open? Use the url below:"
  echo "https://claude.ai/oauth/authorize?code=1"
  echo "$$" > "$C/pid"
  while [ ! -e "$C/ok" ]; do sleep 0.05; done
  printf '%s' "$quem" > "$D/.credentials.json"
  [ -e "$C/demora" ] && sleep 5
  exit 0;;
"auth status")
  [ -e "$C/status" ] && sleep "$(cat "$C/status")"
  l=$(cat "$D/.credentials.json" 2>/dev/null)
  if [ -n "$l" ]; then
    echo "{\"loggedIn\":true,\"email\":\"$l\",\"subscriptionType\":\"max\",\"orgId\":\"o-$l\"}"
  else
    echo '{"loggedIn":false}'; exit 1
  fi;;
"auth logout")
  [ -e "$C/logout-preso" ] && sleep 120
  rm -f "$D/.credentials.json"; echo ok;;
*) echo "2.1.358 (Claude Code)";;
esac
"#;

/// Os cinco casos, em processo próprio e um de cada vez (eles dividem a vez do login).
#[cfg(unix)]
#[test]
fn cancelar_e_fechar_no_meio_do_login() {
    if std::env::var_os(DENTRO).is_some() {
        return os_cinco_casos();
    }
    use std::os::unix::fs::PermissionsExt;
    let casa = std::env::temp_dir().join(format!("ignis-prova-login-{}", std::process::id()));
    let _ = fs::remove_dir_all(&casa);
    // `.local/bin` é a primeira pasta em que o IGNIS procura o Claude Code: o de mentira ganha.
    fs::create_dir_all(casa.join(".local/bin")).unwrap();
    fs::create_dir_all(casa.join("ctl")).unwrap();
    let programa = casa.join(".local/bin/claude");
    fs::write(&programa, CLAUDE_DE_MENTIRA).unwrap();
    fs::set_permissions(&programa, fs::Permissions::from_mode(0o755)).unwrap();

    let saida = std::process::Command::new(std::env::current_exe().unwrap())
        .args(["--exact", NOME, "--nocapture", "--test-threads", "1"])
        .env("HOME", &casa)
        .env(DENTRO, "1")
        // Sem isso o processo de dentro acharia o Claude Code de verdade pelo PATH herdado. O
        // `.local/bin` da casa de mentira vem antes de tudo na busca do IGNIS, então o de mentira
        // ganha mesmo com as pastas do sistema aqui, que o script precisa para rodar.
        .env("PATH", "/bin:/usr/bin")
        .env_remove("CLAUDE_CONFIG_DIR")
        .env_remove("IGNIS_CONTA")
        .output()
        .unwrap();
    let contado = format!("{}{}", String::from_utf8_lossy(&saida.stdout), String::from_utf8_lossy(&saida.stderr));
    let _ = fs::remove_dir_all(&casa);
    assert!(saida.status.success(), "{contado}");
}

// ---------- Dentro da casa de mentira ----------

fn casa() -> PathBuf {
    platform::home_dir().unwrap()
}

fn mandar(nome: &str, valor: &str) {
    fs::write(casa().join("ctl").join(nome), valor).unwrap();
}

fn parar_de_mandar(nome: &str) {
    let _ = fs::remove_file(casa().join("ctl").join(nome));
}

/// O login que ficou na pasta da conta, como o `claude` de mentira o gravou.
fn login_na_pasta(id: &str) -> String {
    let pasta = base().unwrap().join(id);
    fs::read_to_string(pasta.join(CREDENCIAL)).unwrap_or_default()
}

/// O processo do login de mentira ainda existe?
fn processo_vivo() -> bool {
    let Ok(pid) = fs::read_to_string(casa().join("ctl/pid")) else {
        return false;
    };
    std::process::Command::new("/bin/kill")
        .args(["-0", pid.trim()])
        .stderr(std::process::Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
}

/// Começa um login noutro fio e espera o processo de mentira abrir.
fn comecar_login(id: Option<&str>) -> std::thread::JoinHandle<Result<ContaNaTela, String>> {
    parar_de_mandar("ok");
    parar_de_mandar("pid");
    let id = id.map(String::from);
    let fio = std::thread::spawn(move || entrar_na_conta(id, None, None));
    ate(|| processo_vivo(), "o login de mentira não abriu");
    fio
}

/// Espera a condição acontecer, com um teto para o teste nunca ficar pendurado. O teto é largo de
/// propósito: numa máquina carregada o processo de mentira demora, e o que o teste prova não é o
/// relógio — apertar aqui só faria o teste falhar sozinho.
fn ate(condicao: impl Fn() -> bool, queixa: &str) {
    let comeco = Instant::now();
    while !condicao() {
        assert!(comeco.elapsed() < Duration::from_secs(90), "{queixa}");
        std::thread::sleep(Duration::from_millis(20));
    }
}

fn os_cinco_casos() {
    // A casa é de mentira, mas é a casa: daqui para baixo tudo o que o código faz é de verdade.
    assert!(casa().starts_with(std::env::temp_dir()), "a casa de mentira não está no lugar certo");

    cancelar_mata_o_processo_e_devolve_a_vez();
    sair_do_app_no_meio_do_login_nao_deixa_processo();
    o_login_pendente_e_limpo_ao_abrir_sem_ninguem_clicar();
    conferir_durante_um_login_nao_toca_nele();
    cancelar_entrar_de_novo_depois_da_credencial_tira_o_login();
    cancelar_durante_a_conferencia_final_e_cancelar();
    o_logout_preso_desiste_no_prazo();
    a_pasta_da_tentativa_interrompida_nao_serve_para_a_conta_seguinte();
    conferir_e_achar_outra_conta_dentro_tira_o_login();
    ao_abrir_o_app_a_conta_pendente_e_conferida_antes_de_a_marca_sair();
    a_conferencia_da_sobra_segura_a_vez_e_nao_apaga_o_login_seguinte();
    conta_pendente_nao_e_usada_antes_de_conferida();
    adicionar_conta_durante_a_limpeza_espera_a_vez();
}

/// Junto: a limpeza ao abrir segura a vez do login por alguns segundos. Quem clica em "Adicionar
/// conta" nesse intervalo não pode levar um "já há um login em andamento": o login espera a
/// limpeza sair da frente e acontece.
fn adicionar_conta_durante_a_limpeza_espera_a_vez() {
    // Uma sobra para limpar, com a resposta do Claude Code atrasada.
    let base = base().unwrap();
    let sobra = proximo_id(&agora(), &base);
    fs::create_dir_all(base.join(&sobra)).unwrap();
    fs::write(base.join(&sobra).join(CREDENCIAL), "aindalimpando@x.com").unwrap();
    mudar(|_, r| {
        r.pendentes = vec![sobra.clone()];
        Ok(())
    })
    .unwrap();
    mandar("status", "2");
    let limpeza = std::thread::spawn(|| limpar_pendentes(None));

    mandar("quem", "chegoudepois@x.com");
    let fio = comecar_login(None);
    mandar("ok", "");
    let conta = fio.join().unwrap().unwrap_or_else(|e| panic!("13: o login não esperou a limpeza: {e}"));
    assert_eq!(conta.email, "chegoudepois@x.com", "13: a conta não entrou");

    limpeza.join().unwrap();
    parar_de_mandar("status");
}

/// Junto: o app caiu com uma conta que já existe marcada como pendente, e a pasta dela ficou com
/// o login de outra. Tirar a marca sem conferir deixaria esse login de pé, com a tela mostrando a
/// conta de antes: ao abrir, a conferência vem primeiro e a marca sai depois dela.
fn ao_abrir_o_app_a_conta_pendente_e_conferida_antes_de_a_marca_sair() {
    mandar("quem", "dona@x.com");
    let fio = comecar_login(None);
    mandar("ok", "");
    let conta = fio.join().unwrap().unwrap();
    let id = conta.id.clone();
    assert_eq!(conta.email, "dona@x.com", "10: a conta não entrou");

    // O app caiu no meio de um "Entrar de novo": a marca ficou e a pasta tem outro login dentro.
    marcar_pendente(&id, true);
    fs::write(base().unwrap().join(&id).join(CREDENCIAL), "intrusa@x.com").unwrap();

    limpar_ao_abrir(None);
    ate(|| agora().pendentes.is_empty(), "10: a conta continuou marcada como pendente");

    assert!(login_na_pasta(&id).is_empty(), "10: a marca saiu e o login da outra conta ficou na pasta");
    let na_lista = agora().contas.iter().find(|c| c.id == id).map(|c| c.email.clone());
    assert_eq!(na_lista, Some("dona@x.com".into()), "10: a linha da conta virou a outra em silêncio");
}

/// Junto: enquanto a conferência da sobra não responde, a conta não pode ser usada por bot nem
/// por terminal — a pasta dela ainda pode estar com o login de outra conta dentro, e o gasto iria
/// para a assinatura errada. Quem não tem nada pendente não espera por isso.
fn conta_pendente_nao_e_usada_antes_de_conferida() {
    mandar("quem", "parada@x.com");
    let fio = comecar_login(None);
    mandar("ok", "");
    let id = fio.join().unwrap().unwrap().id;

    // O app caiu no meio de um "Entrar de novo": marca de pendente e outro login na pasta. A
    // resposta do Claude Code está atrasada, como numa máquina carregada.
    marcar_pendente(&id, true);
    fs::write(base().unwrap().join(&id).join(CREDENCIAL), "deoutra@x.com").unwrap();
    mandar("status", "2");
    let limpeza = std::thread::spawn(|| limpar_pendentes(None));

    // Quem não tem pendência nenhuma passa direto.
    let comeco = Instant::now();
    ambiente_para_usar(PRINCIPAL).unwrap();
    assert!(comeco.elapsed() < Duration::from_millis(500), "12: a conta sem pendência esperou {:?}", comeco.elapsed());

    // A pendente só é entregue depois de a conferência responder e o login de outra sair.
    let comeco = Instant::now();
    ambiente_para_usar(&id).unwrap();
    assert!(comeco.elapsed() > Duration::from_secs(1), "12: a conta pendente foi usada antes de conferida");
    assert!(login_na_pasta(&id).is_empty(), "12: o login da outra conta ficou na pasta");

    let recados = limpeza.join().unwrap();
    parar_de_mandar("status");
    let recado = recados.join(" ");
    assert!(
        recado.contains("parada@x.com") && recado.contains("deoutra@x.com"),
        "12: a limpeza ao abrir não contou o que houve: {recado}"
    );
}

/// Junto: conferir a sobra fala com o Claude Code e demora. Enquanto ela não responde, a vez do
/// login fica na mão dela — senão um login novo e bom entraria no meio e seria apagado por uma
/// conferência que ainda estava olhando a sobra de antes.
fn a_conferencia_da_sobra_segura_a_vez_e_nao_apaga_o_login_seguinte() {
    mandar("quem", "antiga@x.com");
    let fio = comecar_login(None);
    mandar("ok", "");
    let id = fio.join().unwrap().unwrap().id;

    // "Entrar de novo" cancelado depois de a credencial nova ser gravada: fica uma sobra para
    // conferir, e a conferência está lenta.
    mandar("quem", "sobra@x.com");
    mandar("demora", "");
    mandar("status", "2");
    let fio = comecar_login(Some(&id));
    mandar("ok", "");
    ate(|| login_na_pasta(&id) == "sobra@x.com", "11: a credencial da sobra não foi gravada");
    contas_claude_cancelar();
    let erro = fio.join().unwrap().unwrap_err();
    assert!(erro.contains("cancelado"), "11: {erro}");
    parar_de_mandar("demora");

    // A pessoa entra de novo, agora até o fim. Esse login é bom e tem de ficar de pé. A
    // conferência continua lenta: é nela que uma conferência atrasada atropelaria este login.
    mandar("quem", "boa@x.com");
    let fio = comecar_login(Some(&id));
    mandar("ok", "");
    let conta = fio.join().unwrap().unwrap_or_else(|e| panic!("11: o login seguinte não ficou de pé: {e}"));
    assert_eq!(conta.email, "boa@x.com", "11: o login seguinte não entrou");
    parar_de_mandar("status");

    // Tempo de sobra para uma conferência atrasada aparecer e desfazer o que acabou de entrar.
    std::thread::sleep(Duration::from_secs(3));
    assert_eq!(login_na_pasta(&id), "boa@x.com", "11: o login seguinte foi apagado pela conferência da sobra");
    let na_lista = agora().contas.iter().find(|c| c.id == id).map(|c| c.email.clone());
    assert_eq!(na_lista, Some("boa@x.com".into()), "11: a linha da conta não ficou com o login seguinte");
    assert!(!agora().pendentes.iter().any(|p| p == &id), "11: a conta ficou marcada como pendente");
}

/// Junto: o app caiu no meio de um login e ninguém encerrou nada. O `claude auth login` de antes
/// pode terminar depois e gravar na pasta dele. A conta seguinte não nasce nessa pasta, senão ela
/// passaria a usar o login antigo com a tela mostrando o e-mail novo.
fn a_pasta_da_tentativa_interrompida_nao_serve_para_a_conta_seguinte() {
    // O app caiu aqui: a pasta existe, está marcada como pendente e ainda não tem credencial.
    let base = base().unwrap();
    let interrompida = proximo_id(&agora(), &base);
    fs::create_dir_all(base.join(&interrompida)).unwrap();
    mudar(|_, r| {
        r.pendentes = vec![interrompida.clone()];
        Ok(())
    })
    .unwrap();

    // Reabrir o app limpa a sobra; depois disso a pessoa adiciona outra conta.
    limpar_ao_abrir(None);
    ate(|| agora().pendentes.is_empty(), "8: a sobra do app que caiu não foi limpa ao abrir");
    mandar("quem", "nova@x.com");
    let fio = comecar_login(None);
    mandar("ok", "");
    let nova = fio.join().unwrap().unwrap();
    assert_eq!(nova.email, "nova@x.com", "8: a conta nova não entrou");
    assert_ne!(nova.id, interrompida, "8: a conta nova nasceu na pasta da tentativa interrompida");

    // Só agora a pessoa volta à aba velha do navegador e o login antigo termina.
    let velha = base.join(&interrompida);
    fs::create_dir_all(&velha).unwrap();
    fs::write(velha.join(CREDENCIAL), "velho@x.com").unwrap();
    listar(true, None).unwrap();

    assert_eq!(login_na_pasta(&nova.id), "nova@x.com", "8: a conta nova ficou com o login da tentativa antiga");
    let na_lista = agora().contas.iter().find(|c| c.id == nova.id).map(|c| c.email.clone());
    assert_eq!(na_lista, Some("nova@x.com".into()), "8: a linha da conta nova virou outra conta");
    let _ = fs::remove_dir_all(&velha);
}

/// Junto: conferir e achar outro e-mail dentro da pasta não pode trocar a linha em silêncio —
/// bots e terminais continuariam na conta que a tela mostra e o gasto iria para a outra. O login
/// sai, a conta fica desconectada e a pessoa fica sabendo.
fn conferir_e_achar_outra_conta_dentro_tira_o_login() {
    mandar("quem", "dono@x.com");
    let fio = comecar_login(None);
    mandar("ok", "");
    let conta = fio.join().unwrap().unwrap();
    assert_eq!(conta.email, "dono@x.com", "9: a conta não entrou");

    // O login de outra pessoa aparece dentro da pasta, sem o IGNIS ter pedido.
    fs::write(base().unwrap().join(&conta.id).join(CREDENCIAL), "intruso@x.com").unwrap();
    let estado = listar(true, None).unwrap();

    let recado = estado.recado.unwrap_or_default();
    assert!(recado.contains("dono@x.com") && recado.contains("intruso@x.com"), "9: o recado não diz o que houve: {recado}");
    let na_tela = estado.contas.iter().find(|c| c.id == conta.id).expect("9: a conta sumiu da tela");
    assert_eq!(na_tela.email, "dono@x.com", "9: a linha virou a outra conta em silêncio");
    assert_eq!(na_tela.conectada, Some(false), "9: a conta continuou aparecendo como conectada");
    assert!(login_na_pasta(&conta.id).is_empty(), "9: o login da outra conta ficou na pasta");
}

/// Junto: depois do login ainda vem a conferência da conta, que demora. Cancelar ali é cancelar:
/// a conta não entra na lista e o login não fica na pasta.
fn cancelar_durante_a_conferencia_final_e_cancelar() {
    mandar("quem", "tarde@x.com");
    mandar("status", "3");
    let fio = comecar_login(None);
    mandar("ok", "");
    // Esperar o login acabar e a conferência começar.
    ate(|| !processo_vivo(), "7: o login de mentira não acabou");
    contas_claude_cancelar();
    let erro = fio.join().unwrap().unwrap_err();
    parar_de_mandar("status");

    assert!(erro.contains("cancelado"), "7: {erro}");
    assert!(!agora().contas.iter().any(|c| c.email == "tarde@x.com"), "7: a conta entrou mesmo cancelada");
}

/// Junto: um `auth logout` que não responde tem o mesmo prazo da conferência. Sem isso, remover
/// uma conta ou limpar um login que sobrou podia pendurar o app para sempre.
fn o_logout_preso_desiste_no_prazo() {
    let base = base().unwrap();
    let pasta = base.join("c8");
    fs::create_dir_all(&pasta).unwrap();
    fs::write(pasta.join(CREDENCIAL), "presa@x.com").unwrap();
    mandar("logout-preso", "");

    let comeco = Instant::now();
    let saiu = sair_da_conta("c8");
    parar_de_mandar("logout-preso");

    assert!(comeco.elapsed() < LIMITE_DA_CONFERENCIA + Duration::from_secs(10), "6: o logout preso pendurou {:?}", comeco.elapsed());
    // Ele não saiu: a conta continua conectada, e quem chamou precisa saber disso.
    assert!(saiu.is_err(), "6: o logout preso passou por bem-sucedido");
}

/// 1. Cancelar com o processo aberto: ele morre e a vez do login volta na hora.
fn cancelar_mata_o_processo_e_devolve_a_vez() {
    let fio = comecar_login(None);
    let comeco = Instant::now();
    contas_claude_cancelar();
    let erro = fio.join().unwrap().unwrap_err();
    assert!(erro.contains("cancelado"), "1: {erro}");
    assert!(comeco.elapsed() < Duration::from_secs(5), "1: cancelar demorou {:?}", comeco.elapsed());
    ate(|| !processo_vivo(), "1: o processo do login continuou vivo depois de cancelar");
    // A vez voltou: o login seguinte começa sem precisar de nada.
    let fio = comecar_login(None);
    contas_claude_cancelar();
    let _ = fio.join().unwrap();
}

/// 2. Fechar a janela e o botão Atualizar saem pelo mesmo lugar: o login em andamento sai junto.
fn sair_do_app_no_meio_do_login_nao_deixa_processo() {
    let fio = comecar_login(None);
    cancelar_login();
    let _ = fio.join().unwrap();
    ate(|| !processo_vivo(), "2: o login continuou rodando depois de o app sair");
}

/// 3. Abrir o app com um login pendente gravado: ele é limpo sem ninguém clicar em nada.
fn o_login_pendente_e_limpo_ao_abrir_sem_ninguem_clicar() {
    let base = base().unwrap();
    let pasta = base.join("c9");
    fs::create_dir_all(&pasta).unwrap();
    fs::write(pasta.join(CREDENCIAL), "sobrou@x.com").unwrap();
    mudar(|_, r| {
        r.pendentes = vec!["c9".to_string()];
        r.contas.retain(|c| c.id != "c9");
        Ok(())
    })
    .unwrap();

    limpar_ao_abrir(None);

    ate(|| login_na_pasta("c9").is_empty(), "3: o login que sobrou continuou na pasta");
    ate(|| agora().pendentes.is_empty(), "3: a conta continuou marcada como pendente");
}

/// 4. Conferir noutra janela durante um login: ele não é tocado.
fn conferir_durante_um_login_nao_toca_nele() {
    let fio = comecar_login(None);
    let antes = agora().pendentes;
    assert!(!antes.is_empty(), "4: o login em andamento não ficou marcado como pendente");

    listar(true, None).unwrap();

    assert_eq!(agora().pendentes, antes, "4: conferir tirou a marca do login em andamento");
    assert!(processo_vivo(), "4: conferir encerrou o login em andamento");
    contas_claude_cancelar();
    let _ = fio.join().unwrap();
}

/// 5. "Entrar de novo" cancelado depois de a credencial ser gravada: a pasta ficou com outra
/// conta dentro, e o login sai — senão o gasto iria para a assinatura errada.
fn cancelar_entrar_de_novo_depois_da_credencial_tira_o_login() {
    // Primeiro, uma conta de verdade na lista: a@x.com.
    mandar("quem", "a@x.com");
    let fio = comecar_login(None);
    mandar("ok", "");
    let conta = fio.join().unwrap().unwrap();
    assert_eq!(conta.email, "a@x.com", "5: a conta não entrou");
    let id = conta.id.clone();

    // Agora "Entrar de novo" nela, e o navegador entra noutra conta. O `claude` segura o processo
    // depois de gravar: é nessa brecha que cancelar deixava a pasta com o login de b@x.com.
    mandar("quem", "b@x.com");
    mandar("demora", "");
    let fio = comecar_login(Some(&id));
    mandar("ok", "");
    ate(|| login_na_pasta(&id) == "b@x.com", "5: a credencial nova não foi gravada");
    contas_claude_cancelar();
    let erro = fio.join().unwrap().unwrap_err();
    assert!(erro.contains("cancelado"), "5: {erro}");
    parar_de_mandar("demora");

    // A tela mostra a@x.com; a pasta não pode continuar com o login de b@x.com.
    assert_eq!(agora().contas.iter().find(|c| c.id == id).map(|c| c.email.clone()), Some("a@x.com".into()));
    ate(|| login_na_pasta(&id).is_empty(), "5: a pasta ficou com o login de outra conta");
}
