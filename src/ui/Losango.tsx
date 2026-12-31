import { createElement } from "react";
import { TEXTO_DO_ESTADO, type EstadoDoLosango } from "../rosto";
import type { FundoDoLosango } from "./ignis-losango";
import "./ignis-losango.js";

type Props = {
  estado?: EstadoDoLosango;
  /** Lado da caixa em pixels. */
  tamanho?: number;
  /** Em que superfície a peça está: só muda o tom do contorno, para ele aparecer. */
  fundo?: FundoDoLosango;
  /**
   * O texto de quem não vê a figura. Sem ele, sai do estado. Vazio esconde o losango do leitor
   * de tela, para onde o botão ou o item em volta já diz a mesma coisa.
   */
  rotulo?: string;
};

/** O losango do IGNIS: é o rosto de bots, de terminais e da marca no rodapé. */
export function Losango({ estado = "esperando", tamanho = 48, fundo = "escuro", rotulo }: Props) {
  const texto = rotulo ?? TEXTO_DO_ESTADO[estado];
  return createElement("ignis-losango", {
    estado,
    tamanho,
    fundo,
    // a peça não tem rosto nem símbolo: o estado só chega por este texto, no leitor de tela e na dica
    ...(texto
      ? { role: "img", "aria-label": texto, title: texto }
      : // texto, e não `true`: num web component o React grava o booleano como atributo vazio, que não esconde
        { "aria-hidden": "true" }),
    style: { width: tamanho },
  });
}
