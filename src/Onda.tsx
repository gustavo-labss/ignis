import { useLayoutEffect, useRef, type ReactNode } from "react";
import "./Onda.css";

/** De que borda da janela a barra é: a onda entra na página pelo lado contrário. */
export type Borda = "cima" | "esquerda" | "direita";

const ONDA = 14;
const MEIA = 50;
const DISCO = 36;
/** Distância do disco até a crista. */
const FOLGA = 5;
/** Perto do canto da página a onda encurta, para não passar dele. */
const CANTO = 14;
/** Meio da linha da página, que tem 1px: a onda passa por ele e emenda sem degrau. */
const LINHA = 0.5;

/** Curva da onda em volta de `c` e a área entre ela e a barra. `u` corre ao longo da barra; `v` entra na página. */
function curva(borda: Borda, antes: number, c: number, altura: number, meia: number): { linha: string; area: string } {
  const p = (u: number, dentro: number) => {
    const v = dentro + LINHA;
    return borda === "cima" ? `${u} ${v}` : borda === "esquerda" ? `${v} ${u}` : `${-v} ${u}`;
  };
  const e = Math.max(0, Math.min(meia, c + antes - CANTO));
  const d = meia;
  const linha = `M ${p(c - e, 0)} C ${p(c - e * 0.55, 0)}, ${p(c - e * 0.5, altura)}, ${p(c, altura)} C ${p(c + d * 0.5, altura)}, ${p(c + d * 0.55, 0)}, ${p(c + d, 0)}`;
  // A área começa um pouco dentro da barra e cobre a linha da página embaixo da onda.
  return { linha, area: `${linha} L ${p(c + d, -2)} L ${p(c - e, -2)} Z` };
}

type Props = {
  borda: Borda;
  comprimento: number;
  /** Quanto há de página antes do começo da barra. */
  antes: number;
  /** Centro do item aberto; null sem nenhum: a onda se desfaz. */
  alvo: number | null;
  /** Ícone do item aberto, que viaja no disco. */
  children: ReactNode;
};

/** A onda do menu: vai até o item aberto como uma mola, alarga e abaixa no caminho e assenta com um leve balanço. */
export function Onda({ borda, comprimento, antes, alvo, children }: Props) {
  const cheia = useRef<SVGPathElement>(null);
  const linha = useRef<SVGPathElement>(null);
  const desenho = useRef<SVGSVGElement>(null);
  const disco = useRef<HTMLSpanElement>(null);
  // Posição e velocidade ao longo da barra, e o quanto a onda está aberta (0 a 1).
  const mola = useRef<{ x: number; v: number; a: number } | null>(null);
  const comprimentoAntes = useRef(0);

  useLayoutEffect(() => {
    if (!comprimento) return;
    const abertura = alvo === null ? 0 : 1;
    const desenhar = ({ x, v, a }: { x: number; v: number; a: number }) => {
      const pressa = Math.min(1, Math.abs(v) / 1800);
      const altura = ONDA * a * (1 - 0.5 * pressa);
      const d = curva(borda, antes, x, altura, MEIA * (1 + 0.45 * pressa));
      cheia.current?.setAttribute("d", d.area);
      linha.current?.setAttribute("d", d.linha);
      // Desfeita, não deixa rastro por cima da linha da página.
      if (desenho.current) desenho.current.style.visibility = a ? "" : "hidden";
      const el = disco.current;
      if (!el) return;
      const fora = altura - FOLGA - DISCO / 2;
      const [cx, cy] = borda === "cima" ? [x, fora] : borda === "esquerda" ? [fora, x] : [-fora, x];
      el.style.transform = `translate(${cx - DISCO / 2}px, ${cy - DISCO / 2}px) scale(${a})`;
      el.style.opacity = String(a);
    };
    const m = (mola.current ??= { x: alvo ?? comprimento / 2, v: 0, a: abertura });
    // Fechada, ela nasce já no lugar em vez de vir correndo do último item.
    if (alvo !== null && m.a < 0.05) Object.assign(m, { x: alvo, v: 0 });
    const destino = alvo ?? m.x;
    const parar = () => {
      Object.assign(m, { x: destino, v: 0, a: abertura });
      desenhar(m);
    };
    // Ao mudar o tamanho da janela ou sem animações no sistema, vai direto.
    const direto = comprimentoAntes.current !== comprimento || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    comprimentoAntes.current = comprimento;
    if (direto) return parar();

    let quadro = 0;
    let ultimo = performance.now();
    const passo = (agora: number) => {
      // Passos curtos e fixos: a mola não estoura se um quadro atrasar.
      for (let falta = Math.min(0.05, (agora - ultimo) / 1000); falta > 0; falta -= 0.004) {
        const dt = Math.min(falta, 0.004);
        m.v += ((destino - m.x) * 190 - m.v * 21) * dt;
        m.x += m.v * dt;
        m.a += (abertura - m.a) * 16 * dt;
      }
      ultimo = agora;
      if (Math.abs(destino - m.x) < 0.3 && Math.abs(m.v) < 4 && Math.abs(abertura - m.a) < 0.01) return parar();
      desenhar(m);
      quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [borda, comprimento, antes, alvo]);

  return (
    <span className={`onda onda-${borda}`} aria-hidden="true">
      <svg ref={desenho} width={1} height={1}>
        <path ref={cheia} className="onda-cheia" />
        <path ref={linha} className="onda-linha" />
      </svg>
      <span ref={disco} className="onda-disco">
        {children}
      </span>
    </span>
  );
}
