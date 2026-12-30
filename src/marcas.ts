// `kanban-marcas.json`: o que o IGNIS sabe sobre um cartão e o `kanban.json` não guarda.
//
// Por que num arquivo à parte: uma versão antiga do IGNIS só regrava os campos que conhece, então
// bastava ela abrir e salvar o quadro para a coluna Dúvidas e a prioridade sumirem. O cartão continua
// em `kanban.json` como sempre, e o que ela não conhece fica aqui, num arquivo que ela nunca abre.
//
// Pelo mesmo motivo, este arquivo nunca perde o que ele próprio não conhece: ao regravá-lo, cada
// marca sai com os campos que vieram do disco, mesmo os de uma versão mais nova.
import type { Card } from "./board";
import { ehPrioridade } from "./prioridade";

/** Nome do arquivo, ao lado de `kanban.json`, na pasta do usuário. */
export const ARQUIVO = "kanban-marcas.json";

/** Uma linha do arquivo: o id do cartão e as marcas dele, inclusive as que esta versão não conhece. */
export type Marca = { id: string } & Record<string, unknown>;

/** Os campos do cartão que moram aqui, e o que vale em cada um. O resto do arquivo passa intacto. */
const CAMPOS: Record<string, (v: unknown) => boolean> = {
  duvida: (v) => v === true,
  prioridade: ehPrioridade,
};
const NOMES = Object.keys(CAMPOS);
const meus = (o: Record<string, unknown>) => Object.fromEntries(NOMES.filter((n) => CAMPOS[n](o[n])).map((n) => [n, o[n]]));
const comoObjeto = (c: Card) => c as unknown as Record<string, unknown>;

/** As marcas guardadas, como estão no disco. Arquivo faltando ou quebrado vale como nenhuma. */
export function lerArquivo(raw: string | null): Marca[] {
  if (!raw) return [];
  try {
    const lista = (JSON.parse(raw) as { cards?: unknown } | null)?.cards;
    if (!Array.isArray(lista)) return [];
    return lista
      .filter((m: unknown): m is Marca => !!m && typeof m === "object" && typeof (m as Marca).id === "string" && !!(m as Marca).id)
      .map((m) => ({ ...m }));
  } catch {
    return [];
  }
}

/**
 * O arquivo pronto para gravar: o que os cartões dizem agora, por cima do que veio do disco.
 * Marca de cartão que não existe mais sai; campo desconhecido de quem continua fica.
 */
export function montarArquivo(cards: Card[], lidas: Marca[]): string {
  const antes = new Map(lidas.map((m) => [m.id, m]));
  const marcas = cards
    .map((c) => {
      const resto = { ...(antes.get(c.id) ?? { id: c.id }) };
      for (const nome of NOMES) delete resto[nome];
      return { ...resto, id: c.id, ...meus(comoObjeto(c)) };
    })
    .filter((m) => Object.keys(m).length > 1);
  return JSON.stringify({ versao: 1, cards: marcas }, null, 2) + "\n";
}

/** Põe nos cartões lidos do `kanban.json` o que estava guardado aqui. */
export function aplicar(cards: Card[], marcas: Marca[]): Card[] {
  const porId = new Map(marcas.map((m) => [m.id, meus(m)]));
  if (!porId.size) return cards;
  return cards.map((c) => {
    const extras = porId.get(c.id);
    return extras && Object.keys(extras).length ? { ...c, ...extras } : c;
  });
}

/** Se o arquivo precisa ser regravado: compara só o que mudaria nele. */
export const mudou = (antes: Card[], agora: Card[]) => resumo(antes) !== resumo(agora);
const resumo = (cards: Card[]) =>
  JSON.stringify(cards.map((c) => ({ id: c.id, ...meus(comoObjeto(c)) })).filter((m) => Object.keys(m).length > 1));
