import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { isShell } from "./claudeOptions";
import { COMANDO_COMPACTAR, deveCompactar, temRascunho } from "./contexto";
import { preferencias } from "./preferencias";
import { ultimaSaidaDe } from "./terminalBus";
import type { TermInfo } from "./Terminals";

/** `usado` vai de 0 a 100; null enquanto o Claude Code não informou. `janela` em tokens. */
export type Contexto = { usado: number | null; janela: number | null; compactando?: boolean };

const INTERVALO_MS = 2_000;
/** Depois de pedir para compactar, a barra avisa por no máximo este tempo. */
const AVISO_MS = 3 * 60_000;

/** Contexto de cada terminal do Claude, relido enquanto houver algum, e a compactação automática. */
export function useContextos(sessions: TermInfo[], onStatus: (msg: string) => void): Record<string, Contexto> {
  const [contextos, setContextos] = useState<Record<string, Contexto>>({});
  // Quando cada terminal foi compactado e com quanto estava.
  const pedidos = useRef(new Map<string, { em: number; usado: number }>());
  const refs = useRef({ sessions, onStatus });
  refs.current = { sessions, onStatus };
  const tem = sessions.some((s) => !isShell(s.model) && !s.ended);

  useEffect(() => {
    if (!tem) return;
    let vivo = true;
    let lendo = false;
    const ler = async () => {
      if (lendo) return;
      lendo = true;
      try {
        const lidos = await invoke<Record<string, Contexto>>("term_contextos");
        if (!vivo) return;
        const agora = Date.now();
        const { compactar, compactarEm: limite } = preferencias();
        for (const s of refs.current.sessions) {
          const c = lidos[s.id];
          if (!c || s.ended) continue;
          const pedido = pedidos.current.get(s.id);
          c.compactando = !!pedido && agora - pedido.em < AVISO_MS && c.usado !== null && c.usado >= pedido.usado;
          const pode = deveCompactar({ usado: c.usado, limite, agora, ultimaSaida: ultimaSaidaDe(s.id), temRascunho: temRascunho(s.id), ultimaVez: pedido?.em });
          if (!compactar || !pode) continue;
          pedidos.current.set(s.id, { em: agora, usado: c.usado! });
          c.compactando = true;
          refs.current.onStatus(`Contexto em ${Math.round(c.usado!)}%: compactando a conversa.`);
          invoke("term_comando", { id: s.id, texto: COMANDO_COMPACTAR }).catch(() => {
            // Havia uma pergunta na tela: tenta de novo na próxima volta.
            pedidos.current.delete(s.id);
          });
        }
        setContextos((antes) => (JSON.stringify(antes) === JSON.stringify(lidos) ? antes : lidos));
      } catch {
        // Sem a leitura, a barra fica com o último valor.
      } finally {
        lendo = false;
      }
    };
    void ler();
    const t = window.setInterval(ler, INTERVALO_MS);
    return () => {
      vivo = false;
      window.clearInterval(t);
    };
  }, [tem]);

  return contextos;
}
