// Quem está trabalhando quando o usuário manda fechar o IGNIS. Fechar no meio de um bot ou de uma
// automação para o trabalho: o usuário vê os nomes antes, e o que foi feito até ali fica no histórico,
// que vai para a conta na mesma hora.
import { botOcupado, botsAgora, pararBot } from "./robos";
import { pararFluxo, quadrosRodando } from "./quadros/loja";

export type Trabalhando = { id: string; nome: string; tipo: "bot" | "quadro" };

/** Bots e automações trabalhando agora, pelo nome que o usuário conhece. */
export function trabalhando(): Trabalhando[] {
  const bots: Trabalhando[] = botsAgora()
    .filter((b) => botOcupado(b.id))
    .map((b) => ({ id: b.id, nome: b.config.nome, tipo: "bot" }));
  return [...bots, ...quadrosRodando().map((q) => ({ ...q, tipo: "quadro" as const }))];
}

/**
 * A pergunta antes de atualizar: os terminais e, pelo nome, quem está trabalhando e vai parar.
 * Quem para fica registrado como interrompido, como no fechar.
 */
export function textoDeAtualizar(itens: Trabalhando[]): string {
  const fixo = "Atualizar o IGNIS? Ele fecha para instalar, e os terminais abertos são encerrados.";
  if (!itens.length) return fixo;
  const nomes = itens.map((i) => `${i.nome} (${i.tipo === "bot" ? "bot" : "automação"})`).join(", ");
  const param = itens.length > 1 ? "Estes param e ficam registrados como interrompidos" : "Este para e fica registrado como interrompido";
  return `${fixo} ${param}: ${nomes}.`;
}

/** Espera no máximo isto pela parada: fechar nunca fica preso. */
const LIMITE = 4_000;

/** Para tudo e espera o registro da interrupção entrar no histórico. */
export async function pararTudo(itens: Trabalhando[]): Promise<void> {
  const parando = itens.map((i) => (i.tipo === "bot" ? pararBot(i.id) : pararFluxo(i.id)).catch(() => {}));
  await Promise.race([Promise.all(parando), new Promise((r) => window.setTimeout(r, LIMITE))]);
}
