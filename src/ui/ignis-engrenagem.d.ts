/** Tipos do web component `<ignis-engrenagem>`, que é JavaScript puro. */
import type { EstadoDaEngrenagem, Tipo } from "../rosto";

/** A pequena que só espera ou dorme não se mexe. */
export declare function ficaParada(estado: EstadoDaEngrenagem, largura: number): boolean;

export declare class IgnisEngrenagem extends HTMLElement {
  get estado(): EstadoDaEngrenagem;
  set estado(valor: EstadoDaEngrenagem);
}

declare global {
  interface HTMLElementTagNameMap {
    "ignis-engrenagem": IgnisEngrenagem;
  }
}
