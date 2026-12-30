import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ask } from "@tauri-apps/plugin-dialog";
import { SHELL_MODEL, effortName, isShell, modelName } from "./claudeOptions";
import { isShortcut } from "./commands";
import { rostoDoBot, rostoDoTerminal } from "./rosto";
import type { Recado } from "./JanelaTerminais";
import { suporRascunho } from "./contexto";
import { useJanelaAberta } from "./janelas";
import { lembrar, type Combinacao } from "./recentes";
import { montarSistema, prepararBot, sessaoDe, type Bot } from "./robos";
import { TerminalChooser, descrever } from "./TerminalChooser";
import { TerminalSurface, telaDe, type TermInfo } from "./Terminals";
import { forgetTerm, ultimaSaidaDe } from "./terminalBus";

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
  /** Fechou o último terminal (ou cancelou as perguntas sem ter nenhum). */
  onVazio?: () => void;
  /** Fecha a lista de comandos; devolve true se ela estava aberta. */
  fecharComandos?: () => boolean;
};

/** Digita o comando assim que o shell mostra alguma coisa (ou depois de um tempo, se ele não mostrar nada). */
async function digitar(id: string, comando: string) {
  const limite = Date.now() + 4000;
  while (!ultimaSaidaDe(id) && Date.now() < limite) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => setTimeout(r, 300));
  await invoke("term_write", { id, data: `${comando}\r` });
}

/** Terminais de uma janela: abrir, reabrir, fechar e as telas deles. */
export function useTerminais({ root, onStatus, naJanela = false, onMostrar, onVazio, fecharComandos }: Opcoes) {
  const [terms, setTerms] = useState<TermInfo[]>([]);
  const [activeTermId, setActiveTermId] = useState<string | null>(null);
  // Perguntas do terminal novo na tela.
  const [asking, setAsking] = useState(false);
  // Os terminais estão na janela deles (só interessa à principal).
  const emOutraJanela = useJanelaAberta("term-window") && !naJanela;
  const vazioRef = useRef(onVazio);
  vazioRef.current = onVazio;
  const mostrarRef = useRef(onMostrar);
  mostrarRef.current = onMostrar;
  const fecharComandosRef = useRef(fecharComandos);
  fecharComandosRef.current = fecharComandos;

  // ----- Terminais -----

  const openTerminal = useCallback(async (c: Combinacao) => {
    const id = makeTermId();
    const { model, effort, comando } = c;
    const pasta = c.pasta ? `${root}/${c.pasta}` : (root ?? "");
    try {
      await invoke("term_open", { id, model, effort, cwd: pasta });
      lembrar(c);
      setTerms((prev) => [...prev, { id, model, effort, comando, ended: false, rosto: rostoDoTerminal(id, comando ? "comando" : isShell(model) ? "shell" : "claude"), pasta }]);
      // A aba nova vira a ativa e o TerminalPane pega o foco ao montar.
      setActiveTermId(id);
      mostrarRef.current?.();
      onStatus(`Aberto: ${descrever(c)}.`);
      if (comando) await digitar(id, comando);
    } catch (e) {
      onStatus(String(e));
    }
  }, [root, onStatus]);

  /** Abre um bot num terminal, continuando a última conversa dele se houver. */
  const abrirBot = useCallback(async (b: Bot) => {
    if (emOutraJanela) {
      try {
        await invoke("term_window_open", { message: { tipo: "bot", bot: b } satisfies Recado });
      } catch (e) {
        onStatus(`Não abri a janela de terminais: ${e}`);
      }
      return;
    }
    const id = makeTermId();
    const { modelo: model, esforco: effort, nome } = b.config;
    const pasta = b.config.pasta || (root ?? "");
    const sessao = sessaoDe(b);
    try {
      await prepararBot(b.id);
      const [pastaDosBots] = await invoke<[string, unknown]>("bots_list");
      await invoke("bot_write", { id: b.id, file: "sistema.md", text: await montarSistema(b, "terminal", pastaDosBots) });
      await invoke("term_open", { id, model, effort, cwd: pasta, bot: { id: b.id, sessao } });
      setTerms((prev) => [...prev, { id, model, effort, ended: false, rosto: rostoDoBot(b.config), pasta, bot: { id: b.id, nome, sessao } }]);
      setActiveTermId(id);
      mostrarRef.current?.();
      onStatus(`${nome} aberto no terminal.`);
    } catch (e) {
      onStatus(String(e));
    }
  }, [root, emOutraJanela, onStatus]);

  const perguntar = useCallback(() => setAsking(true), []);

  const termsRef = useRef(terms);
  termsRef.current = terms;

  /** Leva os terminais para a janela só deles. Com `comPergunta`, ela já abre perguntando pelo novo. */
  const levarParaJanela = useCallback(async (comPergunta = true) => {
    const levados = termsRef.current.filter((t) => !t.reabrindo);
    const recados: Recado[] = [];
    if (levados.length) recados.push({ tipo: "receber", terms: levados });
    if (comPergunta) recados.push({ tipo: "perguntar" });
    try {
      // Sem recado, a chamada só traz a janela para a frente.
      for (const message of recados.length ? recados : [{ tipo: "receber", terms: [] }]) await invoke("term_window_open", { message });
      setTerms((prev) => prev.filter((t) => !levados.some((l) => l.id === t.id)));
      setActiveTermId(null);
    } catch (e) {
      onStatus(`Não abri a janela de terminais: ${e}`);
    }
  }, [onStatus]);

  // Todo terminal novo pergunta modelo, esforço e pasta, na janela em que os terminais estão.
  const novoTerminal = useCallback(() => {
    if (!root) return;
    if (emOutraJanela) levarParaJanela();
    else perguntar();
  }, [root, emOutraJanela, levarParaJanela, perguntar]);

  // Atalho: Ctrl+` (o mesmo de VS Code) abre um terminal novo na frente.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isShortcut(e, "newTerminal")) {
        e.preventDefault();
        // Com os Comandos abertos, eles fecham. Com outra janela aberta, o atalho espera:
        // o terminal não deve pegar o foco atrás dela.
        if (!fecharComandosRef.current?.() && document.querySelector('[aria-modal="true"]')) return;
        novoTerminal();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [novoTerminal]);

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
    if (!rest.length) vazioRef.current?.();
  };

  // Fecha o terminal e abre outro com a configuração nova, no mesmo lugar da lista.
  const reopenTerminal = async (term: TermInfo, model: string, effort: string) => {
    const newId = makeTermId();
    await invoke("term_close", { id: term.id }).catch(() => {});
    forgetTerm(term.id);
    // A pasta que era dele, se ainda faz parte da que está aberta.
    const pasta = term.bot ? term.pasta : root && term.pasta.startsWith(`${root}/`) ? term.pasta : (root ?? term.pasta);
    try {
      await invoke("term_open", { id: newId, model, effort, cwd: pasta, bot: term.bot && { id: term.bot.id, sessao: term.bot.sessao } });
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
          ? { ...t, id: newId, model, effort, ended: false, erro: undefined, reabrindo: false, pasta }
          : t,
      ),
    );
    setActiveTermId((cur) => (cur === term.id ? newId : cur));
    if (term.comando) digitar(newId, term.comando).catch(() => {});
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
          `Trocar o esforço para ${effortName(effort)} reabre este terminal${root && term.pasta !== root && !term.pasta.startsWith(`${root}/`) ? " na pasta aberta agora" : ""}. A conversa atual será perdida. Continuar?`,
          { title: "IGNIS", kind: "warning" },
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
    for (const n of novos) suporRascunho(n.id);
    setTerms((prev) => [...prev, ...novos.filter((n) => !prev.some((t) => t.id === n.id))]);
    setActiveTermId((cur) => cur ?? novos[0].id);
  }, []);

  // Terminais que os agentes abrem, leem e fecham com `ignis term`. O app avisa só a janela
  // em que os terminais estão, por isso cada uma escuta com o próprio nome.
  useEffect(() => {
    const aqui = { target: naJanela ? "terminais" : "main" };
    const ouvindo = [
      listen<Pick<TermInfo, "id" | "model" | "effort" | "pasta" | "nome">>(
        "term-agente-abriu",
        (e) => {
          // Não troca a aba nem a visão: a pessoa pode estar digitando em outro lugar.
          receber([{ ...e.payload, nome: e.payload.nome ?? undefined, ended: false, rosto: rostoDoTerminal(e.payload.id, isShell(e.payload.model) ? "shell" : "claude") }]);
          onStatus("Um agente abriu um terminal.");
        },
        aqui,
      ),
      listen<string>(
        "term-agente-fechou",
        (e) => {
          forgetTerm(e.payload);
          setTerms((prev) => prev.filter((t) => t.id !== e.payload));
          setActiveTermId((cur) => (cur === e.payload ? null : cur));
        },
        aqui,
      ),
      listen<{ pedido: number; id: string; linhas: number }>(
        "term-ler",
        (e) => {
          const texto = telaDe(e.payload.id, e.payload.linhas);
          if (texto !== null) invoke("agente_tela", { pedido: e.payload.pedido, texto }).catch(() => {});
        },
        aqui,
      ),
    ];
    return () => {
      ouvindo.forEach((o) => o.then((fn) => fn()));
    };
  }, [naJanela, receber, onStatus]);

  const superficie = (
    <TerminalSurface
      sessions={terms}
      activeId={activeTermId}
      onSelect={setActiveTermId}
      onAdd={novoTerminal}
      onNovaJanela={naJanela ? undefined : () => levarParaJanela()}
      onClose={closeTerminal}
      onChangeModel={changeModel}
      onChangeEffort={changeEffort}
      onOpenSimples={() => openTerminal({ model: SHELL_MODEL, effort: "", pasta: "" })}
      onReopen={reopenEnded}
      onStatus={onStatus}
      pastaAtual={root}
    />
  );
  const modal = asking && (
    <TerminalChooser
      onCancel={() => {
        setAsking(false);
        if (!terms.length) onVazio?.();
      }}
      onDone={(c) => {
        setAsking(false);
        openTerminal(c);
      }}
    />
  );

  return { terms, abrirBot, perguntar, novoTerminal, levarParaJanela, emOutraJanela, receber, superficie, modal };
}
