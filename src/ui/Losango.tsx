import { createElement } from "react";
import type { EstadoDoLosango } from "../rosto";
import "./ignis-losango.js";

type Props = {
  estado?: EstadoDoLosango;
  tamanho?: number;
};

/** O losango do IGNIS: é o rosto de bots, de terminais e da marca no rodapé. Só enfeite para o leitor de tela. */
export function Losango({ estado = "esperando", tamanho = 48 }: Props) {
  return createElement("ignis-losango", {
    estado,
    tamanho,
    // texto, e não `true`: num web component o React grava o booleano como atributo vazio, que não esconde
    "aria-hidden": "true",
    style: { width: tamanho },
  });
}
