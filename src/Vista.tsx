import { useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type Props = {
  /** Onde a tela aparece agora: o meio ou uma das colunas. */
  destino: HTMLElement | null;
  visivel: boolean;
  children: ReactNode;
};

/**
 * Uma tela que pode mudar de lugar sem recomeçar. O conteúdo vive num elemento só dela, e é o elemento que
 * muda de coluna: os terminais continuam rodando e o que foi digitado fica.
 */
export function Vista({ destino, visivel, children }: Props) {
  const [casa] = useState(() => {
    const el = document.createElement("div");
    el.className = "view hidden";
    return el;
  });
  useLayoutEffect(() => {
    if (destino && casa.parentElement !== destino) destino.appendChild(casa);
  }, [casa, destino]);
  useLayoutEffect(() => {
    casa.classList.toggle("hidden", !visivel);
  }, [casa, visivel]);
  useLayoutEffect(() => () => casa.remove(), [casa]);
  return createPortal(children, casa);
}
