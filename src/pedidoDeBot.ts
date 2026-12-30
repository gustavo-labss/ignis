// Mostrar um bot a pedido de outra tela. Quem pede pode estar em outra janela — nas pendências de uma tela
// solta, no bloco de bot de um quadro — e os bots podem estar na janela deles. A principal é o meio do
// caminho: recebe o pedido de quem o fez e o entrega a quem mostra os bots.
import { invoke } from "@tauri-apps/api/core";
import { ouvirRecados } from "./janelas";

/** Que bot mostrar e em que aba: quem vem das pendências quer responder, quem vem do quadro quer ajustar. */
export type PedidoDeBot = { id: string; aba: "conversa" | "configurar" };

/** Uma tela em janela própria pede à principal. */
export const EVENTO_MOSTRAR_BOT = "mostrar-bot";

/**
 * A principal pede à janela dos bots, e a abre se preciso. O pedido espera ela estar pronta para ouvir: sem
 * isso, com a janela nascendo, ela só vinha para a frente e você tinha de procurar o bot na mão.
 */
export const pedirBotNaJanela = (pedido: PedidoDeBot) => invoke<void>("bots_window_open", { pedido });

/** Traz a janela dos bots para a frente, sem pedir bot nenhum. */
export const abrirJanelaDosBots = () => invoke<void>("bots_window_open", { pedido: null });

/**
 * Na janela dos bots: o pedido que a esperava enquanto ela nascia e os que chegarem depois. Cada um chega
 * uma vez só, e cada um é um objeto novo — pedir duas vezes o mesmo bot volta à conversa dele.
 */
export const ouvirPedidosDeBot = (mostrar: (p: PedidoDeBot) => void) => ouvirRecados<PedidoDeBot>(mostrar);
