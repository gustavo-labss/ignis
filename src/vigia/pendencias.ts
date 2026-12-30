// O que não terminou e por quê, tirado da fila de cada bot. Sem tela.
import { desistida, type EstadoDaFila, type Item } from "../fila.ts";

export type BotComFila = {
  id: string;
  nome: string;
  inativo: boolean;
  estado: EstadoDaFila & { pergunta?: { texto: string; em: number } };
  /** A execução de agora, quando o vigia tem algo a dizer sobre ela. */
  rodando?: { desde: number; pedido: string; aviso?: "comando" | "sem-sinal"; retomadas?: number; passo?: string };
};
const AVISOS = { comando: "No mesmo comando há muito tempo", "sem-sinal": "Não sei se está avançando" } as const;
/** Uma linha: o pedido (`item`), o responsável (`nome`), o que já foi feito, o que falta e o motivo. */
export type Pendencia = {
  bot: string;
  nome: string;
  item: Item;
  motivo: string;
  /** O que ainda precisa acontecer para ela andar. */
  falta: string;
  /** O último sinal de trabalho que o IGNIS tem dela. */
  feito: string;
  podeRetomar: boolean;
  /** Espera a sua resposta, e o botão é Responder. */
  pergunta?: { texto: string; em: number };
  rodando?: true;
};

const PARADAS = {
  parado: ["Parada por você", "você mandar seguir"],
  erro: ["Terminou com erro", "tentar de novo"],
  fechou: ["Interrompida ao fechar", "continuar de onde parou"],
  plano: ["Limite do plano", "trocar de conta ou você mandar seguir"],
} as const;

function motivo(item: Item, { inativo, estado }: BotComFila): readonly [string, string] | undefined {
  if (inativo) return ["Agente inativo neste computador", "passar a tarefa a outro agente"];
  if (desistida(item)) return ["3 falhas iguais", "você decidir o que fazer"];
  if (item.retida) return ["Recado retido pelo limite", "você soltar o recado"];
  // Numa fila que anda, o que espera a vez não é pendência.
  return estado.pausada && PARADAS[estado.pausada];
}

const feitoDe = (item: Item) =>
  item.falhas?.erro ? `parou em: ${item.falhas.erro}` : item.interrompida ? "começou e parou no meio" : "ainda não começou";

const doBot = (b: BotComFila): Pendencia[] => {
  const paradas: Pendencia[] = (b.estado.fila ?? []).flatMap((item) => {
    const m = motivo(item, b);
    return m ? [{ bot: b.id, nome: b.nome, item, motivo: m[0], falta: m[1], feito: feitoDe(item), podeRetomar: !b.inativo }] : [];
  });
  const { rodando } = b;
  if (rodando?.aviso || rodando?.retomadas) {
    const [motivo, falta] = rodando.aviso ? [AVISOS[rodando.aviso], "você dizer se espera ou para"] : ["Travada, retomando", "continuar de onde parou"];
    const item = { id: "rodando", texto: rodando.pedido || "Tarefa em andamento", em: rodando.desde };
    paradas.push({ bot: b.id, nome: b.nome, item, motivo, falta, feito: rodando.passo || "sem sinal do último passo", podeRetomar: true, rodando: true });
  }
  const { pergunta } = b.estado;
  if (!pergunta) return paradas;
  const item = { id: "pergunta", texto: pergunta.texto, em: pergunta.em };
  return [...paradas, { bot: b.id, nome: b.nome, item, motivo: "Esperando você", falta: "sua resposta", feito: "parou para perguntar", podeRetomar: false, pergunta }];
};

/** Perguntas primeiro; depois, o que parou há mais tempo. */
export const pendencias = (bots: BotComFila[]): Pendencia[] => bots.flatMap(doBot).sort((a, b) => Number(!!b.pergunta) - Number(!!a.pergunta) || a.item.em - b.item.em);
