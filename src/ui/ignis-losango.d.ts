/** Tipos do web component `<ignis-losango>`, que é JavaScript puro. */
import type { EstadoDoLosango } from "../rosto";

/** O conteúdo do SVG de um estado, na grossura de traço que o tamanho pede. */
export declare function desenha(estado: EstadoDoLosango, tamanho: number): string;

export declare class IgnisLosango extends HTMLElement {
  get estado(): EstadoDoLosango;
  set estado(valor: EstadoDoLosango);
  get tamanho(): number;
  set tamanho(valor: number);
}

declare global {
  interface HTMLElementTagNameMap {
    "ignis-losango": IgnisLosango;
  }
}
