import { useLayoutEffect, useRef } from "react";

type Props = {
  valor: string;
  editando: boolean;
  /** Mostrado enquanto está vazio. */
  dica?: string;
  className?: string;
  /** A cada tecla, para nada do que foi escrito depender de clicar fora. */
  onEscrever: (texto: string) => void;
  onPronto: (texto: string) => void;
};

const lido = (e: HTMLElement) => e.innerText.replace(/\n$/, "");

/** Texto que se edita no próprio lugar e cresce com o que se escreve. Esc ou clicar fora terminam. */
export function TextoNoLugar({ valor, editando, dica, className, onEscrever, onPronto }: Props) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (el.current && !editando) el.current.textContent = valor;
  }, [valor, editando]);
  useLayoutEffect(() => {
    const e = el.current;
    if (!editando || !e) return;
    e.textContent = valor;
    e.focus();
    const fim = document.createRange();
    fim.selectNodeContents(e);
    fim.collapse(false);
    const s = window.getSelection();
    s?.removeAllRanges();
    s?.addRange(fim);
    // Só ao começar a editar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editando]);
  return (
    <div
      ref={el}
      className={`q-escrita${className ? ` ${className}` : ""}`}
      contentEditable={editando ? "plaintext-only" : undefined}
      suppressContentEditableWarning
      role={editando ? "textbox" : undefined}
      aria-multiline={editando || undefined}
      aria-label={editando ? "Texto" : undefined}
      data-dica={dica}
      spellCheck={false}
      onKeyDown={(e) => {
        if (!editando) return;
        // Atalho com Ctrl ou Cmd continua sendo do aplicativo, como salvar o arquivo aberto.
        if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
        if (e.key !== "Escape") return;
        // O teclado volta para a tela, e as teclas das ferramentas continuam valendo.
        e.currentTarget.closest<HTMLElement>(".q-tela")?.focus({ preventScroll: true });
      }}
      onInput={(e) => editando && onEscrever(lido(e.currentTarget))}
      onBlur={(e) => editando && onPronto(lido(e.currentTarget))}
    />
  );
}
