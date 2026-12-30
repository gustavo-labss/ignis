// A pergunta antes de abrir a pasta de um arquivo escolhido fora da pasta atual.
import type { PedidoDeConfirmacao } from "./ui";

/**
 * Enquanto o IGNIS obedecer ao `config` do Git da pasta, abrir uma pasta de fora pode rodar
 * programa dela. Quando a leitura própria do Git entrar (0.13.0), esta frase sai; o resto fica.
 */
export const FRASE_DO_GIT = "O Git dessa pasta e das de dentro pode rodar programas.";

/** Pergunta que mostra a pasta que vai ser aberta para abrir o arquivo escolhido. */
export const perguntaDaPasta = (pasta: string): PedidoDeConfirmacao => ({
  titulo: "Abrir a pasta deste arquivo?",
  texto: `Para abrir este arquivo, o IGNIS abre a pasta abaixo. ${FRASE_DO_GIT} Abrir só se você confia nela.`,
  detalhes: [pasta],
  rotuloConfirmar: "Abrir a pasta",
});
