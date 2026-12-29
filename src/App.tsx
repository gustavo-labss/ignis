import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import CodeMirror, { EditorView } from "@uiw/react-codemirror";
import { FileTree } from "./FileTree";
import { PainelClaudeVista, PainelGitVista } from "./PaineisLaterais";
import { semGit } from "./semGit";
import { UsageRing } from "./UsagePanel";
import { GrafoView } from "./GrafoView";
import { BotaoAtualizar } from "./BotaoAtualizar";
import type { TermInfo } from "./Terminals";
import { EVENTO_DEVOLVIDOS, useTerminais } from "./useTerminais";
import { useLinguagem } from "./languages";
import { editorExtensions } from "./editorTheme";
import { autocompletar, definirArquivosAbertos, esquecerSimbolos } from "./autocompletar";
import { Configuracoes, type Secao } from "./Configuracoes";
import { ProblemasDoArquivo, esquecerProblemas, extensaoProblemas, irParaProximo, useProblemas, verificar, type Contagem } from "./problemas";
import { preferencias, usePreferencias } from "./preferencias";
import { useThemeState } from "./themes";
import { Barra, type ItemDaBarra } from "./Barra";
import { BARRAS, ITENS, abrirNoLado, barraDe, ehVisao, porNaBarra, restaurarBarras, useBarras, type BarraId, type ItemId, type LadoId, type VisaoId } from "./barras";
import { Logo } from "./Logo";
import { Nuvem } from "./Nuvem";
import { participar, sincronizarAoFechar, sincronizarSozinho } from "./sincronia";
import { Vista } from "./Vista";
import { esquecerLeituras } from "./useLeitura";
import { Welcome } from "./Welcome";
import { isShortcut, type CommandId } from "./commands";
import { CommandPalette } from "./CommandPalette";
import { AbasArquivos } from "./AbasArquivos";
import { Botao, BotaoIcone, Dica, MenuDeContexto, Modal, TextoCortavel, type OpcaoDoMenu, Icone } from "./ui";
import { gravarArquivo, naoSalvos } from "./arquivosAbertos";
import { Kanban, useKanban } from "./Kanban";
import { trazerConteudoAntigo } from "./board";
import { Bots } from "./Bots";
import { EVENTO_BOT_NO_TERMINAL } from "./JanelaBots";
import { useJanelaAberta } from "./janelas";
import { carregarBots, conferirGatilhos, type Bot } from "./robos";
import { AvisosDasAutomacoes } from "./quadros/Avisos";
import { carregarQuadros, conferirAutomacoes, ligarVizinhos } from "./quadros/loja";
import { Quadros } from "./quadros/Quadros";
import { Anotacoes } from "./Anotacoes";
import { RepoSelect, prepararRepos, type Repo } from "./Repos";
import { MOD, isMac, toLf } from "./platform";
import { useModalNaoSalvo } from "./ModalNaoSalvo";
import "./App.css";
import "./Arquivos.css";
import "./PainelDireito.css";
import "./Quadros.css";

type OpenFile = { path: string; name: string; content: string; saved: string; disco: string };
/** O que está no meio: uma tela, as configurações ou nada (menu principal sem telas). */
type View = VisaoId | "config" | "vazio";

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

/** Último pedaço do caminho: o nome da pasta aberta. */
function folderNameOf(path: string): string {
  return path.split("/").filter(Boolean).pop() ?? path;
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
  const [files, setFiles] = useState<OpenFile[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [treeVersion, setTreeVersion] = useState(0);
  const [status, setStatus] = useState("Abra uma pasta para começar.");

  const barras = useBarras();
  const [view, setView] = useState<View>(() => barras.itens.principal.find(ehVisao) ?? "vazio");
  /** Abre uma tela onde o item dela está. Um item removido abre no meio. */
  const abrirVisao = useCallback((id: VisaoId) => {
    const barra = barraDe(id);
    if (barra === "esquerda" || barra === "direita") abrirNoLado(barra, id);
    else setView(id);
  }, []);
  /** Tira uma tela do meio, se for a que está lá, e põe a primeira do menu no lugar. */
  const sairDoMeio = useCallback((id: VisaoId) => {
    const outra = () => barrasRef.current.itens.principal.find((i) => ehVisao(i) && i !== id) as VisaoId | undefined;
    setView((v) => (v === id ? (outra() ?? "vazio") : v));
  }, []);
  const barrasRef = useRef(barras);
  barrasRef.current = barras;
  // Tela cheia do Grafo: esconde as duas barras só na aba Grafo. Sai sozinha ao trocar de aba.
  const [graphFull, setGraphFull] = useState(false);
  /** Só o grafo e os quadros usam a tela inteira. */
  const podeTelaCheia = view === "graph" || view === "quadros";
  const fullGraph = graphFull && podeTelaCheia;
  const quadro = useKanban(root ? folderNameOf(root) : "", treeVersion, setStatus);
  // Repositórios da pasta aberta e o que está em uso no Git, no Grafo e nos PRs.
  const [repos, setRepos] = useState<Repo[]>([]);
  const [repo, setRepo] = useState<string | null>(null);
  const pastaGit = repo ?? root;
  const [importadas, setImportadas] = useState(0);
  const [secao, setSecao] = useState<Secao>("temas");
  // Para onde o "Voltar" das configurações leva.
  const antesDaConfig = useRef<View>("editor");
  const [palette, setPalette] = useState(false);
  const theme = useThemeState();
  const editorExt = useMemo(() => editorExtensions(theme.colors), [theme]);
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

  // Refs para usar o valor mais recente dentro de atalhos e eventos.
  const filesRef = useRef(files);
  filesRef.current = files;
  const activeRef = useRef(activePath);
  activeRef.current = activePath;

  const active = files.find((f) => f.path === activePath) ?? null;
  const [contagem, setContagem] = useState<Contagem>({ erros: 0, avisos: 0 });
  const linguagem = useLinguagem(active?.name ?? null);
  const activeName = active?.name;
  const extensoes = useMemo(
    () => [
      ...linguagem,
      ...editorExt,
      EditorView.theme({ "&": { fontSize: `${prefs.editorFonte}px` } }),
      ...(prefs.editorQuebra ? [EditorView.lineWrapping] : []),
      ...(activeName ? extensaoProblemas(activeName, setContagem) : []),
      ...(prefs.editorSugestoes && activeName ? autocompletar(activeName) : []),
    ],
    [linguagem, editorExt, prefs.editorFonte, prefs.editorQuebra, prefs.editorSugestoes, activeName],
  );
  const basicSetup = useMemo(() => ({ autocompletion: prefs.editorSugestoes }), [prefs.editorSugestoes]);
  useEffect(() => definirArquivosAbertos(files), [files]);
  const editorRef = useRef<EditorView | null>(null);
  useProblemas(editorRef, active?.path ?? null);
  useEffect(() => setContagem({ erros: 0, avisos: 0 }), [active?.path]);
  const rootName = root ? folderNameOf(root) : null;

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

  // Perguntas sobre edições não salvas (trocar de pasta, fechar e conflito com o disco).
  const { perguntar, modal: modalNaoSalvo } = useModalNaoSalvo(root);

  const openPath = async (picked: string) => {
    if (!(await liberarPendentes("trocar"))) return;
    try {
      const opened = await invoke<string>("open_workspace", { path: picked });
      const achados = await prepararRepos(opened);
      // Falhar aqui não impede abrir a pasta: tenta de novo na próxima vez.
      const trouxe = await trazerConteudoAntigo(folderNameOf(opened)).catch(() => false);
      esquecerSimbolos();
      esquecerProblemas();
      setRoot(opened);
      setRepos(achados.repos);
      setRepo(achados.repo);
      setFiles([]);
      setActivePath(null);
      setTreeVersion((v) => v + 1);
      setStatus(trouxe ? "Pasta aberta. O kanban e a daily dela agora valem para todos os projetos." : "Pasta aberta.");
    } catch (e) {
      setStatus(String(e));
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
      for (const f of filesRef.current) {
        if (f.content !== f.saved) continue;
        const disco = await invoke<string>("read_file", { path: f.path }).catch(() => null);
        if (disco === null || disco === f.disco) continue;
        const texto = toLf(disco);
        setFiles((prev) => prev.map((x) => (x.path === f.path && x.content === x.saved ? { ...x, content: texto, saved: texto, disco } : x)));
      }
      setStatus("Pasta recarregada.");
    } catch (e) {
      setStatus(`Não consegui recarregar: ${e}`);
    } finally {
      setRecarregando(false);
    }
  };

  const openFolder = async () => {
    const picked = await openDialog({ directory: true, multiple: false });
    if (typeof picked === "string") await openPath(picked);
  };

  // Se o app foi aberto com uma pasta na linha de comando, abre essa pasta.
  useEffect(() => {
    invoke<string | null>("startup_folder")
      .then((path) => {
        if (path) openPath(path);
      })
      .catch(() => {});
    // Só na primeira abertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openFile = async (path: string) => {
    abrirVisao("editor");
    if (filesRef.current.some((f) => f.path === path)) {
      setActivePath(path);
      return;
    }
    try {
      const disco = await invoke<string>("read_file", { path });
      const content = toLf(disco);
      const name = path.split("/").pop() ?? path;
      setFiles((prev) => [...prev, { path, name, content, saved: content, disco }]);
      setActivePath(path);
      setStatus(`Aberto: ${name}`);
    } catch (e) {
      setStatus(String(e));
    }
  };

  // Sempre a mesma função: uma nova a cada tecla faria o editor se reconfigurar, e a lista de sugestões se perderia.
  // O editor é recriado a cada arquivo (key), então o ativo é o dele.
  const mudarAtivo = useCallback((content: string) => {
    setFiles((prev) => prev.map((f) => (f.path === activeRef.current ? { ...f, content } : f)));
  }, []);

  const removeTab = useCallback((path: string) => {
    setFiles((prev) => prev.filter((f) => f.path !== path));
    if (activeRef.current === path) {
      const rest = filesRef.current.filter((f) => f.path !== path);
      setActivePath(rest.length ? rest[rest.length - 1].path : null);
    }
  }, []);

  // Salva conferindo o disco. Devolve true quando não sobra edição pendente naquela aba.
  const saveFile = useCallback(
    async (path: string) => {
      // Com uma pergunta na tela, Cmd+S não grava por trás dela.
      if (perguntar.aberta()) return false;
      const file = filesRef.current.find((f) => f.path === path);
      if (!file) return true;
      const result = await gravarArquivo(file, (conflito, denovo) => perguntar.conflito(file, conflito, denovo));
      if (result.tipo === "salvo") {
        setFiles((prev) => prev.map((f) => (f.path === path ? { ...f, saved: result.conteudo, disco: result.disco } : f)));
        setStatus(`Salvo: ${file.name}`);
        if (preferencias().editorVerificar) verificar(path);
        return true;
      }
      if (result.tipo === "disco") {
        const disco = result.conteudo;
        if (disco === null) removeTab(path);
        else setFiles((prev) => prev.map((f) => (f.path === path ? { ...f, content: toLf(disco), saved: toLf(disco), disco } : f)));
        setStatus(`Ficou a versão do disco: ${file.name}`);
        return true;
      }
      setStatus(result.tipo === "erro" ? `Não salvei ${file.name}: ${result.mensagem}` : `${file.name} não foi salvo.`);
      return false;
    },
    [perguntar, removeTab],
  );

  // Antes de trocar de pasta ou fechar a janela: salvar, descartar ou cancelar. false = parar.
  const liberarPendentes = async (motivo: "trocar" | "janela") => {
    const pendentes = naoSalvos(filesRef.current);
    if (!pendentes.length) return true;
    const escolha = await perguntar.pendentes(pendentes, motivo);
    if (escolha !== "salvar") return escolha === "descartar";
    // Se um salvamento falhar, para aqui: nada é descartado.
    for (const file of pendentes) {
      if (!(await saveFile(file.path))) return false;
    }
    return true;
  };

  // Fechar a janela (botão vermelho, Cmd+W ou Cmd+Q) com edição pendente pergunta antes.
  const liberarRef = useRef(liberarPendentes);
  liberarRef.current = liberarPendentes;
  useEffect(() => {
    const unlisten = getCurrentWindow().onCloseRequested(async (event) => {
      if (!(await liberarRef.current("janela"))) return event.preventDefault();
      await sincronizarAoFechar(() => setStatus("Sincronizando antes de fechar…")).catch(() => {});
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  // Salvamento automático: um segundo sem digitar. Um arquivo que não salvou só tenta de novo na próxima edição.
  useEffect(() => {
    if (!prefs.editorSalvarSozinho) return;
    const pendentes = naoSalvos(files);
    if (!pendentes.length) return;
    const t = window.setTimeout(async () => {
      for (const f of pendentes) await saveFile(f.path);
    }, 1000);
    return () => window.clearTimeout(t);
  }, [files, prefs.editorSalvarSozinho, saveFile]);

  const closeFile = async (path: string) => {
    const file = filesRef.current.find((f) => f.path === path);
    if (!file) return;
    if (file.content !== file.saved) {
      const escolha = await perguntar.pendentes([file], "aba");
      if (escolha === "cancelar") return;
      if (escolha === "salvar" && !(await saveFile(path))) return;
    }
    removeTab(path);
  };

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

  // Com os terminais na janela deles, a visão daqui deixa de existir.
  useEffect(() => {
    if (emOutraJanela) sairDoMeio("terminals");
  }, [emOutraJanela, sairDoMeio]);

  // O mesmo vale para os bots. Eles continuam rodando aqui; a outra janela só mostra.
  const botsForaDaqui = useJanelaAberta("bots-window");
  useEffect(() => {
    if (botsForaDaqui) sairDoMeio("bots");
  }, [botsForaDaqui, sairDoMeio]);
  const abrirJanelaDosBots = () => void invoke("bots_window_open").catch((e) => setStatus(`Não abri a janela dos bots: ${e}`));
  const { abrirBot } = terminais;
  useEffect(() => {
    const unlisten = listen<Bot>(EVENTO_BOT_NO_TERMINAL, (e) => void abrirBot(e.payload));
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [abrirBot]);

  const abrirConfig = (s?: Secao) => {
    if (s) setSecao(s);
    if (view === "config") return;
    antesDaConfig.current = view;
    setView("config");
  };
  const fecharConfig = () => {
    const antes = antesDaConfig.current;
    const naLateral = antes !== "vazio" && antes !== "config" && !["principal", null].includes(barraDe(antes));
    const foraDaqui = (antes === "terminals" && emOutraJanela) || (antes === "bots" && botsForaDaqui);
    setView(naLateral || foraDaqui || antes === "vazio" ? (barras.itens.principal.find((i): i is VisaoId => ehVisao(i) && i !== antes) ?? "vazio") : antes);
  };

  // A janela de terminais fechou: os que estavam nela continuam aqui, sem parar.
  useEffect(() => {
    const unlisten = listen<TermInfo[]>(EVENTO_DEVOLVIDOS, (e) => {
      receber(e.payload);
      abrirVisao("terminals");
      setStatus("Os terminais da outra janela voltaram para cá.");
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [receber, abrirVisao]);

  // O que uma automação faz fora do quadro dela.
  useEffect(() => ligarVizinhos({ onStatus: setStatus, novaTarefa: (title, description) => quadro.add([{ title, description }]), onAnotou: () => setImportadas((n) => n + 1) }));
  const [botPedido, setBotPedido] = useState<{ id: string } | null>(null);
  const mostrarBot = (id: string) => {
    if (botsForaDaqui) return abrirJanelaDosBots();
    setBotPedido({ id });
    abrirVisao("bots");
  };

  // Conta: sincroniza sozinho. Os tipos de projeto que vierem de outro computador valem na hora.
  useEffect(() => sincronizarSozinho(), []);
  const recarregarRef = useRef<() => unknown>(recarregar);
  recarregarRef.current = recarregar;
  useEffect(() => participar({ reler: (arquivos) => (arquivos === "tudo" || arquivos.includes("perfis.json")) && void recarregarRef.current() }), []);

  // Relógio dos bots: roda com o IGNIS aberto, em qualquer tela.
  const rootRef = useRef(root);
  rootRef.current = root;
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
        if (activeRef.current) saveFile(activeRef.current);
        break;
      case "newTerminal":
        if (root) novoTerminal();
        break;
      case "newTerminalWindow":
        if (root) terminais.levarParaJanela();
        break;
      case "viewTerminals":
        if (emOutraJanela) terminais.levarParaJanela(false);
        else abrirVisao("terminals");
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
        if (botsForaDaqui) abrirJanelaDosBots();
        else abrirVisao("bots");
        break;
      case "panelGit":
        abrirVisao("git");
        break;
      case "panelClaude":
        abrirVisao("claude");
        break;
      case "focusPrs":
        // Os PRs são uma das visões da aba Grafo.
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

  // Cmd+S salva o arquivo aberto.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isShortcut(e, "save")) {
        e.preventDefault();
        if (activeRef.current) saveFile(activeRef.current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saveFile]);

  // Quando algo muda no disco (você ou um agente), atualiza a árvore
  // e recarrega abas abertas que não têm edições pendentes.
  useEffect(() => {
    const unlisten = listen<string[]>("fs-changed", async (event) => {
      setTreeVersion((v) => v + 1);
      for (const file of filesRef.current) {
        if (!event.payload.includes(file.path)) continue;
        if (file.content !== file.saved) continue;
        try {
          const disco = await invoke<string>("read_file", { path: file.path });
          if (disco !== file.disco) {
            const fresh = toLf(disco);
            setFiles((prev) =>
              prev.map((f) =>
                f.path === file.path && f.content === file.saved
                  ? { ...f, content: fresh, saved: fresh, disco }
                  : f,
              ),
            );
          }
        } catch {
          // Arquivo removido ou não é mais texto: mantém a aba como está.
        }
      }
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  // O que cada item é. Terminais e Bots somem das barras enquanto estão na janela deles.
  const DADOS: Record<ItemId, Omit<ItemDaBarra, "id">> = {
    editor: { rotulo: "Editor", icone: <Icone nome="aba-editor" /> },
    terminals: { rotulo: terms.length > 0 ? `Terminais · ${terms.length}` : "Terminais", icone: <Icone nome="aba-terminais" /> },
    graph: { rotulo: "Grafo", icone: <Icone nome="aba-grafo" /> },
    kanban: { rotulo: "Kanban", icone: <Icone nome="aba-kanban" /> },
    notas: { rotulo: "Anotações", icone: <Icone nome="aba-notas" /> },
    bots: { rotulo: "Bots", icone: <Icone nome="aba-bots" /> },
    quadros: { rotulo: "Quadros", icone: <Icone nome="aba-quadros" /> },
    arquivos: { rotulo: "Arquivos", icone: <Icone nome="pasta" /> },
    pasta: { rotulo: "Abrir pasta", icone: <Icone nome="pasta-aberta" /> },
    git: { rotulo: "Git", icone: <Icone nome="git-branches" /> },
    claude: { rotulo: "Claude", icone: <Icone nome="claude" /> },
  };
  const foraDaqui = (id: ItemId) => (id === "terminals" && emOutraJanela) || (id === "bots" && botsForaDaqui);
  const itensDe = (b: BarraId): ItemDaBarra[] => (root ? barras.itens[b].filter((id) => !foraDaqui(id)).map((id) => ({ id, ...DADOS[id] })) : []);
  const noLado = (lado: LadoId) => {
    const id = barras.aberta[lado];
    return id && !foraDaqui(id) ? id : null;
  };
  const aberta = { esquerda: noLado("esquerda"), direita: noLado("direita") };
  const lugarDe = (id: VisaoId): BarraId => {
    const b = BARRAS.find((x) => barras.itens[x.id].includes(id))?.id;
    return b ?? "principal";
  };
  const visivel = (id: VisaoId) => {
    const b = lugarDe(id);
    return b === "principal" ? view === id : aberta[b] === id && !fullGraph;
  };
  const abrirItem = (id: ItemId) => {
    if (!ehVisao(id)) return void openFolder();
    const b = lugarDe(id);
    // Na lateral, clicar no item aberto recolhe a coluna.
    if (b !== "principal" && aberta[b] === id) abrirNoLado(b, null);
    else abrirVisao(id);
  };
  const porItem = (id: ItemId, b: BarraId | null) => {
    porNaBarra(id, b);
    if (!ehVisao(id)) return;
    if (b === "principal") setView(id);
    else sairDoMeio(id);
  };
  const recolherOuAbrir = (lado: LadoId) => abrirNoLado(lado, aberta[lado] ? null : (itensDe(lado).map((i) => i.id).find(ehVisao) ?? null));
  const [menuDaBarra, setMenuDaBarra] = useState<{ x: number; y: number; barra: BarraId; item: ItemId | null } | null>(null);
  const abrirMenuDaBarra = (e: ReactMouseEvent, barra: BarraId, item: ItemId | null) => {
    e.preventDefault();
    if (root) setMenuDaBarra({ x: e.clientX, y: e.clientY, barra, item });
  };
  const nomeDe = (id: ItemId) => DADOS[id].rotulo.split(" · ")[0];
  const opcoesDaBarra = (): OpcaoDoMenu[] => {
    const { barra, item } = menuDaBarra!;
    const doItem: OpcaoDoMenu[] = item
      ? [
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
  useEffect(() => {
    if (view === "config") return;
    if (view === "vazio" || !["principal", null].includes(barraDe(view))) setView(barras.itens.principal.find(ehVisao) ?? "vazio");
  }, [barras, view]);

  // As três áreas em que uma tela pode aparecer.
  const [meio, setMeio] = useState<HTMLElement | null>(null);
  const [esquerda, setEsquerda] = useState<HTMLElement | null>(null);
  const [direita, setDireita] = useState<HTMLElement | null>(null);
  const area = { principal: meio, esquerda, direita };
  const vista = (id: VisaoId, conteudo: ReactNode) => (
    <Vista key={id} destino={area[lugarDe(id)]} visivel={visivel(id)}>
      {conteudo}
    </Vista>
  );

  const seletorRepo =
    root && repo && repos.length > 1 ? (
      <RepoSelect root={root} repos={repos} valor={repo} onMudar={setRepo} onStatus={setStatus} />
    ) : null;

  const configuracoes = (
    <Configuracoes secao={secao} onSecao={setSecao} onFechar={fecharConfig} root={root} version={treeVersion} onPerfis={recarregar} onImportou={() => setImportadas((n) => n + 1)} />
  );
  const menuNoLado = prefs.menu === "lado";
  const comBotoesDoMac = isMac && !telaCheiaDoMac;
  const menuPrincipal = (
    <Barra
      id="principal"
      nome="Menu principal"
      borda={menuNoLado ? "esquerda" : "cima"}
      itens={itensDe("principal")}
      valor={view}
      onAbrir={abrirItem}
      onMenu={abrirMenuDaBarra}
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
            desativado={!aberta[lado] && !itensDe(lado).some((i) => ehVisao(i.id))}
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
        {!root && view === "config" && configuracoes}
        {!root && view !== "config" && <Welcome onOpenFolder={openFolder} onOpenPalette={() => setPalette(true)} />}
        <div
          className={`${root ? "workspace" : "workspace hidden"}${fullGraph ? " workspace-full" : ""}`}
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
              {root && view === "config" && (
                <div className="view">
                  {configuracoes}
                </div>
              )}
              {view === "vazio" && (
                <div className="view">
                  <div className="empty">
                    <p>O menu principal está sem telas.</p>
                    <p className="muted">Clique nele com o botão direito para adicionar.</p>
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

      {vista(
        "editor",
        <>
              {files.length > 0 && (
                <AbasArquivos abas={files} ativa={activePath} onAtivar={setActivePath} onFechar={closeFile} />
              )}
              {active ? (
                <CodeMirror
                  key={active.path}
                  className="editor"
                  value={active.content}
                  height="100%"
                  theme="none"
                  basicSetup={basicSetup}
                  extensions={extensoes}
                  onCreateEditor={(view) => {
                    editorRef.current = view;
                  }}
                  onChange={mudarAtivo}
                />
              ) : (
                <div className="empty">
                  <p>Escolha um arquivo na árvore para editar.</p>
                  <p className="muted">{MOD}+S salva o arquivo aberto.</p>
                </div>
              )}
        </>,
      )}
      {vista("terminals", terminais.superficie)}
      {root && (
        <>
          {vista(
            "graph",
                <GrafoView
                  root={pastaGit ?? root}
                  // Só onde o do painel do Git não está à vista, para não repetir.
                  seletor={!visivel("git") ? seletorRepo : null}
                  ativo={visivel("graph")}
                  onStatus={setStatus}
                  version={treeVersion}
                  full={fullGraph}
                  onToggleFull={() => view === "graph" && setGraphFull((v) => !v)}
                />,
          )}
          {vista("kanban", <Kanban board={quadro} />)}
          {vista("notas", <Anotacoes version={treeVersion} importadas={importadas} onStatus={setStatus} />)}
          {vista("quadros", <Quadros onStatus={setStatus} onAbrirBot={mostrarBot} telaCheia={fullGraph} onTelaCheia={view === "quadros" ? () => setGraphFull((v) => !v) : undefined} />)}
          {vista("bots", <Bots root={root} pedido={botPedido} onNovaJanela={abrirJanelaDosBots} onStatus={setStatus} onTerminal={terminais.abrirBot} />)}
          {vista(
            "arquivos",
            <>
              <div className="sidebar-top">
                <span className="projeto-nome">
                  <Dica texto={root} bloco>
                    <span className="ui-corte">{rootName}</span>
                  </Dica>
                </span>
              </div>
              <div className="files-pane">
                  <FileTree
                    root={root}
                    pastaGit={pastaGit ?? root}
                    version={treeVersion}
                    activePath={activePath}
                    onOpenFile={openFile}
                  />
              </div>
            </>,
          )}
          {vista(
            "git",
            <PainelGitVista
              root={pastaGit ?? root}
              visivel={visivel("git")}
              seletor={seletorRepo}
              version={treeVersion}
              // Pasta sem repositório: o erro cru do git não vai para a barra de baixo.
              onStatus={(msg) => setStatus(semGit(msg) ? "Nenhum repositório Git nesta pasta." : msg)}
              onMudou={() => setTreeVersion((v) => v + 1)}
            />,
          )}
          {vista("claude", <PainelClaudeVista root={root} activeFile={active} onStatus={setStatus} />)}
        </>
      )}

      <AvisosDasAutomacoes />
      {menuDaBarra && <MenuDeContexto x={menuDaBarra.x} y={menuDaBarra.y} rotulo="Itens da barra" opcoes={opcoesDaBarra()} onFechar={() => setMenuDaBarra(null)} />}
      {palette && <CommandPalette onRun={runCommand} onClose={() => setPalette(false)} />}
      {modalNaoSalvo}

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
            onClick={() => (view === "config" ? fecharConfig() : abrirConfig())}
          />
          <div className="statusbar-text">
            <TextoCortavel texto={status} />
          </div>
        </div>
        <Logo projeto={root ? { pasta: root, branch, repositorios: repos.length } : null} recarregando={recarregando} onRecarregar={recarregar} />
        <div className="statusbar-lado statusbar-fim">
          {active && visivel("editor") && (
            <ProblemasDoArquivo contagem={contagem} onIr={() => editorRef.current && irParaProximo(editorRef.current)} />
          )}
          <Nuvem onAbrir={() => abrirConfig("conta")} onStatus={setStatus} />
          <BotaoAtualizar antes={() => liberarRef.current("janela")} onStatus={setStatus} />
          <UsageRing />
        </div>
      </footer>

      {terminais.modal}
    </div>
  );
}
