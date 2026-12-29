import { createElement, type CSSProperties } from "react";
import { ICON_NODES, type IconName } from "../iconSet";
import { DesignIcon, type DesignIconName } from "../DesignIcon";
import "./ignis.css";

// Ícone único da base IGNIS. Hoje o aplicativo tem três jeitos de desenhar ícone:
// o conjunto de iconSet.ts (Ico), o conjunto de DesignIcon.tsx e os avulsos escritos à mão
// (seta da árvore, ícone de painel). Este componente é a porta única: um nome, um tamanho,
// uma regra de traço e uma regra de leitor de tela. Os desenhos continuam onde estão.
//
// Regra do traço, igual à dos dois conjuntos: até 16 px o traço é 2 na grade de 24
// (perto de 1,33 px reais); acima disso, 1,5.
//
// Acessibilidade: sem `rotulo`, o ícone é enfeite e some para o leitor de tela; com `rotulo`,
// vira imagem com nome. Botão só de ícone deve dar o nome no botão, não aqui.

/** Desenhos que não estão em nenhum dos dois conjuntos. Grade de 24, mesmo traço. */
const AVULSOS = {
  "seta-direita": [["path", { d: "M9 5l7 7-7 7" }]],
  "seta-baixo-simples": [["path", { d: "M5 9l7 7 7-7" }]],
  painel: [
    ["rect", { x: "3", y: "4", width: "18", height: "16", rx: "3" }],
    ["path", { d: "M9 4v16" }],
  ],
  certo: [["path", { d: "M20 6 9 17l-5-5" }]],
  meio: [["path", { d: "M6 12h12" }]],
} satisfies Record<string, [string, Record<string, string>][]>;

export type NomeAvulso = keyof typeof AVULSOS;
export type NomeDeIcone = IconName | DesignIconName | NomeAvulso;

type Props = {
  nome: NomeDeIcone;
  /** Lado em px. 16 é o normal da interface. */
  tamanho?: number;
  /** Nome para o leitor de tela. Sem ele, o ícone é só enfeite. */
  rotulo?: string;
  className?: string;
  style?: CSSProperties;
};

export function Icone({ nome, tamanho = 16, rotulo, className, style }: Props) {
  const classe = className ? `ig-icone ${className}` : "ig-icone";
  const acessivel = rotulo ? { role: "img", "aria-label": rotulo } : { "aria-hidden": true as const };

  if (nome in ICON_NODES || nome in AVULSOS) {
    const nos = (nome in ICON_NODES ? ICON_NODES[nome as IconName] : AVULSOS[nome as NomeAvulso]) as [
      string,
      Record<string, string>,
    ][];
    return (
      <svg
        width={tamanho}
        height={tamanho}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={tamanho <= 16 ? 2 : 1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
        className={classe}
        style={style}
        {...acessivel}
      >
        {nos.map(([tag, atributos], i) => createElement(tag, { key: i, ...atributos }))}
      </svg>
    );
  }

  // Conjunto do DesignIcon: ele já desenha; aqui só entra a embalagem acessível.
  if (!rotulo) return <DesignIcon name={nome as DesignIconName} size={tamanho} className={classe} style={style} />;
  return (
    <span className="ig-icone" role="img" aria-label={rotulo}>
      <DesignIcon name={nome as DesignIconName} size={tamanho} className={className} style={style} />
    </span>
  );
}
