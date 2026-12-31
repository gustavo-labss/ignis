// Liga o efeito do Dock numa barra de ícones: grava em cada item a variável --dock, e o CSS faz o resto.
// Fica fora do React de propósito: mexer o mouse não redesenha nada.
import { useEffect, type RefObject } from "react";
import { escalaDoDock } from "./dock";

export function useDock(caixa: RefObject<HTMLElement | null>, seletor: string, deitada: boolean) {
  useEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const menosMovimento = window.matchMedia("(prefers-reduced-motion: reduce)");
    let quadro = 0;
    let ponteiro = 0;
    const itens = () => [...el.querySelectorAll<HTMLElement>(seletor)];

    const aplicar = () => {
      quadro = 0;
      // lê todos antes de escrever: medir entre as escritas faria o navegador refazer a conta a cada item
      const medidos = itens().map((item) => {
        const r = item.getBoundingClientRect();
        return [item, deitada ? r.left + r.width / 2 : r.top + r.height / 2] as const;
      });
      for (const [item, centro] of medidos) item.style.setProperty("--dock", escalaDoDock(ponteiro - centro).toFixed(3));
    };
    const mover = (e: PointerEvent) => {
      // no toque não há ponteiro passando por cima: o ícone ficaria preso crescido
      if (e.pointerType !== "mouse" || menosMovimento.matches) return;
      ponteiro = deitada ? e.clientX : e.clientY;
      quadro ||= requestAnimationFrame(aplicar);
    };
    const sair = () => {
      cancelAnimationFrame(quadro);
      quadro = 0;
      for (const item of itens()) item.style.removeProperty("--dock");
    };

    el.addEventListener("pointermove", mover);
    el.addEventListener("pointerleave", sair);
    return () => {
      sair();
      el.removeEventListener("pointermove", mover);
      el.removeEventListener("pointerleave", sair);
    };
  }, [caixa, seletor, deitada]);
}
