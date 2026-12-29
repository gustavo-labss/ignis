import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import CodeMirror, { EditorView } from "@uiw/react-codemirror";
import { AbasArquivos } from "./AbasArquivos";
import { gravarArquivo, naoSalvos, type Aberto } from "./arquivosAbertos";
import { autocompletar, definirArquivosAbertos } from "./autocompletar";
import { isShortcut } from "./commands";
import { editorExtensions } from "./editorTheme";
import { useLinguagem } from "./languages";
import { useModalNaoSalvo } from "./ModalNaoSalvo";
import { MOD, toLf } from "./platform";
import { preferencias, usePreferencias } from "./preferencias";
import { ProblemasDoArquivo, extensaoProblemas, irParaProximo, useProblemas, verificar, type Contagem } from "./problemas";
import { useThemeState } from "./themes";
import { Botao, Icone } from "./ui";

/** Os arquivos abertos numa janela, com o que ainda não foi salvo. */
export type Abertos = { arquivos: Aberto[]; ativo: string | null };

type Opcoes = {
  /** Pasta aberta. */
  root: string | null;
  onStatus: (msg: string) => void;
  onNovaJanela?: () => void;
};

/** O editor de uma janela: abas, texto, salvar e o cuidado com o que não foi salvo. */
export function useEditor({ root, onStatus, onNovaJanela }: Opcoes) {
  const [files, setFiles] = useState<Aberto[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const theme = useThemeState();
  const editorExt = useMemo(() => editorExtensions(theme.colors), [theme]);
  const prefs = usePreferencias();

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

  // Perguntas sobre edições não salvas (trocar de pasta, fechar e conflito com o disco).
  const { perguntar, modal } = useModalNaoSalvo(root);

  const abrir = async (path: string) => {
    if (filesRef.current.some((f) => f.path === path)) {
      setActivePath(path);
      return;
    }
    try {
      const disco = await invoke<string>("read_file", { path });
      const content = toLf(disco);
      const name = path.split("/").pop() ?? path;
      setFiles((prev) => (prev.some((f) => f.path === path) ? prev : [...prev, { path, name, content, saved: content, disco }]));
      setActivePath(path);
      onStatus(`Aberto: ${name}`);
    } catch (e) {
      onStatus(String(e));
    }
  };

  /** Recebe os arquivos de outra janela, como estavam nela. */
  const receber = useCallback(({ arquivos, ativo }: Abertos) => {
    setFiles((prev) => [...prev.filter((f) => !arquivos.some((a) => a.path === f.path)), ...arquivos]);
    setActivePath((a) => ativo ?? a);
  }, []);
  /** Entrega os arquivos abertos e fica sem nenhum. */
  const entregar = useCallback((): Abertos => {
    const tudo = { arquivos: filesRef.current, ativo: activeRef.current };
    setFiles([]);
    setActivePath(null);
    return tudo;
  }, []);
  const fecharTudo = useCallback(() => void entregar(), [entregar]);
  const temPendentes = () => naoSalvos(filesRef.current).length > 0;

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
        onStatus(`Salvo: ${file.name}`);
        if (preferencias().editorVerificar) verificar(path);
        return true;
      }
      if (result.tipo === "disco") {
        const disco = result.conteudo;
        if (disco === null) removeTab(path);
        else setFiles((prev) => prev.map((f) => (f.path === path ? { ...f, content: toLf(disco), saved: toLf(disco), disco } : f)));
        onStatus(`Ficou a versão do disco: ${file.name}`);
        return true;
      }
      onStatus(result.tipo === "erro" ? `Não salvei ${file.name}: ${result.mensagem}` : `${file.name} não foi salvo.`);
      return false;
    },
    [perguntar, removeTab, onStatus],
  );
  const salvarAtivo = useCallback(() => {
    if (activeRef.current) void saveFile(activeRef.current);
  }, [saveFile]);

  // Antes de trocar de pasta ou fechar a janela: salvar, descartar ou cancelar. false = parar.
  const liberar = async (motivo: "trocar" | "janela") => {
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

  // Cmd+S salva o arquivo aberto.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isShortcut(e, "save")) return;
      e.preventDefault();
      salvarAtivo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [salvarAtivo]);

  /** Relê do disco as abas que não têm edição pendente. Sem `so`, todas. */
  const reler = useCallback(async (so?: string[]) => {
    for (const file of filesRef.current) {
      if ((so && !so.includes(file.path)) || file.content !== file.saved) continue;
      // Arquivo removido ou que não é mais texto: a aba fica como está.
      const disco = await invoke<string>("read_file", { path: file.path }).catch(() => null);
      if (disco === null || disco === file.disco) continue;
      const texto = toLf(disco);
      setFiles((prev) => prev.map((f) => (f.path === file.path && f.content === file.saved ? { ...f, content: texto, saved: texto, disco } : f)));
    }
  }, []);
  // Quando algo muda no disco (você ou um agente), recarrega as abas abertas.
  useEffect(() => {
    const unlisten = listen<string[]>("fs-changed", (e) => void reler(e.payload));
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [reler]);

  const superficie = (
    <>
      {files.length > 0 && <AbasArquivos abas={files} ativa={activePath} onAtivar={setActivePath} onFechar={closeFile} onNovaJanela={onNovaJanela} />}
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
          {onNovaJanela && !files.length && (
            <Botao tamanho="p" icone={<Icone nome="abrir-externo" />} onClick={onNovaJanela}>
              Abrir em outra janela
            </Botao>
          )}
        </div>
      )}
    </>
  );
  const problemas = active && <ProblemasDoArquivo contagem={contagem} onIr={() => editorRef.current && irParaProximo(editorRef.current)} />;

  return { ativo: active, abrir, receber, entregar, fecharTudo, temPendentes, reler, liberar, salvarAtivo, superficie, problemas, modal };
}
