// Uma tela do menu na janela dela. A pasta aberta, os bots e a conta continuam na principal; aqui só há a tela.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { emit, emitTo } from "@tauri-apps/api/event";
import { Anotacoes } from "./Anotacoes";
import { esquecerSimbolos } from "./autocompletar";
import { contarAsJanelas, useDadosDeFora, useLiberar } from "./entreJanelas";
import { TelaGit } from "./git/TelaGit";
import { soltarTela, telaDaqui, useAoFechar, useEvento, usePastaAberta, useRecados, type TelaSolta } from "./janelas";
import { Kanban, useKanban } from "./Kanban";
import { ultimoNome } from "./platform";
import { esquecerProblemas } from "./problemas";
import { PilhaDeAvisos } from "./PilhaDeAvisos";
import { ligarVizinhos } from "./quadros/loja";
import { Quadros } from "./quadros/Quadros";
import { RepoSelect, useRepositorios } from "./Repos";
import { carregarBots } from "./robos";
import { acompanharJanelas, esperarPrincipal, gravarPendencias } from "./sincronia";
import { TextoCortavel } from "./ui";
import { useEditor, type Abertos } from "./useEditor";
import { Pendencias } from "./vigia/PendenciasNaTela";
import "./App.css";
import "./Quadros.css";

/** Os arquivos da janela do editor voltam para a principal quando ela fecha. */
export const EVENTO_ARQUIVOS_DEVOLVIDOS = "arquivos-devolvidos";
/** O arquivo que está na frente na janela do editor, para a árvore e o painel do Claude. */
export const EVENTO_ARQUIVO_ATIVO = "arquivo-ativo";
/** Pede que a principal mostre um bot, na aba de quem pediu: conversa para responder, configurar para ajustar. */
export const EVENTO_MOSTRAR_BOT = "mostrar-bot";
export type PedidoDeBot = { id: string; aba: "conversa" | "configurar" };
/** O que a principal manda para a janela do editor. */
export type RecadoDoEditor = { tipo: "abrir"; path: string } | ({ tipo: "receber" } & Abertos);
export type ArquivoAtivo = { path: string; name: string; content: string };

type Miolo = { root: string; onStatus: (msg: string) => void; /** O canto direito da barra de baixo. */ rodape: HTMLElement | null };

/** Antes de fechar, e quando a principal pede, grava o que ainda esperava. */
function useGravarAntes() {
  useLiberar((motivo) => (motivo === "esperar" ? esperarPrincipal() : gravarPendencias()).then(() => true));
  useAoFechar(gravarPendencias);
}

function TelaEditor({ root, onStatus, rodape }: Miolo) {
  const editor = useEditor({ root, onStatus });
  useRecados<RecadoDoEditor>((r) => (r.tipo === "abrir" ? editor.abrir(r.path) : editor.receber(r)));
  // Outra pasta: o que estava aberto era da anterior. A principal já perguntou pelo que não foi salvo.
  const antes = useRef(root);
  const { fecharTudo, ativo, problemas } = editor;
  useEffect(() => {
    if (antes.current === root) return;
    antes.current = root;
    esquecerSimbolos();
    esquecerProblemas();
    fecharTudo();
  }, [root, fecharTudo]);
  useLiberar(async (motivo) => {
    if (motivo !== "trocar" && motivo !== "janela") return true;
    // A pergunta aparece nesta janela, então ela vem para a frente.
    if (editor.temPendentes()) await soltarTela("editor");
    return editor.liberar(motivo);
  });
  // Fechar esta janela não fecha os arquivos: eles voltam para a principal, com o que não foi salvo.
  useAoFechar(async () => {
    const abertos = editor.entregar();
    try {
      await emitTo("main", EVENTO_ARQUIVOS_DEVOLVIDOS, abertos);
    } catch (e) {
      editor.receber(abertos);
      onStatus(`Não consegui devolver os arquivos: ${e}`);
      return false;
    }
  });
  useEffect(() => {
    const t = window.setTimeout(() => void emit(EVENTO_ARQUIVO_ATIVO, ativo && ({ path: ativo.path, name: ativo.name, content: ativo.content } satisfies ArquivoAtivo)), 300);
    return () => window.clearTimeout(t);
  }, [ativo]);
  return (
    <>
      {editor.superficie}
      {editor.modal}
      {rodape && createPortal(problemas, rodape)}
    </>
  );
}

function TelaGrafo({ root, onStatus }: Miolo) {
  const [versao, setVersao] = useState(0);
  const mudou = () => setVersao((v) => v + 1);
  useEvento("fs-changed", mudou);
  useDadosDeFora((assunto) => assunto === "git" && mudou());
  const { repos, repo, setRepo } = useRepositorios(root);
  return (
    <TelaGit
      root={repo ?? root}
      seletor={repo && repos.length > 1 ? <RepoSelect root={root} repos={repos} valor={repo} onMudar={setRepo} onStatus={onStatus} /> : null}
      ativo
      onStatus={onStatus}
      version={versao}
      onMudou={() => {
        mudou();
        contarAsJanelas("git");
      }}
    />
  );
}

function TelaKanban({ root, onStatus }: Miolo) {
  return <Kanban board={useKanban(ultimoNome(root), 0, onStatus)} />;
}

function TelaNotas({ onStatus }: Miolo) {
  return <Anotacoes version={0} importadas={0} onStatus={onStatus} />;
}

function TelaQuadros({ onStatus, rodape }: Miolo) {
  useEffect(() => ligarVizinhos({ onStatus, novaTarefa: () => false, onAnotou: () => {} }), [onStatus]);
  // Com os bots já aqui, a visão de todas as automações abre enquadrada em todas. Se demorarem, abre sem eles.
  const [comBots, setComBots] = useState(false);
  useEffect(() => {
    const demora = window.setTimeout(() => setComBots(true), 1500);
    carregarBots().catch((e) => onStatus(String(e))).finally(() => setComBots(true));
    return () => window.clearTimeout(demora);
  }, [onStatus]);
  if (!comBots) return null;
  const mostrarBot = (id: string, aba: PedidoDeBot["aba"]) => void emitTo("main", EVENTO_MOSTRAR_BOT, { id, aba } satisfies PedidoDeBot);
  return (
    <>
      {/* No quadro o bot é a automação do card: abre onde se ajusta. Nas pendências é a conversa que você responde. */}
      <Quadros onStatus={onStatus} onAbrirBot={(id) => mostrarBot(id, "configurar")} telaCheia={false} />
      <PilhaDeAvisos />
      {/* Sem a lista aqui, "Responder", "Ver" e "e mais N" dos cartões não teriam quem os atendesse. */}
      {rodape && createPortal(<Pendencias onStatus={onStatus} onAbrirBot={(id) => mostrarBot(id, "conversa")} />, rodape)}
    </>
  );
}

const TELAS: Record<TelaSolta, (p: Miolo) => ReactNode> = { editor: TelaEditor, graph: TelaGrafo, kanban: TelaKanban, notas: TelaNotas, quadros: TelaQuadros };

/** As que guardam sozinhas o que se escreve nelas. O editor tem as próprias perguntas. */
function QueGuarda({ children }: { children: ReactNode }) {
  useGravarAntes();
  return children;
}

export function JanelaDeTela() {
  const [status, setStatus] = useState("");
  const [rodape, setRodape] = useState<HTMLElement | null>(null);
  const root = usePastaAberta(setStatus);
  const tela = telaDaqui()!;
  const Tela = TELAS[tela];
  useEffect(acompanharJanelas, []);
  const conteudo = root && <Tela root={root} onStatus={setStatus} rodape={rodape} />;
  return (
    <div className="janela-terminais janela-tela">
      <div className="pagina">
        <div className="view-body">
          <div className="view">{tela === "editor" ? conteudo : <QueGuarda>{conteudo}</QueGuarda>}</div>
        </div>
      </div>
      <footer className="statusbar">
        <div className="statusbar-lado">
          <div className="statusbar-text">
            <TextoCortavel texto={status || root || ""} />
          </div>
        </div>
        <span />
        <div className="statusbar-lado statusbar-fim" ref={setRodape} />
      </footer>
    </div>
  );
}
