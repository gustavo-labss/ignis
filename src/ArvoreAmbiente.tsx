import type { CSSProperties, ReactNode } from "react";

export type Galho = { id: string; conteudo: ReactNode; apagado?: boolean };

type Props = {
  /** Branch do meio. */
  tronco: ReactNode;
  galhos: Galho[];
  /** Há mais galhos do que os mostrados: o tronco termina pontilhado. */
  continua?: boolean;
  /** Botão ou aviso no pé. */
  rodape?: ReactNode;
};

/**
 * Branch principal no meio e as filhas dos dois lados. É feito com o próprio layout da página, sem
 * medidas fixas: cresce com a quantidade e com o tamanho dos textos, e em pouca largura fica de um lado só.
 */
export function ArvoreAmbiente({ tronco, galhos, continua, rodape }: Props) {
  return (
    <div className="aa-caixa">
      <div className="aa">
        <div className="aa-tronco">{tronco}</div>
        <ul className={`aa-galhos${continua ? " continua" : ""}`}>
          {galhos.map((g, i) => (
            <li
              key={g.id}
              className={`aa-galho ${i % 2 ? "direita" : "esquerda"}${g.apagado ? " apagado" : ""}`}
              style={{ "--cor": `var(--lane-${(i % 5) + 1})`, "--linha": Math.floor(i / 2) + 1 } as CSSProperties}
            >
              {g.conteudo}
            </li>
          ))}
        </ul>
        {rodape && <div className="aa-rodape">{rodape}</div>}
      </div>
    </div>
  );
}
