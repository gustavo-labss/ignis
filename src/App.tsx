import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import CodeMirror, { EditorView } from "@uiw/react-codemirror";
import { FileTree } from "./FileTree";
import { SidePanel, type PanelTab } from "./SidePanel";
import { PainelIcon } from "./PainelIcone";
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
import { Topo } from "./Topo";
import { esquecerLeituras } from "./useLeitura";
import { Welcome } from "./Welcome";
import { FolderIcon, Icon } from "./Icons";
import { isShortcut, type CommandId } from "./commands";
import { CommandPalette } from "./CommandPalette";
import { AbasArquivos } from "./AbasArquivos";
import { BotaoIcone, Dica, TextoCortavel } from "./ui";
import { gravarArquivo, naoSalvos } from "./arquivosAbertos";
import { Kanban, useKanban } from "./Kanban";
import { trazerConteudoAntigo } from "./board";
import { Bots } from "./Bots";
import { EVENTO_BOT_NO_TERMINAL } from "./JanelaBots";
import { useJanelaAberta } from "./janelas";
import { carregarBots, conferirGatilhos, type Bot } from "./robos";
import { Anotacoes } from "./Anotacoes";
import { RepoSelect, prepararRepos, type Repo } from "./Repos";
import { MOD, isMac, toLf } from "./platform";
import { useModalNaoSalvo } from "./ModalNaoSalvo";
import "./App.css";
import "./Arquivos.css";
import "./PainelDireito.css";
import "./Quadros.css";

type OpenFile = { path: string; name: string; content: string; saved: string; disco: string };
type View = "editor" | "terminals" | "graph" | "kanban" | "notas" | "bots" | "config";

// Colunas laterais: larguras em pixels, guardadas entre aberturas do app.
const COL_LEFT_KEY = "minicode.colLeft";
const COL_RIGHT_KEY = "minicode.colRight";
const COL_LEFT_MIN = 200;
const COL_RIGHT_MIN = 260;
/** O centro nunca fica menor que isto: as barras encolhem (até os mínimos) para dar espaço. */
const CENTER_MIN = 400;
/** Vão entre as colunas e até a borda da janela (o mesmo de --neo-vao); o vão do meio é a divisória. */
const DIVIDER_PX = 10;

// Barras laterais recolhíveis (design v3, telas 12 e 12b): recolhida fica com 48 px, só com ícones.
const RAIL_PX = 48;
const SIDEBAR_KEY = "minicode.sidebarCollapsed";
const PANEL_KEY = "minicode.panelCollapsed";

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

  const [view, setView] = useState<View>("editor");
  // Tela cheia do Grafo: esconde as duas barras só na aba Grafo. Sai sozinha ao trocar de aba.
  const [graphFull, setGraphFull] = useState(false);
  const fullGraph = graphFull && view === "graph";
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
  const [panelTab, setPanelTab] = useState<PanelTab>("git");
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [colLeft, setColLeft] = useState(() => readWidth(COL_LEFT_KEY, 280, COL_LEFT_MIN));
  const [colRight, setColRight] = useState(() => readWidth(COL_RIGHT_KEY, 340, COL_RIGHT_MIN));
  // Barra de arquivos recolhida ou aberta; a última escolha fica salva.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem(SIDEBAR_KEY) === "1");
  const [panelCollapsed, setPanelCollapsed] = useState(() => localStorage.getItem(PANEL_KEY) === "1");
  const [larguraJanela, setLarguraJanela] = useState(() => window.innerWidth);
  const [arrastada, setArrastada] = useState<"left" | "right" | null>(null);
  useEffect(() => {
    const medir = () => setLarguraJanela(window.innerWidth);
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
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
    setView("editor");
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
      if (!(await liberarRef.current("janela"))) event.preventDefault();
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

  const abrirVisaoTerminais = useCallback(() => setView("terminals"), []);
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
    if (emOutraJanela) setView((v) => (v === "terminals" ? "editor" : v));
  }, [emOutraJanela]);

  // O mesmo vale para os bots. Eles continuam rodando aqui; a outra janela só mostra.
  const botsForaDaqui = useJanelaAberta("bots-window");
  useEffect(() => {
    if (botsForaDaqui) setView((v) => (v === "bots" ? "editor" : v));
  }, [botsForaDaqui]);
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
    setView((antes === "terminals" && emOutraJanela) || (antes === "bots" && botsForaDaqui) ? "editor" : antes);
  };

  // A janela de terminais fechou: os que estavam nela continuam aqui, sem parar.
  useEffect(() => {
    const unlisten = listen<TermInfo[]>(EVENTO_DEVOLVIDOS, (e) => {
      receber(e.payload);
      setView("terminals");
      setStatus("Os terminais da outra janela voltaram para cá.");
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [receber]);

  // Relógio dos bots: roda com o Icarus aberto, em qualquer tela.
  const rootRef = useRef(root);
  rootRef.current = root;
  useEffect(() => {
    const conferir = () =>
      conferirGatilhos(rootRef.current, (b, e) => setStatus(e.ok ? `${b.config.nome} terminou.` : `${b.config.nome} não terminou: ${e.texto}`)).catch(() => {});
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
    const maxWidth = ws.width - other - CENTER_MIN - DIVIDER_PX * 4;
    let width = side === "left" ? leftPx : rightPx;
    setArrastada(side);
    const move = (ev: PointerEvent) => {
      // O ponteiro fica no meio da divisória: desconta a margem da janela e meio vão.
      const raw = (side === "left" ? ev.clientX - ws.left : ws.right - ev.clientX) - DIVIDER_PX * 1.5;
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

  // Recolhe ou abre a barra de arquivos e guarda a escolha.
  const toggleSidebar = () => {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0");
  };

  // Recolhe ou abre o painel Git e Claude e guarda a escolha.
  const togglePanel = () => {
    const next = !panelCollapsed;
    setPanelCollapsed(next);
    localStorage.setItem(PANEL_KEY, next ? "1" : "0");
  };

  // Clicar num ícone da faixa recolhida abre o painel já na aba escolhida.
  const abrirAbaDoPainel = (tab: PanelTab) => {
    setPanelTab(tab);
    setPanelCollapsed(false);
    localStorage.setItem(PANEL_KEY, "0");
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
        else setView("terminals");
        break;
      case "viewEditor":
        setView("editor");
        break;
      case "viewGraph":
        setView("graph");
        break;
      case "viewKanban":
        setView("kanban");
        break;
      case "viewNotas":
        setView("notas");
        break;
      case "viewBots":
        if (botsForaDaqui) abrirJanelaDosBots();
        else setView("bots");
        break;
      case "panelGit":
        abrirAbaDoPainel("git");
        break;
      case "panelClaude":
        abrirAbaDoPainel("claude");
        break;
      case "focusPrs":
        // Os PRs são uma das visões da aba Grafo.
        setView("graph");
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

  // Ao sair da aba Grafo, a tela cheia desliga.
  useEffect(() => {
    if (view !== "graph") setGraphFull(false);
  }, [view]);

  // Esc sai da tela cheia do Grafo (o Esc que fecha o detalhe do grafo para antes daqui).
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

  // Largura da coluna: 48 px recolhida (sem divisória arrastável), senão a escolhida, encolhida se preciso.
  // O vão existe nos dois casos; a margem das duas bordas da janela sai do total.
  const [leftPx, rightPx] = encolherColunas(
    larguraJanela - DIVIDER_PX * 2,
    sidebarCollapsed ? RAIL_PX : colLeft,
    panelCollapsed ? RAIL_PX : colRight,
    sidebarCollapsed ? 0 : colLeft - COL_LEFT_MIN,
    panelCollapsed ? 0 : colRight - COL_RIGHT_MIN,
    DIVIDER_PX * 2,
    arrastada,
  );

  const views: { id: View; rotulo: string; icone: ReactNode }[] = [
    { id: "editor", rotulo: "Editor", icone: <Icon name="editor" /> },
    {
      id: "terminals",
      rotulo: terms.length > 0 ? `Terminais · ${terms.length}` : "Terminais",
      icone: <Icon name="terminal" />,
    },
    { id: "graph", rotulo: "Grafo", icone: <Icon name="graph" /> },
    { id: "kanban", rotulo: "Kanban", icone: <Icon name="kanban" /> },
    { id: "notas", rotulo: "Anotações", icone: <Icon name="notas" /> },
    { id: "bots", rotulo: "Bots", icone: <Icon name="bots" /> },
  ];
  const menu = views.filter((v) => !(v.id === "terminals" && emOutraJanela) && !(v.id === "bots" && botsForaDaqui));

  const seletorRepo =
    root && repo && repos.length > 1 ? (
      <RepoSelect root={root} repos={repos} valor={repo} onMudar={setRepo} onStatus={setStatus} />
    ) : null;

  return (
    <div className={isMac ? "app" : "app fora-do-mac"}>
      <Topo
        itens={menu}
        valor={view}
        onMudar={setView}
        antes={3}
        comMenu={!!root}
        comBotoesDoMac={isMac && !telaCheiaDoMac}
        projeto={root ? { pasta: root, branch, repositorios: repos.length } : null}
        recarregando={recarregando}
        onRecarregar={recarregar}
      />

      {!root && <Welcome onOpenFolder={openFolder} onOpenPalette={() => setPalette(true)} />}

      <div
        className={`${root ? "workspace" : "workspace hidden"}${fullGraph ? " workspace-full" : ""}`}
        ref={workspaceRef}
        style={{
          gridTemplateColumns:
            fullGraph
              ? "minmax(0, 1fr)"
              : `${leftPx}px ${DIVIDER_PX}px minmax(${CENTER_MIN}px, 1fr) ${DIVIDER_PX}px ${rightPx}px`,
        }}
      >
        <aside className={`sidebar${sidebarCollapsed ? " collapsed" : ""}`}>
          <div className="sidebar-top">
            {!sidebarCollapsed && (
              <span className="projeto-nome">
                <Dica texto={root ?? ""} bloco>
                  <span className="ui-corte">{rootName}</span>
                </Dica>
              </span>
            )}
            {!sidebarCollapsed && <BotaoIcone rotulo="Abrir pasta" icone={<FolderIcon open />} onClick={openFolder} />}
            <BotaoIcone
              rotulo={sidebarCollapsed ? "Abrir barra de arquivos" : "Minimizar barra de arquivos"}
              icone={<PainelIcon />}
              aria-expanded={!sidebarCollapsed}
              onClick={toggleSidebar}
            />
          </div>
          {sidebarCollapsed ? (
            // Igual à barra da direita: recolhida, sobram os ícones, e cada um já faz a sua ação.
            <div className="panel-rail">
              <BotaoIcone className="panel-rail-btn" rotulo="Arquivos" icone={<Icon name="editor" />} onClick={toggleSidebar} />
              <BotaoIcone
                className="panel-rail-btn"
                rotulo="Abrir pasta"
                dica={`Abrir pasta (aberta: ${rootName})`}
                icone={<FolderIcon open />}
                onClick={openFolder}
              />
            </div>
          ) : (
            <>
              <div className="files-pane">
                {root && (
                  <FileTree
                    root={root}
                    pastaGit={pastaGit ?? root}
                    version={treeVersion}
                    activePath={activePath}
                    onOpenFile={openFile}
                  />
                )}
              </div>
            </>
          )}
        </aside>

        <div
          className={`col-split${sidebarCollapsed ? " col-split-off" : ""}`}
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar coluna da esquerda"
          onPointerDown={startColDrag("left")}
        />

        <main className="editor-area">
          <div className="view-body">
            <div className={`view ${view === "editor" ? "" : "hidden"}`}>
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
            </div>

            <div className={`view ${view === "terminals" ? "" : "hidden"}`}>
              {terminais.superficie}
            </div>

            <div className={`view ${view === "graph" ? "" : "hidden"}`}>
              {root ? (
                <GrafoView
                  root={pastaGit ?? root}
                  // Só onde o do painel do Git não está à vista, para não repetir.
                  seletor={fullGraph || panelCollapsed || panelTab !== "git" ? seletorRepo : null}
                  ativo={view === "graph"}
                  onStatus={setStatus}
                  version={treeVersion}
                  full={fullGraph}
                  onToggleFull={() => setGraphFull((v) => !v)}
                />
              ) : (
                <div className="empty">
                  <p className="muted">Abra uma pasta para ver o grafo.</p>
                </div>
              )}
            </div>

            {view === "config" && (
              <div className="view">
                <Configuracoes secao={secao} onSecao={setSecao} onFechar={fecharConfig} root={root} version={treeVersion} onPerfis={recarregar} onImportou={() => setImportadas((n) => n + 1)} />
              </div>
            )}

            {root && (
              <>
                <div className={`view ${view === "kanban" ? "" : "hidden"}`}>
                  <Kanban
                    board={quadro}
                  />
                </div>
                <div className={`view ${view === "notas" ? "" : "hidden"}`}>
                  <Anotacoes version={treeVersion} importadas={importadas} onStatus={setStatus} />
                </div>
                <div className={`view ${view === "bots" ? "" : "hidden"}`}>
                  <Bots root={root} onNovaJanela={abrirJanelaDosBots} onStatus={setStatus} onTerminal={terminais.abrirBot} />
                </div>
              </>
            )}
          </div>

        </main>

        <div
          className={`col-split${panelCollapsed ? " col-split-off" : ""}`}
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar coluna da direita"
          onPointerDown={startColDrag("right")}
        />

        <SidePanel
          root={root}
          pastaGit={pastaGit}
          visivel={!fullGraph}
          seletor={seletorRepo}
          onMudou={() => setTreeVersion((v) => v + 1)}
          version={treeVersion}
          activeFile={active}
          // Pasta sem repositório: o erro cru do git não vai para a barra de baixo.
          onStatus={(msg) => setStatus(semGit(msg) ? "Nenhum repositório Git nesta pasta." : msg)}
          tab={panelTab}
          onTab={setPanelTab}
          recolhido={panelCollapsed}
          onRecolher={togglePanel}
          onAbrirAba={abrirAbaDoPainel}
        />
      </div>

      {palette && <CommandPalette onRun={runCommand} onClose={() => setPalette(false)} />}
      {modalNaoSalvo}

      <footer className="statusbar">
        <BotaoIcone
          className="statusbar-config"
          rotulo="Configurações"
          tamanho="p"
          icone={<Icon name="gear" size={14} />}
          ativo={view === "config"}
          onClick={() => (view === "config" ? fecharConfig() : abrirConfig())}
        />
        <div className="statusbar-text">
          <TextoCortavel texto={status} />
        </div>
        {active && view === "editor" && (
          <ProblemasDoArquivo contagem={contagem} onIr={() => editorRef.current && irParaProximo(editorRef.current)} />
        )}
        <BotaoAtualizar antes={() => liberarRef.current("janela")} onStatus={setStatus} />
        <UsageRing />
      </footer>

      {terminais.modal}
    </div>
  );
}
