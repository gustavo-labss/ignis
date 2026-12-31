import { createElement, useRef } from "react";
import { textoDoEstado, type EstadoDoLosango } from "../rosto";
import { useFundoDoElemento } from "../fundoDoElemento";
import { ouvirPreferencias, preferencias } from "../preferencias";
import type { FundoDoLosango } from "./ignis-losango";
import type { PecaDoLosango } from "./pecasDoLosango";
import { escolheAPeca } from "./ignis-losango.js";

// O componente não conhece o app: quem conta a ele qual peça o usuário escolheu é este embrulho.
// Vale para as duas janelas, porque `preferencias` já escuta a outra.
escolheAPeca(preferencias().iconeDosBots);
ouvirPreferencias(() => escolheAPeca(preferencias().iconeDosBots));

type Props = {
  /**
   * A peça 3D. Sem ela, vale a que o usuário escolheu em Configurações — é assim que os bots e
   * os terminais pedem o losango. A marca no rodapé é a única que pede uma peça fixa.
   */
  peca?: PecaDoLosango;
  estado?: EstadoDoLosango;
  /** Lado da caixa em pixels. */
  tamanho?: number;
  /**
   * Em que superfície a peça está: só muda o tom do contorno, para ele aparecer. Sem isto, a
   * peça mede sozinha a cor do fundo onde está — é o que vale em qualquer tema, inclusive nos
   * claros que o usuário cria. Passe um valor só quando já souber a resposta.
   */
  fundo?: FundoDoLosango;
  /**
   * O texto de quem não vê a figura. Sem ele, sai do estado. Vazio esconde o losango do leitor
   * de tela, para onde o botão ou o item em volta já diz a mesma coisa.
   */
  rotulo?: string;
};

/** O losango do IGNIS: é o rosto de bots, de terminais e da marca no rodapé. */
export function Losango({ peca, estado = "esperando", tamanho = 48, fundo, rotulo }: Props) {
  const texto = rotulo ?? textoDoEstado(estado);
  const caixa = useRef<HTMLElement>(null);
  const superficie = useFundoDoElemento(caixa, fundo);
  return createElement("ignis-losango", {
    ref: caixa,
    // sem peça, nada de atributo: aí o componente usa a escolha do usuário
    ...(peca ? { peca } : null),
    estado,
    tamanho,
    fundo: superficie,
    // a peça não tem rosto nem símbolo: o estado só chega por este texto, no leitor de tela e na dica
    ...(texto
      ? { role: "img", "aria-label": texto, title: texto }
      : // texto, e não `true`: num web component o React grava o booleano como atributo vazio, que não esconde
        { "aria-hidden": "true" }),
    style: { width: tamanho },
  });
}
