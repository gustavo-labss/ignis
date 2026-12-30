// As abas do dock central: as telas que estão no meio sem ter ícone fixo no menu principal.
// São as telas do registro (Configurações, por exemplo) e as que vieram de uma barra lateral.
// Uma tela está em aba ou na coluna de uma barra, nunca nos dois lugares ao mesmo tempo.
import type { BarraId, LadoId } from "./barras";

/** As abas abertas, na ordem em que foram abertas. */
export type Abas = readonly string[];

/** Acrescenta a aba no fim, sem repetir. */
export const comAba = (abas: Abas, id: string): Abas => (abas.includes(id) ? abas : [...abas, id]);

/** Tira a aba. Sem ela na lista, devolve a mesma lista. */
export const semAba = (abas: Abas, id: string): Abas => (abas.includes(id) ? abas.filter((a) => a !== id) : abas);

/**
 * O que acontece ao abrir uma tela pelo item da barra em que ela está: toda página de uma barra lateral
 * vai para o centro, com aba própria no dock, e a coluna daquele lado fecha. A do menu principal já está
 * no centro e não ganha aba: o ícone dela é a aba.
 */
export const aoAbrirDaBarra = (barra: BarraId | null): { aba: boolean; recolher: LadoId | null } =>
  barra === "esquerda" || barra === "direita" ? { aba: true, recolher: barra } : { aba: false, recolher: null };

/** Onde a tela aparece agora: no centro (item do menu principal ou aba) ou na coluna da barra dela. */
export const ondeAparece = (barra: BarraId | null, emAba: boolean): BarraId => (emAba || !barra ? "principal" : barra);
