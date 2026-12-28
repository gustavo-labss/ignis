import { DESENHOS, FORMAS, type Forma } from "./Mascote";

export type { Forma };
/** Quantas cores há: as linhas do grafo, que cada tema define. */
export const CORES = 6;

const soma = (nome: string) => [...nome].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
/** Avatar inicial, tirado do nome: o mesmo nome dá sempre o mesmo. */
export const formaDe = (nome: string): Forma => FORMAS[soma(nome) % FORMAS.length];
export const corDe = (nome: string) => soma(`${nome}cor`) % CORES;

/** Rosto do bot: a forma dos mascotes, numa cor do tema. */
export function BotAvatar({ forma, cor, tamanho, rodando }: { forma: Forma; cor: number; tamanho: number; rodando?: boolean }) {
  const { corpo, normal } = DESENHOS[forma];
  return (
    <svg className={`bot-avatar${rodando ? " rodando" : ""}`} width={tamanho} height={tamanho} viewBox="4 4 88 88" aria-hidden="true">
      <g fill={`var(--lane-${cor})`} stroke={`var(--lane-${cor})`} strokeWidth={5} strokeLinejoin="round">
        {corpo.t === "path" && <path d={corpo.d} />}
        {corpo.t === "polygon" && <polygon points={corpo.pts} />}
        {corpo.t === "rect" && <rect x={corpo.x} y={corpo.y} width={corpo.w} height={corpo.h} rx={corpo.rx} />}
      </g>
      <g className="bot-olhos" fill="#0a0a0b" stroke="#0a0a0b" strokeLinecap="round">
        {normal.map((o, i) =>
          o.t === "rect" ? (
            <rect key={i} x={o.x} y={o.y} width={o.w} height={o.h} rx={o.rx} stroke="none" />
          ) : o.t === "circle" ? (
            <circle key={i} cx={o.cx} cy={o.cy} r={o.r} stroke="none" />
          ) : (
            <path key={i} d={o.d} fill="none" strokeWidth={o.sw} />
          ),
        )}
      </g>
    </svg>
  );
}
