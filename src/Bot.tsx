import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { KINDS, extractSuggestions } from "./board";
import type { NewCard } from "./board";
import { DEFAULT_MODEL, MODELS } from "./claudeOptions";
import { Botao, Campo } from "./ui";

type Message = { from: "you" | "bot" | "error"; text: string; cards?: NewCard[]; added?: boolean };
type Reply = { text: string; session: string | null };

type Props = {
  /** Pergunta vinda de outra tela (ex.: um cartão do kanban). */
  draft: { text: string; n: number } | null;
  onAddCards: (cards: NewCard[]) => boolean;
  onStatus: (msg: string) => void;
};

const RULES = `Você é o bot do projeto aberto no Icarus, um editor de código. Responda em português, de forma direta.
Você só pode ler arquivos; não consegue editar nem rodar comandos.
O quadro de tarefas do projeto está em .icarus/kanban.json e as dailies em .icarus/daily/AAAA-MM-DD.md; leia quando a pergunta for sobre tarefas ou sobre o dia.
Se o usuário pedir para criar tarefas, termine com um bloco assim, que o editor transforma em botão:
\`\`\`kanban
[{"title": "...", "description": "...", "kind": "${KINDS.map((k) => k.id).join("|")}"}]
\`\`\`

Pergunta do usuário:
`;

const MODEL_KEY = "minicode.botModel";
const savedModel = () => {
  const id = localStorage.getItem(MODEL_KEY);
  return MODELS.some((m) => m.id === id) ? (id as string) : DEFAULT_MODEL;
};

export function Bot({ draft, onAddCards, onStatus }: Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [model, setModel] = useState(savedModel);
  const [busy, setBusy] = useState(false);
  const session = useRef<string | null>(null);
  const stopped = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!draft) return;
    setInput(draft.text);
    inputRef.current?.focus();
  }, [draft]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, busy]);

  // Ao trocar de projeto a tela é refeita; a resposta em andamento não serve mais.
  useEffect(
    () => () => {
      invoke("bot_cancel").catch(() => {});
    },
    [],
  );

  const send = async () => {
    const question = input.trim();
    if (!question || busy) return;
    setInput("");
    setBusy(true);
    stopped.current = false;
    setMessages((prev) => [...prev, { from: "you", text: question }]);
    try {
      const reply = await invoke<Reply>("bot_ask", {
        prompt: session.current ? question : RULES + question,
        model,
        session: session.current,
      });
      session.current = reply.session;
      const { body, cards } = extractSuggestions(reply.text);
      setMessages((prev) => [...prev, { from: "bot", text: body, cards }]);
    } catch (e) {
      setMessages((prev) => [
        ...prev,
        { from: "error", text: stopped.current ? "Resposta interrompida." : String(e) },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const stop = () => {
    stopped.current = true;
    invoke("bot_cancel").catch((e) => onStatus(String(e)));
  };

  const addCards = (index: number, cards: NewCard[]) => {
    if (!onAddCards(cards)) {
      onStatus("O kanban não está disponível. Abra a aba Kanban para ver o motivo.");
      return;
    }
    setMessages((prev) => prev.map((m, i) => (i === index ? { ...m, added: true } : m)));
  };

  return (
    <div className="bot">
      <div className="bot-log" aria-live="polite">
        {messages.length === 0 && (
          <div className="empty">
            <p>Pergunte sobre o código, o kanban ou a daily deste projeto.</p>
            <p className="muted">Usa o seu Claude Code, com o seu plano. O bot só lê arquivos, não altera nada.</p>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`bot-msg ${m.from}`}>
            {m.text && <div className="bot-text">{m.text}</div>}
            {m.cards && m.cards.length > 0 && (
              <div className="bot-cards">
                <ul>
                  {m.cards.map((c, j) => (
                    <li key={j}>{c.title}</li>
                  ))}
                </ul>
                <Botao tamanho="p" desativado={m.added} onClick={() => addCards(i, m.cards ?? [])}>
                  {m.added ? "Adicionado ao kanban" : "Adicionar ao kanban"}
                </Botao>
              </div>
            )}
          </div>
        ))}
        {busy && <div className="bot-msg bot muted">Pensando…</div>}
        <div ref={endRef} />
      </div>
      <form
        className="bot-form"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <Campo
          multilinha
          rotulo="Pergunta para o bot"
          rotuloOculto
          ref={inputRef}
          rows={3}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Pergunte ao bot (Enter envia, Shift+Enter quebra a linha)"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
        />
        <div className="bot-bar">
          <select
            className="seletor"
            value={model}
            aria-label="Modelo"
            onChange={(e) => {
              setModel(e.target.value);
              localStorage.setItem(MODEL_KEY, e.target.value);
            }}
          >
            {MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <Botao
            tamanho="p"
            desativado={busy || messages.length === 0}
            onClick={() => {
              session.current = null;
              setMessages([]);
            }}
          >
            Nova conversa
          </Botao>
          <span className="espaco" />
          {busy ? (
            <Botao tamanho="p" onClick={stop}>
              Parar
            </Botao>
          ) : (
            <Botao tamanho="p" variante="primario" type="submit" desativado={!input.trim()}>
              Enviar
            </Botao>
          )}
        </div>
      </form>
    </div>
  );
}
