// Como cada item de desenho aparece. Os blocos das automações ficam em Blocos.tsx.
import { memo } from "react";
import { caminhoDoTraco, corCss, ehTraco, type Forma, type Nota, type Seta, type Texto, type Traco } from "./modelo";
import { TextoNoLugar } from "./Texto";

const PONTA = 12;
/** As duas asas da ponta da seta. */
function ponta(dx: number, dy: number): string {
  const a = Math.atan2(dy, dx);
  const asa = (d: number) => `${dx - PONTA * Math.cos(a + d)} ${dy - PONTA * Math.sin(a + d)}`;
  return `M ${asa(0.45)} L ${dx} ${dy} L ${asa(-0.45)}`;
}

/** Traço ou seta. A linha larga e invisível por baixo é o que se clica. */
export const Risco = memo(function Risco({ item: i, selecionado }: { item: Traco | Seta; selecionado: boolean }) {
  const d = ehTraco(i) ? caminhoDoTraco(i.pontos) : `M 0 0 L ${i.dx} ${i.dy} ${ponta(i.dx, i.dy)}`;
  return (
    <g data-id={i.id} transform={`translate(${i.x} ${i.y})`} style={{ stroke: corCss(i.cor) }} className={`q-risco q-risco-${i.tipo}${selecionado ? " q-selecionado" : ""}`}>
      <path d={d} className="q-pega" />
      <path d={d} />
    </g>
  );
});

type ComTexto = { selecionado: boolean; editando: boolean; onEscrever: (texto: string) => void; onTexto: (texto: string) => void };

/** Forma com texto no meio. O contorno é desenhado; o texto é da página, para quebrar linha sozinho. */
export function FormaNaTela({ item: i, selecionado, editando, onEscrever, onTexto }: { item: Forma } & ComTexto) {
  return (
    <div data-id={i.id} className={`q-item q-forma${selecionado ? " q-selecionado" : ""}`} style={{ left: i.x, top: i.y, width: i.w, height: i.h }}>
      <svg width={i.w} height={i.h} style={{ stroke: corCss(i.cor), fill: corCss(i.cor) }}>
        {i.tipo === "retangulo" && <rect x={1} y={1} width={Math.max(0, i.w - 2)} height={Math.max(0, i.h - 2)} rx={8} />}
        {i.tipo === "elipse" && <ellipse cx={i.w / 2} cy={i.h / 2} rx={Math.max(0, i.w / 2 - 1)} ry={Math.max(0, i.h / 2 - 1)} />}
        {i.tipo === "losango" && <path d={`M ${i.w / 2} 1 L ${i.w - 1} ${i.h / 2} L ${i.w / 2} ${i.h - 1} L 1 ${i.h / 2} Z`} />}
      </svg>
      <TextoNoLugar valor={i.texto} editando={editando} onEscrever={onEscrever} onPronto={onTexto} />
    </div>
  );
}

export function NotaNaTela({ item: i, selecionado, editando, onEscrever, onTexto }: { item: Nota } & ComTexto) {
  return (
    <div data-id={i.id} className={`q-item q-nota${selecionado ? " q-selecionado" : ""}`} style={{ left: i.x, top: i.y, width: i.w, minHeight: i.h, ["--q-cor" as string]: corCss(i.cor) }}>
      <TextoNoLugar valor={i.texto} editando={editando} dica="Escreva aqui" onEscrever={onEscrever} onPronto={onTexto} />
    </div>
  );
}

export function TextoNaTela({ item: i, selecionado, editando, onEscrever, onTexto }: { item: Texto } & ComTexto) {
  return (
    <div data-id={i.id} data-mede={i.id} className={`q-item q-texto${selecionado ? " q-selecionado" : ""}`} style={{ left: i.x, top: i.y, color: corCss(i.cor) }}>
      <TextoNoLugar valor={i.texto} editando={editando} dica="Texto" onEscrever={onEscrever} onPronto={onTexto} />
    </div>
  );
}
