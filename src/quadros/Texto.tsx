import { useLayoutEffect, useRef } from "react";

type Props = {
  valor: string;
  editando: boolean;
  /** Mostrado enquanto está vazio. */
  dica?: string;
  className?: string;
  onPronto: (texto: string) => void;
};

/** Texto que se edita no próprio lugar e cresce com o que se escreve. Esc ou clicar fora terminam. */
export function TextoNoLugar({ valor, editando, dica, className, onPronto }: Props) {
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
        e.stopPropagation();
        if (e.key === "Escape") e.currentTarget.blur();
      }}
      onBlur={(e) => editando && onPronto(e.currentTarget.innerText.replace(/\n$/, ""))}
    />
  );
}
