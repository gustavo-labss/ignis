/** Base de componentes do IGNIS. Importe daqui. */
export { Botao, type Tamanho } from "./Botao";
export { BotaoIcone } from "./BotaoIcone";
export { Avisos, type AvisoNaTela } from "./Avisos";
export { BotaoDeArquivo } from "./BotaoDeArquivo";
export { BotaoNovaJanela } from "./BotaoNovaJanela";
export { Campo } from "./Campo";
export { Cartao } from "./Cartao";
export { Chip } from "./Chip";
export { Dica, TextoCortavel, estaCortado } from "./Dica";
export { Divisoria } from "./Divisoria";
export { ItemLista, Lista } from "./ItemLista";
export { MenuDeContexto, type OpcaoDoMenu } from "./MenuDeContexto";
export { MenuSegmentado, type ItemMenu } from "./MenuSegmentado";
export { Modal } from "./Modal";
export { Popover } from "./Popover";
export { useMais } from "./Paginas";

/* Componentes novos do IGNIS (etapa 2). */
export { Icone } from "./Icone";
export type { NomeDeIcone } from "./Icone";
export { FaixaDeTitulo } from "./FaixaDeTitulo";
export { TituloDeSecao } from "./TituloDeSecao";
export { ListaDetalhe } from "./ListaDetalhe";
export type { ItemDaLista } from "./ListaDetalhe";
export { EstadoDaTela } from "./EstadoDaTela";
export { Confirmacao } from "./Confirmacao";
export { useConfirmacao } from "./useConfirmacao";
export { Engrenagem } from "./Engrenagem";
export type { PedidoDeConfirmacao } from "./useConfirmacao";
export { Seletor } from "./Seletor";
export type { OpcaoDoSeletor } from "./Seletor";
export { CaixaDeMarcar, Liga } from "./CaixaDeMarcar";
export { LinhaDeAjuste } from "./LinhaDeAjuste";
export type { IdsDoAjuste, LinhaDeAjusteProps } from "./LinhaDeAjuste";
export { Marca, Planeta, NomeIgnis, fundoClaro } from "../Marca";
export { IGNIS, IGNIS_ID } from "../temaIgnis";
