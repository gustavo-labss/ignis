// Quanto do histórico de cada bot fica guardado. Sem tela, sem disco e sem chamar modelo: recebe a lista
// (a mais nova primeiro) e devolve a lista cortada. O formato de cada troca não muda nada aqui.

/** Gatilho da troca que continua a resposta anterior: o coordenador respondeu e seguiu esperando a equipe. */
export const CONTINUACAO = "continuação";

/** Quantas trocas o histórico guarda por bot. */
export const MAX_HISTORICO = 50;

/** Teto duro: nem com muitas continuações o arquivo cresce sem parar. */
export const TETO_HISTORICO = 2 * MAX_HISTORICO;

/**
 * Corta o histórico no limite de trocas. A continuação não gasta uma vaga: ela conta junto com o pedido
 * que a originou, que vem logo depois dela na lista (ela é mais nova). Assim uma resposta de coordenador
 * continua valendo por uma, como antes da 0.12.0, e o arquivo não passa do teto.
 */
export function cortarHistorico<T extends { gatilho?: string }>(lista: T[], max = MAX_HISTORICO, teto = TETO_HISTORICO): T[] {
  let pedidos = 0;
  for (let i = 0; i < lista.length && i < teto; i++) {
    if (lista[i].gatilho === CONTINUACAO) continue;
    // Passou do limite: sai este pedido e as continuações dele, que estão logo antes.
    if (++pedidos > max) {
      let corte = i;
      while (corte > 0 && lista[corte - 1].gatilho === CONTINUACAO) corte--;
      return lista.slice(0, corte);
    }
  }
  return lista.length > teto ? lista.slice(0, teto) : lista;
}
