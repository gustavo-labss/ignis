import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ask } from "@tauri-apps/plugin-dialog";
import { SHELL_MODEL, effortName, isShell, loadChoice, modelName, saveChoice } from "./claudeOptions";
import { isShortcut } from "./commands";
import { formaPadrao } from "./Mascote";
import type { AskMode } from "./RodapeAjustes";
import { TerminalChooser } from "./TerminalChooser";
import { TerminalLauncher, TerminalSurface, type Onde, type TermInfo } from "./Terminals";
import { forgetTerm } from "./terminalBus";

const ASK_MODE_KEY = "minicode.askMode";
// Padrão: perguntas no terminal. Só vira "tela" se o usuário escolher isso em Ajustes.
const readAskMode = (): AskMode => (localStorage.getItem(ASK_MODE_KEY) === "tela" ? "tela" : "terminal");

/** Onde o "+" abre: a última escolha feita ao criar um terminal. */
const ONDE_KEY = "icarus.termOnde";
const lerOnde = (): Onde => (localStorage.getItem(ONDE_KEY) === "janela" ? "janela" : "aqui");

/** Aviso com os terminais que voltam para a janela principal quando a de terminais fecha. */
export const EVENTO_DEVOLVIDOS = "terminais-devolvidos";

// Id único de terminal (letras e números, aceito pelo backend).
const makeTermId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

type Opcoes = {
  /** Pasta aberta. */
  root: string | null;
  onStatus: (msg: string) => void;
  /** Esta é a janela só de terminais: tudo abre nela mesma. */
  naJanela?: boolean;
  /** Traz a área de terminais para a frente. */
  onMostrar?: () => void;
  /** Fecha a lista de comandos; devolve true se ela estava aberta. */
  fecharComandos?: () => boolean;
};

/** Terminais de uma janela: abrir, reabrir, fechar e as telas deles. */
export function useTerminais({ root, onStatus, naJanela = false, onMostrar, fecharComandos }: Opcoes) {
  const [terms, setTerms] = useState<TermInfo[]>([]);
  const [activeTermId, setActiveTermId] = useState<string | null>(null);
  // Perguntas de modelo e esforço abertas (sem escolha salva, ou quando o usuário pede outra).
  // O valor diz se o terminal que sair delas vem para a frente.
  const [asking, setAsking] = useState<"frente" | "fundo" | null>(null);
  const [askMode, setAskMode] = useState<AskMode>(readAskMode);
  const mostrarRef = useRef(onMostrar);
  mostrarRef.current = onMostrar;
  const fecharComandosRef = useRef(fecharComandos);
  fecharComandosRef.current = fecharComandos;

  // ----- Terminais -----

  // Abre um terminal ao lado do editor, com o modelo e o esforço dados.
  const openTerminal = useCallback(async (model: string, effort: string, naFrente = false, onde: Onde = "aqui") => {
    if (onde === "janela") {
      try {
        await invoke("term_window_open", { model, effort });
        onStatus("Terminal aberto na janela de terminais.");
      } catch (e) {
        onStatus(`Não abri a janela de terminais: ${e}`);
      }
      return;
    }
    const id = makeTermId();
    const forma = formaPadrao(isShell(model) ? "shell" : "claude");
    try {
      await invoke("term_open", { id, model, effort });
      setTerms((prev) => [...prev, { id, model, effort, ended: false, forma, pasta: root ?? "" }]);
      // Na frente, a aba nova vira a ativa e o TerminalPane pega o foco ao montar.
      // Sem isso (só no "+" das abas), ela entra ao lado e só vira ativa se não houver outra.
      setActiveTermId((cur) => (naFrente ? id : (cur ?? id)));
      mostrarRef.current?.();
      onStatus(
        isShell(model) ? "Terminal simples aberto." : `Terminal aberto com Claude ${modelName(model)} · ${effortName(effort)}.`,
      );
    } catch (e) {
      onStatus(String(e));
    }
  }, [root, onStatus]);

  // Usa a escolha salva. Sem escolha salva, pergunta antes de abrir.
  const abrirComEscolha = useCallback(
    (naFrente: boolean) => {
      if (!root) return;
      const choice = loadChoice();
      const onde = naJanela ? "aqui" : lerOnde();
      if (choice) openTerminal(choice.model, choice.effort, naFrente, onde);
      else setAsking(naFrente ? "frente" : "fundo");
    },
    [root, openTerminal, naJanela],
  );
  // "+" das abas, dentro de Terminais. Sem argumentos: são usadas direto como onClick.
  const requestTerminal = useCallback(() => abrirComEscolha(false), [abrirComEscolha]);
  // Ctrl+`, "+" da barra lateral e "Novo terminal" dos Comandos.
  const novoTerminalNaFrente = useCallback(() => abrirComEscolha(true), [abrirComEscolha]);

  // Pergunta de novo (comando "Novo terminal com outra escolha..." e tela Terminais vazia).
  // O terminal que sair daqui vem para a frente.
  const askNewChoice = useCallback(() => {
    if (root) setAsking("frente");
  }, [root]);

  // Resposta das perguntas: guarda a escolha e abre o terminal.
  const confirmChoice = useCallback(
    (model: string, effort: string, onde: Onde) => {
      saveChoice({ model, effort });
      if (!naJanela) localStorage.setItem(ONDE_KEY, onde);
      setAsking(null);
      openTerminal(model, effort, asking === "frente", naJanela ? "aqui" : onde);
    },
    [openTerminal, asking, naJanela],
  );

  const chooseMode = (mode: AskMode) => {
    localStorage.setItem(ASK_MODE_KEY, mode);
    setAskMode(mode);
  };

  // Atalho: Ctrl+` (o mesmo de VS Code) abre um terminal novo na frente.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isShortcut(e, "newTerminal")) {
        e.preventDefault();
        // Com os Comandos abertos, eles fecham. Com outra janela aberta, o atalho espera:
        // o terminal não deve pegar o foco atrás dela.
        if (!fecharComandosRef.current?.() && document.querySelector('[aria-modal="true"]')) return;
        novoTerminalNaFrente();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [novoTerminalNaFrente]);

  // Terminais sendo reabertos. A trava vale na hora (o estado só chega na próxima renderização)
  // e impede dois processos para a mesma aba.
  const reabrindoRef = useRef(new Set<string>());
  // Abas fechadas enquanto reabriam: o processo novo precisa ser fechado junto.
  const fechadosRef = useRef(new Set<string>());

  const marcarTerm = (id: string, dados: Partial<TermInfo>) =>
    setTerms((prev) => prev.map((t) => (t.id === id ? { ...t, ...dados } : t)));

  const comTrava = async (id: string, tarefa: () => Promise<void>) => {
    if (reabrindoRef.current.has(id)) return;
    reabrindoRef.current.add(id);
    marcarTerm(id, { reabrindo: true });
    try {
      await tarefa();
    } finally {
      reabrindoRef.current.delete(id);
      fechadosRef.current.delete(id);
      marcarTerm(id, { reabrindo: false });
    }
  };

  // Fecha a sessão e tira da lista. Se era a ativa, a última que sobrou vira a ativa.
  const closeTerminal = async (id: string) => {
    if (reabrindoRef.current.has(id)) fechadosRef.current.add(id);
    await invoke("term_close", { id }).catch(() => {});
    forgetTerm(id);
    const rest = terms.filter((t) => t.id !== id);
    setTerms((prev) => prev.filter((t) => t.id !== id));
    setActiveTermId((cur) => (cur === id ? rest[rest.length - 1]?.id ?? null : cur));
  };

  // Fecha o terminal e abre outro com a configuração nova, no mesmo lugar da lista.
  const reopenTerminal = async (term: TermInfo, model: string, effort: string) => {
    const newId = makeTermId();
    await invoke("term_close", { id: term.id }).catch(() => {});
    forgetTerm(term.id);
    try {
      await invoke("term_open", { id: newId, model, effort });
    } catch (e) {
      // A aba fica, como encerrada, para reabrir de novo ou fechar. O processo antigo já foi fechado.
      onStatus(String(e));
      marcarTerm(term.id, { ended: true, erro: String(e) });
      return;
    }
    if (fechadosRef.current.has(term.id)) {
      await invoke("term_close", { id: newId }).catch(() => {});
      forgetTerm(newId);
      return;
    }
    setTerms((prev) =>
      prev.map((t) =>
        t.id === term.id
          ? { ...t, id: newId, model, effort, ended: false, erro: undefined, reabrindo: false, pasta: root ?? t.pasta }
          : t,
      ),
    );
    setActiveTermId((cur) => (cur === term.id ? newId : cur));
    onStatus(
      isShell(model) ? "Terminal simples reaberto." : `Terminal reaberto com Claude ${modelName(model)} · ${effortName(effort)}.`,
    );
  };

  // Troca o modelo. Com a sessão aberta, envia "/model <id>": a conversa continua.
  const changeModel = async (id: string, model: string) => {
    const term = terms.find((t) => t.id === id);
    if (!term || term.model === model) return;
    if (term.ended) return comTrava(id, () => reopenTerminal(term, model, term.effort));
    try {
      await invoke("term_write", { id, data: `/model ${model}\r` });
      setTerms((prev) => prev.map((t) => (t.id === id ? { ...t, model } : t)));
      onStatus(`Modelo trocado para ${modelName(model)}.`);
    } catch (e) {
      onStatus(String(e));
    }
  };

  // Troca o esforço. Esta versão do Claude Code não tem comando de barra confirmado para isso,
  // então o terminal é reaberto com --effort. A conversa atual se perde: pede confirmação.
  const changeEffort = async (id: string, effort: string) => {
    const term = terms.find((t) => t.id === id);
    if (!term || term.effort === effort) return;
    await comTrava(id, async () => {
      if (!term.ended) {
        const sure = await ask(
          `Trocar o esforço para ${effortName(effort)} reabre este terminal${term.pasta !== root ? " na pasta aberta agora" : ""}. A conversa atual será perdida. Continuar?`,
          { title: "Icarus", kind: "warning" },
        );
        if (!sure) return;
      }
      await reopenTerminal(term, term.model, effort);
    });
  };

  // Terminal encerrado: abre de novo, com o mesmo modelo e esforço, no mesmo lugar.
  const reopenEnded = (id: string) => {
    const term = terms.find((t) => t.id === id);
    if (term?.ended) comTrava(id, () => reopenTerminal(term, term.model, term.effort));
  };

  // Marca o terminal como encerrado quando o processo do Claude Code termina.
  useEffect(() => {
    const unlisten = listen<string>("term-exit", (e) => {
      setTerms((prev) => prev.map((t) => (t.id === e.payload ? { ...t, ended: true } : t)));
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  /** Recebe terminais que já estão rodando, vindos de outra janela. */
  const receber = useCallback((novos: TermInfo[]) => {
    if (!novos.length) return;
    setTerms((prev) => [...prev, ...novos.filter((n) => !prev.some((t) => t.id === n.id))]);
    setActiveTermId((cur) => cur ?? novos[0].id);
  }, []);

  // Abre um terminal na janela só de terminais, com a escolha salva (ou perguntando antes).
  const novoEmOutraJanela = useCallback(() => {
    const choice = loadChoice();
    if (choice) return void openTerminal(choice.model, choice.effort, true, "janela");
    localStorage.setItem(ONDE_KEY, "janela");
    setAsking("frente");
  }, [openTerminal]);

  const superficie = (
    <TerminalSurface
      sessions={terms}
      activeId={activeTermId}
      onSelect={setActiveTermId}
      onAdd={requestTerminal}
      onNovaJanela={naJanela ? undefined : novoEmOutraJanela}
      onClose={closeTerminal}
      onChangeModel={changeModel}
      onChangeEffort={changeEffort}
      onNovoComEscolha={askNewChoice}
      onOpenSimples={() => openTerminal(SHELL_MODEL, "", true)}
      onReopen={reopenEnded}
      pastaAtual={root}
    />
  );
  const perguntas = asking && {
    onCancel: () => setAsking(null),
    onDone: confirmChoice,
    ondeInicial: naJanela ? null : lerOnde(),
  };
  const modal =
    perguntas && (askMode === "tela" ? <TerminalLauncher {...perguntas} /> : <TerminalChooser {...perguntas} />);

  return { terms, openTerminal, novoTerminalNaFrente, novoEmOutraJanela, askNewChoice, askMode, chooseMode, receber, superficie, modal };
}
