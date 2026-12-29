/**
 * Porta de entrada dos componentes novos do IGNIS.
 *
 * Fica separada de `src/ui/index.ts` de propósito: na fase A ninguém mexe em arquivo que já
 * existe, para não brigar com a renomeação em curso. Na fase B isto aqui é absorvido pelo
 * index e some.
 */
export { Icone } from "./Icone";
export type { NomeDeIcone, NomeAvulso } from "./Icone";
export { FaixaDeTitulo } from "./FaixaDeTitulo";
export { TituloDeSecao } from "./TituloDeSecao";
export { ListaDetalhe } from "./ListaDetalhe";
export type { ItemDaLista } from "./ListaDetalhe";
export { EstadoDaTela } from "./EstadoDaTela";
export { Confirmacao } from "./Confirmacao";
export { Seletor } from "./Seletor";
export type { OpcaoDoSeletor } from "./Seletor";
export { CaixaDeMarcar, Liga } from "./CaixaDeMarcar";
export { LinhaDeAjuste } from "./LinhaDeAjuste";
export type { IdsDoAjuste, LinhaDeAjusteProps } from "./LinhaDeAjuste";
export { Marca, Planeta, NomeIgnis, fundoClaro } from "../Marca";
export { IGNIS, IGNIS_ID } from "../temaIgnis";
