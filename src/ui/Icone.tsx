import { createElement, type CSSProperties } from "react";
import { DESENHOS, type NomeDeIcone } from "./desenhos";

export type { NomeDeIcone };

type Props = {
  nome: NomeDeIcone;
  /** Nome para o leitor de tela. Sem ele, o ícone é só enfeite. Em botão só de ícone, o nome vai no botão. */
  rotulo?: string;
  className?: string;
  style?: CSSProperties;
};

/**
 * O único jeito de desenhar um ícone no IGNIS. Todos têm o mesmo tamanho, `--icone` em neo.css, e o
 * mesmo traço; a cor é a do texto em volta. Por isso não há opção de tamanho. Desenho novo: ./desenhos.ts.
 */
export function Icone({ nome, rotulo, className, style }: Props) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className ? `icone ${className}` : "icone"}
      style={style}
      focusable="false"
      {...(rotulo ? { role: "img", "aria-label": rotulo } : { "aria-hidden": true })}
    >
      {DESENHOS[nome].map(([tag, atributos], i) => createElement(tag, { key: i, ...(atributos as Record<string, string>) }))}
    </svg>
  );
}
