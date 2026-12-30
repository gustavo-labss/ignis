import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { FileTree } from "./FileTree";
import { PainelClaudeVista } from "./PaineisLaterais";
import { UsageRing } from "./UsagePanel";
import { useColetaDeConsumo } from "./consumo/coleta";
import { TelaGit } from "./git/TelaGit";
import { BotaoAtualizar } from "./BotaoAtualizar";
import { Pendencias } from "./vigia/PendenciasNaTela";
import type { TermInfo } from "./Terminals";
import { EVENTO_DEVOLVIDOS, useTerminais } from "./useTerminais";
import { useEditor, type Abertos } from "./useEditor";
import { esquecerSimbolos } from "./autocompletar";
import { ehSecao, type Secao } from "./Configuracoes";
import { esquecerProblemas } from "./problemas";
import { usePreferencias } from "./preferencias";
import { Barra, type ItemDaBarra } from "./Barra";
import { BARRAS, ITENS, abrirNoLado, barraDe, ehVisao, porNaBarra, restaurarBarras, useBarras, type BarraId, type ItemId, type LadoId, type VisaoId } from "./barras";
import { aoAbrirDaBarra, comAba, comNaoSalvo, ehPainel, ondeAparece, pedidoDeFechar, semAba, type Abas, type NaoSalvo } from "./abasDoCentro";
import { TELAS_DO_REGISTRO, ehTelaRegistrada, telaRegistrada, type ContextoDaTela, type TelaRegistradaId } from "./registroDeTelas";
import { AbrirPastaOuArquivo, dentroDaPasta, escolherArquivo, escolherPasta, pastaDoArquivo } from "./AbrirPastaOuArquivo";
import { perguntaDaPasta } from "./avisoDaPasta";
import { AVISO_BOAS_VINDAS, AVISO_PRECISA_DE_PASTA, AVISO_SEM_PASTA } from "./semPasta";
import { precisaDePasta, telaInicial, telaSemPasta } from "./telaInicial";
import { Logo } from "./Logo";
import { Nuvem } from "./Nuvem";
import { acompanharJanelas, gravarPendencias, participar, sincronizarSozinho } from "./sincronia";
import { useModalDeEnvio } from "./ModalDeEnvio";
import { Vista } from "./Vista";
import { esquecerLeituras } from "./useLeitura";
import { Welcome } from "./Welcome";
import { isShortcut, type CommandId } from "./commands";
import { CommandPalette } from "./CommandPalette";
import { Botao, BotaoIcone, Dica, MenuDeContexto, Modal, TextoCortavel, useConfirmacao, type OpcaoDoMenu, Icone } from "./ui";
import { Kanban, useKanban } from "./Kanban";
import { trazerConteudoAntigo } from "./board";
import { Bots } from "./Bots";
import { EVENTO_BOT_NO_TERMINAL } from "./JanelaBots";
import { contarAsJanelas, liberarJanelas, useDadosDeFora } from "./entreJanelas";
import { EVENTO_ARQUIVOS_DEVOLVIDOS, EVENTO_ARQUIVO_ATIVO, type ArquivoAtivo, type RecadoDoEditor } from "./JanelaDeTela";
import { ehTelaSolta, mostrarEstaJanela, soltarTela, useEvento, useJanelaAberta, useTelasSoltas, type TelaSolta } from "./janelas";
import { EVENTO_MOSTRAR_BOT, abrirJanelaDosBots, pedirBotNaJanela, type PedidoDeBot } from "./pedidoDeBot";
import { carregarBots, conferirGatilhos, type Bot } from "./robos";
import { PilhaDeAvisos } from "./PilhaDeAvisos";
import { carregarQuadros, conferirAutomacoes, ligarVizinhos } from "./quadros/loja";
import { Quadros } from "./quadros/Quadros";
import { Anotacoes } from "./Anotacoes";
import { RepoSelect, prepararRepos, repoEscolhido, type Repo } from "./Repos";
import { isMac, ultimoNome } from "./platform";
import "./App.css";
import "./Arquivos.css";
import "./PainelDireito.css";
import "./Quadros.css";

/** As telas que podem ir para a janela delas: as sete do menu principal. */
const temJanela = (id: ItemId): id is VisaoId => id === "terminals" || id === "bots" || ehTelaSolta(id);
/** Comandos que levam uma tela para a janela dela. */
const JANELA_DO_COMANDO = { newEditorWindow: "editor", newGraphWindow: "graph", newKanbanWindow: "kanban", newNotasWindow: "notas", newBotsWindow: "bots", newQuadrosWindow: "quadros" } as const;

/** O que está no meio: uma tela, uma tela do registro (as configurações) ou nada (menu principal sem telas). */
type View = VisaoId | TelaRegistradaId | "vazio";

// Colunas laterais: larguras em pixels, guardadas entre aberturas do app.
const COL_LEFT_KEY = "ignis.colLeft";
const COL_RIGHT_KEY = "ignis.colRight";
const COL_LEFT_MIN = 180;
const COL_RIGHT_MIN = 240;
/** O centro nunca fica menor que isto: as barras encolhem (até os mínimos) para dar espaço. */
const CENTER_MIN = 400;
/** Na menor janela, com as duas colunas já no mínimo, o centro ainda cede até aqui. */
const CENTER_MIN_APERTADO = 300;
/** Vão entre as colunas e até a borda da janela (o mesmo de --neo-vao); o vão do meio é a divisória. */
const DIVIDER_PX = 10;
/** Do canto da página até a primeira coluna (o recuo de .workspace no App.css). */
const RECUO_PX = 26;


const readWidth = (key: string, fallback: number, min: number): number => {
  const n = parseInt(localStorage.getItem(key) ?? "", 10);
  return Number.isFinite(n) ? Math.max(n, min) : fallback;
};

/** Nome da branch atual, lido da primeira linha de `git status --branch` ("## main...origin/main"). */
function parseBranch(raw: string): string | null {
  const first = raw.split("\n")[0] ?? "";
  if (!first.startsWith("## ")) return null;
  const body = first.slice(3);
  if (body.startsWith("No commits yet on ")) return body.slice("No commits yet on ".length).trim();
  if (body.startsWith("HEAD")) return "HEAD (sem branch)";
  return body.split(/\.\.\.| \[/)[0].trim() || null;
}

/**
 * Larguras usadas na tela. Em janela estreita as barras abertas encolhem até os mínimos; as larguras
 * salvas não mudam. A barra que a pessoa acabou de arrastar fica por último, para seguir o ponteiro;
 * sem arraste, as duas cedem na proporção da folga de cada uma.
 */
function encolherColunas(
  total: number,
  esquerda: number,
  direita: number,
  folgaE: number,
  folgaD: number,
  divisorias: number,
  arrastada: "left" | "right" | null,
): [number, number] {
  const excesso = esquerda + direita + divisorias + CENTER_MIN - total;
  const folga = folgaE + folgaD;
  if (excesso <= 0 || folga <= 0) return [esquerda, direita];
  const corte = Math.min(excesso, folga);
  const corteE =
    arrastada === "left"
      ? Math.max(0, corte - folgaD)
      : arrastada === "right"
        ? Math.min(corte, folgaE)
        : Math.round((corte * folgaE) / folga);
  return [esquerda - corteE, direita - (corte - corteE)];
}

export default function App() {
  const [root, setRoot] = useState<string | null>(null);
  const rootRef = useRef(root);
  rootRef.current = root;
  const [treeVersion, setTreeVersion] = useState(0);
  // A frase de "nenhuma pasta" entra quando o IGNIS sabe que não veio pasta na linha de comando.
  const [status, setStatus] = useState("");

  const barras = useBarras();
  const [view, setView] = useState<View>(() => telaInicial(barras.itens.principal.filter(ehVisao)) ?? "vazio");
  // Telas abertas no meio que não têm ícone fixo no menu: cada uma vira aba no dock, e dá para fechar.
  const [abas, setAbas] = useState<Abas>([]);
  // O que cada página aberta tem de não salvo, para o ponto na aba e a pergunta antes de fechar.
  const [naoSalvo, setNaoSalvo] = useState<NaoSalvo>({});
  const { confirmar, dialogo } = useConfirmacao();
  const emAba = (id: string) => abas.includes(id);
  // As telas que estão na janela delas somem daqui até a janela fechar.
  const [terminaisFora, setTerminaisFora] = useState(false);
  const botsFora = useJanelaAberta("bots-window");
  const soltas = useTelasSoltas();
  const foraDaqui = (id: ItemId) => (id === "terminals" && terminaisFora) || (id === "bots" && botsFora) || (ehTelaSolta(id) && soltas.has(id));
  const foraRef = useRef(foraDaqui);
  foraRef.current = foraDaqui;
  /** A primeira tela do menu principal que está aqui e funciona agora. */
  const primeiraTela = useCallback(
    (menos?: VisaoId): View =>
      barrasRef.current.itens.principal.find(
        (i): i is VisaoId => ehVisao(i) && i !== menos && !foraRef.current(i) && (!!rootRef.current || !precisaDePasta(i)),
      ) ?? "vazio",
    [],
  );
  /** Abre uma tela onde ela está: na janela dela, na coluna do lado (painel) ou no meio, com aba se veio de uma lateral. */
  const mostrarFora = useRef<(id: VisaoId) => void>(() => {});
  const abrirVisao = useCallback((id: VisaoId) => {
    // Quem já está numa janela separada volta para lá: nada de aba repetida aqui.
    if (foraRef.current(id)) return mostrarFora.current(id);
    // Sem pasta aberta, as telas que precisam de uma não mudam o meio.
    if (!rootRef.current && precisaDePasta(id)) return setStatus(AVISO_PRECISA_DE_PASTA);
    const barra = barraDe(id);
    // Painel: abre (ou reabre) a coluna com ele e pronto; o meio continua onde estava.
    if (ehPainel(id) && barra !== "principal" && barra !== null) return abrirNoLado(barra, id);
    const { aba, recolher } = aoAbrirDaBarra(barra, id);
    if (aba) setAbas((l) => comAba(l, id));
    if (recolher) abrirNoLado(recolher, null);
    setView(id);
  }, []);
  /** Tira uma tela do meio, se for a que está lá, e põe a primeira do menu no lugar. */
  const sairDoMeio = useCallback(
    (id: VisaoId) => {
      setAbas((l) => semAba(l, id));
      setView((v) => (v === id ? primeiraTela(id) : v));
    },
    [primeiraTela],
  );
  const barrasRef = useRef(barras);
  barrasRef.current = barras;
  // Tela cheia do Git: esconde as duas barras só na tela do Git. Sai sozinha ao trocar de aba.
  const [graphFull, setGraphFull] = useState(false);
  /** Só o Git e os quadros usam a tela inteira. */
  const podeTelaCheia = view === "graph" || view === "quadros";
  const fullGraph = graphFull && podeTelaCheia;
  const quadro = useKanban(root ? ultimoNome(root) : "", treeVersion, setStatus);
  // Repositórios da pasta aberta e o que está em uso no Git.
  const [repos, setRepos] = useState<Repo[]>([]);
  const [repo, setRepo] = useState<string | null>(null);
  const pastaGit = repo ?? root;
  const [importadas, setImportadas] = useState(0);
  const [secao, setSecao] = useState<Secao>("temas");
  // Para onde o "Voltar" e o fechar de uma aba levam: a tela de antes, seja qual for o caminho até aqui.
  const antesDaAba = useRef<View>("editor");
  const telaDeAgora = useRef<View>(view);
  useEffect(() => {
    if (telaDeAgora.current === view) return;
    antesDaAba.current = telaDeAgora.current;
    telaDeAgora.current = view;
  }, [view]);
  const [palette, setPalette] = useState(false);
  const prefs = usePreferencias();
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [colLeft, setColLeft] = useState(() => readWidth(COL_LEFT_KEY, 280, COL_LEFT_MIN));
  const [colRight, setColRight] = useState(() => readWidth(COL_RIGHT_KEY, 340, COL_RIGHT_MIN));
  const [largura, setLargura] = useState(() => window.innerWidth);
  const [arrastada, setArrastada] = useState<"left" | "right" | null>(null);
  // A página muda de largura com a janela e com o lugar do menu.
  useLayoutEffect(() => {
    const el = workspaceRef.current!;
    const medir = () => el.clientWidth && setLargura(el.clientWidth);
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  // Em tela cheia do macOS os botões da janela somem, e o respiro deles na faixa também.
  const [telaCheiaDoMac, setTelaCheiaDoMac] = useState(false);
  useEffect(() => {
    if (!("__TAURI_INTERNALS__" in window)) return; // no navegador não há janela do Tauri
    const conferir = () =>
      getCurrentWindow()
        .isFullscreen()
        .then((cheia) => setTelaCheiaDoMac(cheia === true))
        .catch(() => setTelaCheiaDoMac(false));
    conferir();
    window.addEventListener("resize", conferir);
    return () => window.removeEventListener("resize", conferir);
  }, []);

  const editor = useEditor({ root, onStatus: setStatus, onNovaJanela: () => void levar("editor") });
  const rootName = root ? ultimoNome(root) : null;

  // A mudança de nome move os dados de pasta (ver src-tauri/src/migracao.rs). Quando não dá certo,
  // o app segue na pasta antiga e diz isso aqui: ele nunca abre vazio em silêncio.
  // Vai numa janela que fica até a pessoa fechar: na barra de status, a primeira pasta aberta
  // escrevia "Pasta aberta." por cima e o aviso sumia sem ninguém ter lido.
  const [avisoDaMigracao, setAvisoDaMigracao] = useState<string | null>(null);
  useEffect(() => {
    invoke<string | null>("migracao_aviso")
      .then((aviso) => aviso && setAvisoDaMigracao(aviso))
      .catch(() => {});
  }, []);

  // Nome da branch atual, mostrado no topo. Atualiza ao trocar de pasta e quando arquivos mudam.
  const [branch, setBranch] = useState<string | null>(null);
  useEffect(() => {
    if (!root) {
      setBranch(null);
      return;
    }
    invoke<string>("git_status")
      .then((raw) => setBranch(parseBranch(raw)))
      .catch(() => setBranch(null));
  }, [root, repo, treeVersion]);

  /** Antes de trocar de pasta ou fechar: o editor pergunta pelo que não foi salvo, aqui ou na janela dele. */
  const liberar = async (motivo: "trocar" | "janela") => {
    // Fechar a janela (ou atualizar) leva junto o que as páginas têm de não salvo: pergunta antes.
    if (motivo === "janela") {
      const pedido = pedidoDeFechar(naoSalvo, Object.keys(naoSalvo));
      if (pedido && !(await confirmar(pedido))) return false;
    }
    if (!(await editor.liberar(motivo))) return false;
    const RECADO = "Há arquivos não salvos na janela do Editor. Responda lá.";
    const demora = window.setTimeout(() => setStatus(RECADO), 600);
    return liberarJanelas(motivo).finally(() => {
      window.clearTimeout(demora);
      setStatus((s) => (s === RECADO ? "" : s));
    });
  };
  /** Abre a pasta. Devolve false quando não deu (a pessoa cancelou a pergunta do que não foi salvo, ou falhou). */
  const openPath = async (picked: string): Promise<boolean> => {
    if (!(await liberar("trocar"))) return false;
    try {
      const opened = await invoke<string>("open_workspace", { path: picked });
      const achados = await prepararRepos(opened);
      // Falhar aqui não impede abrir a pasta: tenta de novo na próxima vez.
      const trouxe = await trazerConteudoAntigo(ultimoNome(opened)).catch(() => false);
      esquecerSimbolos();
      esquecerProblemas();
      setRoot(opened);
      setRepos(achados.repos);
      setRepo(achados.repo);
      editor.fecharTudo();
      setTreeVersion((v) => v + 1);
      setStatus(trouxe ? "Pasta aberta. O kanban e a daily dela agora valem para todos os projetos." : "Pasta aberta.");
      return true;
    } catch (e) {
      setStatus(String(e));
      return false;
    }
  };

  // Relê tudo da pasta atual, sem fechar arquivos nem terminais. Só o que tem edição pendente não é relido.
  const [recarregando, setRecarregando] = useState(false);
  const recarregar = async () => {
    if (!root || recarregando) return;
    setRecarregando(true);
    try {
      const opened = await invoke<string>("open_workspace", { path: root });
      const achados = await prepararRepos(opened);
      esquecerLeituras();
      esquecerSimbolos();
      setRepos(achados.repos);
      setRepo(achados.repo);
      setTreeVersion((v) => v + 1);
      await editor.reler();
      setStatus("Pasta recarregada.");
    } catch (e) {
      setStatus(`Não consegui recarregar: ${e}`);
    } finally {
      setRecarregando(false);
    }
  };

  const openFolder = async () => {
    const picked = await escolherPasta();
    if (picked) await openPath(picked);
  };

  // Se o app foi aberto com uma pasta na linha de comando, abre essa pasta.
  // Até a resposta chegar, nada de "sem pasta" na tela: o aviso não pisca antes da pasta entrar.
  const [inicioResolvido, setInicioResolvido] = useState(false);
  useEffect(() => {
    invoke<string | null>("startup_folder")
      .then(async (path) => {
        if (path) await openPath(path);
      })
      .catch(() => {})
      .finally(() => setInicioResolvido(true));
    // Só na primeira abertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openFile = (path: string) => {
    if (foraDaqui("editor")) return void soltarTela("editor", { tipo: "abrir", path } satisfies RecadoDoEditor).catch((e) => setStatus(String(e)));
    abrirVisao("editor");
    void editor.abrir(path);
  };
  /** Abre um arquivo escolhido na janela do sistema. De fora da pasta atual, pergunta e abre a pasta dele. */
  const openAnyFile = async () => {
    const picked = await escolherArquivo();
    if (!picked) return;
    if (!dentroDaPasta(root, picked)) {
      const pasta = pastaDoArquivo(picked);
      // Abrir a pasta mexe no Git dela: ninguém abre uma pasta de fora sem ver qual é.
      if (!(await confirmar(perguntaDaPasta(pasta)))) return;
      if (!(await openPath(pasta))) return;
    }
    openFile(picked);
  };

  // Fechar a janela (botão vermelho, Cmd+W ou Cmd+Q) com edição pendente, bot trabalhando ou envio
  // pendente pergunta antes. A ordem é a do spec 002.
  const liberarRef = useRef(liberar);
  liberarRef.current = liberar;
  const envio = useModalDeEnvio({ onConta: () => abrirConfig("conta") });
  const aoFecharRef = useRef(envio.aoFechar);
  aoFecharRef.current = envio.aoFechar;
  useEffect(() => {
    const unlisten = getCurrentWindow().onCloseRequested(async (event) => {
      if (!(await liberarRef.current("janela"))) return event.preventDefault();
      if (!(await aoFecharRef.current().catch(() => true))) return event.preventDefault();
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  // ----- Terminais -----

  const abrirVisaoTerminais = useCallback(() => abrirVisao("terminals"), [abrirVisao]);
  const paletteRef = useRef(palette);
  paletteRef.current = palette;
  const fecharComandos = useCallback(() => {
    const aberta = paletteRef.current;
    setPalette(false);
    return aberta;
  }, []);
  const terminais = useTerminais({ root, onStatus: setStatus, onMostrar: abrirVisaoTerminais, fecharComandos });
  const { terms, novoTerminal, emOutraJanela, receber } = terminais;

  // ----- Telas na janela delas -----

  useEffect(() => setTerminaisFora(emOutraJanela), [emOutraJanela]);
  // Uma tela que saiu deixa o meio. Os bots e as automações continuam rodando aqui; a outra janela só mostra.
  useEffect(() => {
    if (terminaisFora) sairDoMeio("terminals");
    if (botsFora) sairDoMeio("bots");
    soltas.forEach(sairDoMeio);
  }, [terminaisFora, botsFora, soltas, sairDoMeio]);
  /** Leva uma tela para a janela dela, com o que está aberto nela. */
  const levando = useRef(new Set<TelaSolta>());
  const levar = async (id: TelaSolta) => {
    // Dois cliques seguidos: a janela ainda está nascendo.
    if (levando.current.has(id)) return;
    levando.current.add(id);
    await gravarPendencias();
    const abertos = id === "editor" && !foraDaqui(id) ? editor.entregar() : null;
    try {
      await soltarTela(id, abertos?.arquivos.length ? ({ tipo: "receber", ...abertos } satisfies RecadoDoEditor) : undefined);
    } catch (e) {
      if (abertos) editor.receber(abertos);
      setStatus(`Não abri a outra janela: ${e}`);
    } finally {
      levando.current.delete(id);
    }
  };
  /**
   * Leva os bots para a janela deles, com o pedido de mostrar um, se houver. Quem pediu precisa saber se
   * deu certo: o cartão de aviso só some depois de o pedido chegar.
   */
  const levarBots = async (pedido?: PedidoDeBot) => {
    try {
      await (pedido ? pedirBotNaJanela(pedido) : abrirJanelaDosBots());
    } catch (e) {
      setStatus(`Não abri a janela dos bots: ${e}`);
      throw e;
    }
  };
  /** Leva para a janela dela ou, se já está lá, traz a janela para a frente. */
  const emJanela = (id: VisaoId) => {
    if (id === "terminals") terminais.levarParaJanela(!terminaisFora);
    else if (id === "bots") void levarBots();
    else if (ehTelaSolta(id)) void levar(id);
  };
  mostrarFora.current = emJanela;
  useEffect(acompanharJanelas, []);
  useDadosDeFora((assunto) => {
    const escolhido = root && repoEscolhido(root);
    if (assunto === "repo" && escolhido) setRepo(escolhido);
  });
  const [ativoDeFora, setAtivoDeFora] = useState<ArquivoAtivo | null>(null);
  useEvento<ArquivoAtivo | null>(EVENTO_ARQUIVO_ATIVO, setAtivoDeFora);
  const arquivoAtivo = soltas.has("editor") ? ativoDeFora : editor.ativo;
  // A janela do editor fechou: os arquivos continuam aqui, com o que não foi salvo.
  useEvento<Abertos>(EVENTO_ARQUIVOS_DEVOLVIDOS, (abertos) => {
    if (!abertos.arquivos.length) return;
    editor.receber(abertos);
    setVoltando("editor");
    setStatus("Os arquivos da outra janela voltaram para cá.");
  });
  // O que voltou aparece assim que a janela termina de fechar; até lá a tela ainda conta como fora.
  const [voltando, setVoltando] = useState<VisaoId | null>(null);
  useEffect(() => {
    if (!voltando || foraRef.current(voltando)) return;
    setVoltando(null);
    abrirVisao(voltando);
  }, [voltando, terminaisFora, soltas, abrirVisao]);
  const { abrirBot } = terminais;
  useEffect(() => {
    const unlisten = listen<Bot>(EVENTO_BOT_NO_TERMINAL, (e) => void abrirBot(e.payload));
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [abrirBot]);

  /** Abre uma tela do registro no meio, com aba própria no dock. */
  const abrirTelaDoRegistro = (id: TelaRegistradaId) => {
    if (view === id) return;
    setAbas((l) => comAba(l, id));
    setView(id);
  };
  const abrirConfig = (s?: Secao) => {
    if (s) setSecao(s);
    abrirTelaDoRegistro("config");
  };
  /** O ícone de gráfico do uso: fecha a coluna do Claude e abre a tela de consumo no meio. */
  const abrirConsumo = () => {
    const lado = barraDe("claude");
    if ((lado === "esquerda" || lado === "direita") && aberta[lado] === "claude") abrirNoLado(lado, null);
    abrirTelaDoRegistro("consumo");
  };
  useColetaDeConsumo();
  /** Dá para mostrar esta tela no meio agora? */
  const noMeio = (v: View) => v !== "vazio" && (ehTelaRegistrada(v) ? emAba(v) : (emAba(v) || barraDe(v) === "principal") && !foraDaqui(v));
  /** Sai da tela que está à frente e volta para a de antes, ou para a primeira do menu. */
  const voltarDaAba = (id: string) => {
    if (view !== id) return;
    const antes = antesDaAba.current;
    setView(antes !== id && noMeio(antes) ? antes : primeiraTela(ehVisao(id) ? id : undefined));
  };
  /** Fecha a aba. Se ela estava à frente, volta para a tela de antes, ou para a primeira do menu. */
  const fecharAba = async (id: string) => {
    // Com coisa não salva, pergunta antes: fechar a aba perde o que foi começado.
    const pedido = pedidoDeFechar(naoSalvo, [id]);
    if (pedido && !(await confirmar(pedido))) return;
    setNaoSalvo((m) => comNaoSalvo(m, id, "", false));
    setAbas((l) => semAba(l, id));
    voltarDaAba(id);
  };

  // A janela de terminais fechou: os que estavam nela continuam aqui, sem parar.
  useEffect(() => {
    const unlisten = listen<TermInfo[]>(EVENTO_DEVOLVIDOS, (e) => {
      receber(e.payload);
      setVoltando("terminals");
      setStatus("Os terminais da outra janela voltaram para cá.");
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [receber]);

  // O que uma automação faz fora do quadro dela.
  useEffect(() => ligarVizinhos({ onStatus: setStatus, novaTarefa: (title, description) => quadro.add([{ title, description }]), onAnotou: () => setImportadas((n) => n + 1) }));
  const [botPedido, setBotPedido] = useState<PedidoDeBot | null>(null);
  // O pedido leva a aba: quem vem das pendências quer responder, quem vem do bloco de bot do quadro quer ajustar.
  // Com os bots em janela própria o pedido vai junto: trazê-la para a frente sem ele deixava você procurando
  // o bot na mão. Devolve quando o pedido chegou, para quem pediu só então dar o assunto por encerrado.
  const mostrarBot = (id: string, aba: PedidoDeBot["aba"] = "conversa") => {
    if (botsFora) return levarBots({ id, aba });
    setBotPedido({ id, aba });
    abrirVisao("bots");
    return Promise.resolve();
  };
  useEvento<PedidoDeBot>(EVENTO_MOSTRAR_BOT, (p) => {
    if (!botsFora) void mostrarEstaJanela();
    return mostrarBot(p.id, p.aba);
  });

  // Conta: sincroniza sozinho. Os tipos de projeto que vierem de outro computador valem na hora.
  useEffect(() => sincronizarSozinho(), []);
  const recarregarRef = useRef<() => unknown>(recarregar);
  recarregarRef.current = recarregar;
  useEffect(() => participar({ reler: (arquivos) => (arquivos === "tudo" || arquivos.includes("perfis.json")) && void recarregarRef.current() }), []);

  // Relógio dos bots: roda com o IGNIS aberto, em qualquer tela.
  useEffect(() => {
    void carregarQuadros().catch((e) => setStatus(`Não consegui ler os quadros: ${e}`));
    const conferir = () => {
      void conferirAutomacoes(rootRef.current).catch(() => {});
      return conferirGatilhos(rootRef.current, (b, e) => setStatus(e.ok ? `${b.config.nome} terminou.` : `${b.config.nome} não terminou: ${e.texto}`)).catch(() => {});
    };
    carregarBots()
      .then(conferir)
      .catch((e) => setStatus(`Não consegui ler os bots: ${e}`));
    const t = window.setInterval(conferir, 20_000);
    return () => window.clearInterval(t);
  }, []);

  // Divisórias entre as colunas: arrastar muda a largura, respeitando os mínimos
  // e deixando o centro com pelo menos CENTER_MIN. A largura final é guardada.
  const startColDrag = (side: "left" | "right") => (e: ReactPointerEvent) => {
    e.preventDefault();
    const ws = workspaceRef.current?.getBoundingClientRect();
    if (!ws) return;
    const other = side === "left" ? rightPx : leftPx;
    const min = side === "left" ? COL_LEFT_MIN : COL_RIGHT_MIN;
    const maxWidth = ws.width - other - CENTER_MIN - (DIVIDER_PX + RECUO_PX) * 2;
    let width = side === "left" ? leftPx : rightPx;
    setArrastada(side);
    const move = (ev: PointerEvent) => {
      // O ponteiro fica no meio da divisória: desconta a margem da janela e meio vão.
      const raw = (side === "left" ? ev.clientX - ws.left : ws.right - ev.clientX) - RECUO_PX - DIVIDER_PX / 2;
      width = Math.round(Math.min(Math.max(raw, min), Math.max(maxWidth, min)));
      if (side === "left") setColLeft(width);
      else setColRight(width);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      localStorage.setItem(side === "left" ? COL_LEFT_KEY : COL_RIGHT_KEY, String(width));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // Executa um comando da lista (também usado pelo painel de comandos).
  const runCommand = (id: CommandId) => {
    setPalette(false);
    switch (id) {
      case "openFolder":
        openFolder();
        break;
      case "save":
        editor.salvarAtivo();
        break;
      case "newTerminal":
        if (root) novoTerminal();
        break;
      case "newTerminalWindow":
        if (root) terminais.levarParaJanela();
        break;
      case "newEditorWindow":
      case "newGraphWindow":
      case "newKanbanWindow":
      case "newNotasWindow":
      case "newBotsWindow":
      case "newQuadrosWindow":
        if (root) emJanela(JANELA_DO_COMANDO[id]);
        break;
      case "viewTerminals":
        abrirVisao("terminals");
        break;
      case "viewEditor":
        abrirVisao("editor");
        break;
      case "viewGraph":
        abrirVisao("graph");
        break;
      case "viewKanban":
        abrirVisao("kanban");
        break;
      case "viewNotas":
        abrirVisao("notas");
        break;
      case "viewQuadros":
        abrirVisao("quadros");
        break;
      case "viewBots":
        abrirVisao("bots");
        break;
      case "panelClaude":
        abrirVisao("claude");
        break;
      case "focusPrs":
        // Os PRs ficam na lista da tela de Git.
        abrirVisao("graph");
        break;
      case "settings":
        abrirConfig();
        break;
      case "themes":
        abrirConfig("temas");
        break;
      case "skills":
        abrirConfig("skills");
        break;
      case "palette":
        break;
    }
  };

  // Atalho da lista de comandos (Cmd+Shift+P) abre e fecha (o Esc é do próprio modal).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isShortcut(e, "palette")) {
        e.preventDefault();
        setPalette((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Ao sair do grafo e dos quadros, a tela cheia desliga.
  useEffect(() => {
    if (!podeTelaCheia) setGraphFull(false);
  }, [podeTelaCheia]);

  // Esc sai da tela cheia (o Esc que fecha o detalhe do grafo ou solta o que está na mão no quadro para antes daqui).
  useEffect(() => {
    if (!fullGraph) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setGraphFull(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullGraph]);

  // Quando algo muda no disco (você ou um agente), atualiza a árvore. As abas abertas são do useEditor.
  useEffect(() => {
    const unlisten = listen<string[]>("fs-changed", () => setTreeVersion((v) => v + 1));
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  // O que cada item é.
  const DADOS: Record<ItemId, Omit<ItemDaBarra, "id">> = {
    editor: { rotulo: "Editor", icone: <Icone nome="aba-editor" /> },
    terminals: { rotulo: terms.length > 0 ? `Terminais · ${terms.length}` : "Terminais", icone: <Icone nome="aba-terminais" /> },
    graph: { rotulo: "Git", icone: <Icone nome="git-branches" /> },
    kanban: { rotulo: "Kanban", icone: <Icone nome="aba-kanban" /> },
    notas: { rotulo: "Anotações", icone: <Icone nome="aba-notas" /> },
    bots: { rotulo: "Bots", icone: <Icone nome="aba-bots" /> },
    quadros: { rotulo: "Quadros", icone: <Icone nome="aba-quadros" /> },
    arquivos: { rotulo: "Arquivos", icone: <Icone nome="pasta" /> },
    claude: { rotulo: "Claude", icone: <Icone nome="claude" /> },
  };
  // Sem pasta aberta, o menu principal mostra só os bots, e as barras laterais ficam vazias.
  const itensDe = (b: BarraId): ItemDaBarra[] =>
    barras.itens[b]
      .filter((id) => !foraDaqui(id) && (root || (b === "principal" && !precisaDePasta(id))))
      .map((id) => ({ id, ...DADOS[id] }));
  /** As abas do dock: as telas do registro e as que vieram de uma barra lateral. */
  const abasDoDock = (): ItemDaBarra[] =>
    abas
      // Quem voltou para o menu principal já tem ícone lá: nada de ícone repetido.
      .filter((id) => !barras.itens.principal.includes(id as ItemId))
      .flatMap((id) => {
        const tela = telaRegistrada(id);
        if (tela) return [{ id, rotulo: tela.titulo, icone: tela.icone, naoSalvo: !!naoSalvo[id], onFechar: () => void fecharAba(id) }];
        const dados = ITENS.includes(id as ItemId) ? DADOS[id as ItemId] : null;
        if (!dados || foraDaqui(id as ItemId) || !root) return [];
        return [{ id, ...dados, onFechar: () => void fecharAba(id) }];
      });
  const noLado = (lado: LadoId) => {
    const id = barras.aberta[lado];
    return root && id && !foraDaqui(id) && !emAba(id) ? id : null;
  };
  const aberta = { esquerda: noLado("esquerda"), direita: noLado("direita") };
  // Sem pasta: ou a tela dos bots, ou as boas-vindas (quando os bots não estão no menu principal daqui).
  const boasVindas = !root && telaSemPasta(barras.itens.principal, (id) => ehVisao(id) && foraDaqui(id)) === "boas-vindas";
  // A barra de baixo diz onde a pessoa está, enquanto nada mais tiver acontecido.
  useEffect(() => {
    if (root || !inicioResolvido) return;
    const frase = boasVindas ? AVISO_BOAS_VINDAS : AVISO_SEM_PASTA;
    setStatus((s) => (s === "" || s === AVISO_BOAS_VINDAS || s === AVISO_SEM_PASTA ? frase : s));
  }, [root, inicioResolvido, boasVindas]);
  const lugarDe = (id: VisaoId): BarraId => {
    const b = BARRAS.find((x) => barras.itens[x.id].includes(id))?.id;
    return b ?? "principal";
  };
  /** Onde a tela está agora: no meio (item do menu principal ou aba) ou na coluna da barra dela. */
  const ondeEsta = (id: VisaoId): BarraId => ondeAparece(lugarDe(id), emAba(id));
  const visivel = (id: VisaoId) => {
    const b = ondeEsta(id);
    return b === "principal" ? view === id : aberta[b] === id && !fullGraph;
  };
  const abrirItem = (id: string) => {
    if (ehTelaRegistrada(id)) return void setView(id);
    if (!ehVisao(id)) return;
    const item = id;
    // Na lateral, clicar no item que está aberto na coluna recolhe a coluna.
    if (lugarDe(item) !== "principal" && aberta[lugarDe(item) as LadoId] === item) abrirNoLado(lugarDe(item) as LadoId, null);
    else abrirVisao(item);
  };
  // Um item que voltou para o menu principal (ao restaurar as barras, ou vindo da conta) perde a aba.
  useEffect(() => {
    setAbas((l) => l.filter((id) => !barras.itens.principal.includes(id as ItemId)));
  }, [barras]);
  const porItem = (id: ItemId, b: BarraId | null) => {
    porNaBarra(id, b);
    if (!ehVisao(id)) return;
    if (foraDaqui(id)) return;
    setAbas((l) => semAba(l, id));
    if (b === "principal") setView(id);
    // Numa lateral, o painel já abriu na coluna; a página vai para o centro, com aba no dock.
    else if (b && !ehPainel(id)) abrirVisao(id);
    else sairDoMeio(id);
  };
  /** As telas que estão numa barra lateral e aqui, sem janela própria. */
  const telasDa = (lado: LadoId): VisaoId[] => barras.itens[lado].filter(ehVisao).filter((id) => !foraDaqui(id));
  /** "Abrir barra": a coluna só recebe painel. Numa barra só de páginas, a primeira vai para o centro. */
  const recolherOuAbrir = (lado: LadoId) => {
    if (aberta[lado]) return abrirNoLado(lado, null);
    const painel = telasDa(lado).find(ehPainel);
    if (painel) return abrirNoLado(lado, painel);
    const [pagina] = telasDa(lado);
    if (pagina) abrirVisao(pagina);
  };
  const [menuDaBarra, setMenuDaBarra] = useState<{ x: number; y: number; barra: BarraId; item: ItemId | null; pagina: string | null } | null>(null);
  const abrirMenuDaBarra = (e: ReactMouseEvent, barra: BarraId, item: string | null) => {
    e.preventDefault();
    // Toda aba é página: o menu dela só fecha, nunca remove ícone nem manda para outra barra.
    const pagina = item && (ehTelaRegistrada(item) || emAba(item)) ? item : null;
    const daBarra = !pagina && item && ITENS.includes(item as ItemId) ? (item as ItemId) : null;
    if (root || pagina) setMenuDaBarra({ x: e.clientX, y: e.clientY, barra, item: daBarra, pagina });
  };
  const nomeDe = (id: ItemId) => DADOS[id].rotulo.split(" · ")[0];
  /** Fecha de uma vez as abas de todas as páginas: as do registro e as que vieram de uma barra lateral. */
  const fecharAsPaginas = async () => {
    const paginas = [...abas];
    if (paginas.length === 0) return;
    const pedido = pedidoDeFechar(naoSalvo, paginas);
    if (pedido && !(await confirmar(pedido))) return;
    setNaoSalvo((m) => paginas.reduce((atual, id) => comNaoSalvo(atual, id, "", false), m));
    setAbas([]);
    if (!paginas.includes(view)) return;
    const antes = antesDaAba.current;
    setView(!paginas.includes(antes) && noMeio(antes) ? antes : primeiraTela());
  };
  const opcoesDaBarra = (): OpcaoDoMenu[] => {
    const { barra, item, pagina } = menuDaBarra!;
    // Aba de página: só fechar, que é o que dá para fazer com ela.
    if (pagina)
      return [
        { texto: "Fechar", onEscolher: () => void fecharAba(pagina) },
        { texto: "Fechar todas as páginas", onEscolher: () => void fecharAsPaginas() },
      ];
    const doItem: OpcaoDoMenu[] = item
      ? [
          ...(temJanela(item) ? [{ texto: "Abrir em outra janela", onEscolher: () => emJanela(item) }, { tipo: "linha" } as const] : []),
          { texto: `Remover ${nomeDe(item)}`, onEscolher: () => porItem(item, null) },
          ...BARRAS.filter((b) => b.id !== barra).map((b) => ({ texto: `Mandar para: ${b.nome}`, onEscolher: () => porItem(item, b.id) })),
          { tipo: "linha" },
        ]
      : [];
    return [
      ...doItem,
      { tipo: "titulo", texto: BARRAS.find((b) => b.id === barra)!.nome },
      ...ITENS.map((id) => {
        const marcado = barras.itens[barra].includes(id);
        return { texto: nomeDe(id), marcado, onEscolher: () => porItem(id, marcado ? null : barra) };
      }),
      { tipo: "linha" },
      { texto: "Restaurar todas as barras", onEscolher: restaurarBarras },
    ];
  };

  // Largura das colunas: 0 recolhida (sem divisória arrastável), senão a escolhida, encolhida se preciso.
  const [leftPx, rightPx] = encolherColunas(
    largura - RECUO_PX * 2,
    aberta.esquerda ? colLeft : 0,
    aberta.direita ? colRight : 0,
    aberta.esquerda ? colLeft - COL_LEFT_MIN : 0,
    aberta.direita ? colRight - COL_RIGHT_MIN : 0,
    DIVIDER_PX * 2,
    arrastada,
  );
  // As barras podem mudar sem passar por aqui (vieram da conta): a tela do meio não fica presa numa que foi para o lado.
  // Sem pasta aberta, o meio também não fica numa tela que precisa de uma.
  useEffect(() => {
    if (ehTelaRegistrada(view) || abas.includes(view)) return;
    if (view === "vazio" || !["principal", null].includes(barraDe(view)) || (!root && precisaDePasta(view))) setView(primeiraTela());
  }, [barras, view, abas, primeiraTela, root, terminaisFora, botsFora, soltas]);

  // As três áreas em que uma tela pode aparecer.
  const [meio, setMeio] = useState<HTMLElement | null>(null);
  const [esquerda, setEsquerda] = useState<HTMLElement | null>(null);
  const [direita, setDireita] = useState<HTMLElement | null>(null);
  const area = { principal: meio, esquerda, direita };
  const vista = (id: VisaoId, conteudo: ReactNode) => (
    <Vista key={id} destino={area[ondeEsta(id)]} visivel={visivel(id)}>
      {conteudo}
    </Vista>
  );

  const seletorRepo =
    root && repo && repos.length > 1 ? (
      <RepoSelect root={root} repos={repos} valor={repo} onMudar={setRepo} onStatus={setStatus} />
    ) : null;

  // O que toda tela do registro recebe para funcionar.
  const contextoDa = (id: string): ContextoDaTela => ({
    root,
    versao: treeVersion,
    parte: secao,
    onParte: (p) => {
      if (ehSecao(p)) setSecao(p);
    },
    onStatus: setStatus,
    onFechar: () => void fecharAba(id),
    onVoltar: () => voltarDaAba(id),
    onNaoSalvo: (aviso) => setNaoSalvo((m) => comNaoSalvo(m, id, telaRegistrada(id)?.titulo ?? "", aviso)),
    recarregar,
    onImportou: () => setImportadas((n) => n + 1),
  });
  const menuNoLado = prefs.menu === "lado";
  const comBotoesDoMac = isMac && !telaCheiaDoMac;
  const menuPrincipal = (
    <Barra
      id="principal"
      nome="Menu principal"
      borda={menuNoLado ? "esquerda" : "cima"}
      itens={[...itensDe("principal"), ...abasDoDock()]}
      valor={view}
      onAbrir={abrirItem}
      onMenu={abrirMenuDaBarra}
      onFecharPaginas={() => void fecharAsPaginas()}
    />
  );
  const barraLateral = (lado: LadoId) => (
    <>
      {root && (
        <span data-dicas={lado} className={`faixa-recolher${lado === "direita" ? " espelhado" : ""}`}>
          <BotaoIcone
            rotulo={`${aberta[lado] ? "Minimizar" : "Abrir"} barra da ${lado}`}
            icone={<Icone nome="painel" />}
            aria-expanded={!!aberta[lado]}
            desativado={!aberta[lado] && telasDa(lado).length === 0}
            onClick={() => recolherOuAbrir(lado)}
          />
        </span>
      )}
      <Barra
        id={lado}
        nome={BARRAS.find((b) => b.id === lado)!.nome}
        borda={lado}
        itens={itensDe(lado)}
        valor={aberta[lado]}
        onAbrir={abrirItem}
        onMenu={abrirMenuDaBarra}
      />
    </>
  );
  // O vazio da faixa também responde ao botão direito.
  const menuDaFaixa = (barra: BarraId) => (e: ReactMouseEvent) => !e.defaultPrevented && abrirMenuDaBarra(e, barra, null);

  return (
    <div className={`app menu-${prefs.menu}${comBotoesDoMac ? " com-botoes-do-mac" : ""}`}>
      <header className="faixa-cima" data-tauri-drag-region="deep" onContextMenu={menuNoLado ? undefined : menuDaFaixa("principal")}>
        {!menuNoLado && menuPrincipal}
      </header>
      <div className="faixa-lado faixa-esquerda" onContextMenu={menuDaFaixa("esquerda")}>
        {menuNoLado && (
          <>
            {menuPrincipal}
            <hr />
          </>
        )}
        {barraLateral("esquerda")}
      </div>
      <div className="faixa-lado faixa-direita" onContextMenu={menuDaFaixa("direita")}>
        {barraLateral("direita")}
      </div>

      <div className="pagina">
        {boasVindas && <Welcome onAbrirPasta={openFolder} onAbrirArquivo={openAnyFile} onOpenPalette={() => setPalette(true)} />}
        <div
          className={`${boasVindas ? "workspace hidden" : "workspace"}${fullGraph ? " workspace-full" : ""}`}
          ref={workspaceRef}
          style={{
            gridTemplateColumns: fullGraph ? "minmax(0, 1fr)" : `${leftPx}px ${DIVIDER_PX}px minmax(${CENTER_MIN_APERTADO}px, 1fr) ${DIVIDER_PX}px ${rightPx}px`,
          }}
        >
          <aside className="sidebar" ref={setEsquerda} aria-label="Coluna da esquerda" />
          <div
            className={`col-split${aberta.esquerda ? "" : " col-split-off"}`}
            role="separator"
            aria-orientation="vertical"
            aria-label="Redimensionar coluna da esquerda"
            onPointerDown={startColDrag("left")}
          />
          <main className="editor-area">
            <div className="view-body" ref={setMeio}>
              {view === "vazio" && (
                <div className="view">
                  <div className="empty">
                    <p>{barras.itens.principal.some(ehVisao) ? "As telas deste menu estão em outras janelas." : "O menu principal está sem telas."}</p>
                    <p className="muted">{barras.itens.principal.some(ehVisao) ? "Feche uma delas e a tela volta para cá." : "Clique nele com o botão direito para adicionar."}</p>
                  </div>
                </div>
              )}
            </div>
          </main>
          <div
            className={`col-split${aberta.direita ? "" : " col-split-off"}`}
            role="separator"
            aria-orientation="vertical"
            aria-label="Redimensionar coluna da direita"
            onPointerDown={startColDrag("right")}
          />
          <aside className="panel" ref={setDireita} aria-label="Coluna da direita" />
        </div>
      </div>

      {vista("editor", editor.superficie)}
      {vista("terminals", terminais.superficie)}
      {/* Os bots e as páginas do registro são montados uma vez só, com pasta ou sem: trocar de tela não perde o que foi escrito. */}
      {vista(
        "bots",
        <Bots
          root={root}
          pedido={botPedido}
          semPasta={!root && inicioResolvido}
          onAbrirPasta={openFolder}
          onAbrirArquivo={openAnyFile}
          onNovaJanela={() => void levarBots()}
          onStatus={setStatus}
          onTerminal={terminais.abrirBot}
        />,
      )}
      {/* As telas do registro ficam montadas enquanto a aba existir: trocar de aba não perde o que estava escrito. */}
      {TELAS_DO_REGISTRO.filter((t) => abas.includes(t.id)).map((t) => (
        <Vista key={t.id} destino={meio} visivel={view === t.id}>
          {t.montar(contextoDa(t.id))}
        </Vista>
      ))}
      {root && (
        <>
          {!soltas.has("graph") &&
            vista(
              "graph",
              <TelaGit
                root={pastaGit ?? root}
                seletor={seletorRepo}
                ativo={visivel("graph")}
                onStatus={setStatus}
                version={treeVersion}
                onMudou={() => {
                  setTreeVersion((v) => v + 1);
                  contarAsJanelas("git");
                }}
                full={fullGraph}
                onToggleFull={() => view === "graph" && setGraphFull((v) => !v)}
                onNovaJanela={() => emJanela("graph")}
              />,
            )}
          {!soltas.has("kanban") && vista("kanban", <Kanban board={quadro} onNovaJanela={() => emJanela("kanban")} />)}
          {!soltas.has("notas") && vista("notas", <Anotacoes version={treeVersion} importadas={importadas} onStatus={setStatus} onNovaJanela={() => emJanela("notas")} />)}
          {!soltas.has("quadros") &&
            vista(
              "quadros",
              <Quadros
                onStatus={setStatus}
                onAbrirBot={(id) => void mostrarBot(id, "configurar")}
                telaCheia={fullGraph}
                onTelaCheia={view === "quadros" ? () => setGraphFull((v) => !v) : undefined}
                onNovaJanela={() => emJanela("quadros")}
              />,
            )}
          {vista(
            "arquivos",
            <>
              <div className="sidebar-top">
                <span className="projeto-nome">
                  <Dica texto={root} bloco>
                    <span className="ui-corte">{rootName}</span>
                  </Dica>
                </span>
                <AbrirPastaOuArquivo onPasta={openFolder} onArquivo={openAnyFile} />
              </div>
              <div className="files-pane">
                  <FileTree
                    root={root}
                    pastaGit={pastaGit ?? root}
                    version={treeVersion}
                    activePath={arquivoAtivo?.path ?? null}
                    onOpenFile={openFile}
                  />
              </div>
            </>,
          )}
          {vista("claude", <PainelClaudeVista root={root} activeFile={arquivoAtivo} onStatus={setStatus} onGraficos={abrirConsumo} />)}
        </>
      )}

      <PilhaDeAvisos />
      {menuDaBarra && <MenuDeContexto x={menuDaBarra.x} y={menuDaBarra.y} rotulo="Itens da barra" opcoes={opcoesDaBarra()} onFechar={() => setMenuDaBarra(null)} />}
      {palette && <CommandPalette onRun={runCommand} onClose={() => setPalette(false)} />}
      {dialogo}
      {editor.modal}
      {envio.modal}

      <Modal
        aberto={avisoDaMigracao !== null}
        titulo="Seus dados não foram copiados"
        onFechar={() => setAvisoDaMigracao(null)}
        rodape={<Botao onClick={() => setAvisoDaMigracao(null)}>Entendi</Botao>}
      >
        <p>{avisoDaMigracao}</p>
      </Modal>

      <footer className="statusbar">
        <div className="statusbar-lado">
          <BotaoIcone
            className="statusbar-config"
            rotulo="Configurações"
            tamanho="p"
            icone={<Icone nome="ajustes" />}
            ativo={view === "config"}
            onClick={() => (view === "config" ? voltarDaAba("config") : abrirConfig())}
          />
          <div className="statusbar-text">
            <TextoCortavel texto={status} />
          </div>
        </div>
        <Logo projeto={root ? { pasta: root, branch, repositorios: repos.length } : null} recarregando={recarregando} onRecarregar={recarregar} />
        <div className="statusbar-lado statusbar-fim">
          {visivel("editor") && editor.problemas}
          <Pendencias onStatus={setStatus} onAbrirBot={mostrarBot} />
          <Nuvem onAbrir={() => abrirConfig("conta")} />
          {/* Atualizar segue as mesmas regras do fechar: o que mudou vai para a conta antes (RF-5). */}
          <BotaoAtualizar antes={async () => (await liberarRef.current("janela")) && (await aoFecharRef.current("atualizar").catch(() => true))} onStatus={setStatus} />
          <UsageRing onGraficos={abrirConsumo} />
        </div>
      </footer>

      {terminais.modal}
    </div>
  );
}
