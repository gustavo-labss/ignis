import { useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useCamada } from "./useCamada";
import "./ui.css";

export type OpcaoDoMenu =
  | { tipo: "titulo"; texto: string }
  | { tipo: "linha" }
  /** Com `marcado`, liga e desliga sem fechar o menu. */
  | { tipo?: "acao"; texto: string; marcado?: boolean; onEscolher: () => void };

type Props = {
  x: number;
  y: number;
  rotulo: string;
  opcoes: OpcaoDoMenu[];
  onFechar: () => void;
  /** O botão que abriu o menu: clicar nele de novo não conta como clique fora, então ele fecha. */
  ancora?: RefObject<HTMLElement | null>;
};

const MARGEM = 8;

/** Menu do botão direito, no ponto do clique e sempre dentro da janela. */
export function MenuDeContexto({ x, y, rotulo, opcoes, onFechar, ancora }: Props) {
  const painel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const p = painel.current!;
    p.style.left = `${Math.max(MARGEM, Math.min(x, window.innerWidth - p.offsetWidth - MARGEM))}px`;
    p.style.top = `${Math.max(MARGEM, Math.min(y, window.innerHeight - p.offsetHeight - MARGEM))}px`;
  });
  useCamada(true, painel, onFechar, { fecharFora: true, ancora });

  const teclas = (e: KeyboardEvent) => {
    // Tab sai do menu: fecha e devolve o foco a quem abriu, como o Esc.
    if (e.key === "Tab") {
      e.preventDefault();
      onFechar();
      return;
    }
    const passo = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!passo) return;
    e.preventDefault();
    const botoes = Array.from(painel.current!.querySelectorAll("button"));
    const atual = botoes.indexOf(document.activeElement as HTMLButtonElement);
    botoes[(Math.max(atual, passo < 0 ? 0 : -1) + passo + botoes.length) % botoes.length]?.focus();
  };

  return createPortal(
    <div ref={painel} className="ui-popover ui-contexto" role="menu" aria-label={rotulo} tabIndex={-1} onKeyDown={teclas} onContextMenu={(e) => e.preventDefault()}>
      {opcoes.map((o, i) => {
        if (o.tipo === "linha") return <hr key={i} />;
        if (o.tipo === "titulo") return <span key={i} className="ui-nota">{o.texto}</span>;
        const marca = o.marcado !== undefined;
        return (
          <button
            key={i}
            type="button"
            role={marca ? "menuitemcheckbox" : "menuitem"}
            aria-checked={o.marcado}
            onClick={() => {
              o.onEscolher();
              if (!marca) onFechar();
            }}
          >
            {marca && <span aria-hidden="true">{o.marcado ? "✓" : ""}</span>}
            {o.texto}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}
