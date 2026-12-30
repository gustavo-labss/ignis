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

/** Arquivo maior que isto não é lido: o quadro inteiro já não sincroniza nesse tamanho. */
const LIMITE = 900_000;
/** Id de cartão é curto (ver `newId` em src/board.ts). Linha com id comprido não é deste arquivo. */
const LIMITE_DO_ID = 64;

const ehMarca = (m: unknown): m is Marca =>
  !!m && typeof m === "object" && typeof (m as Marca).id === "string" && !!(m as Marca).id;

/** O que o arquivo tinha fora de `cards`, preso à lista lida para a regravação não o perder. */
const FORA = "__foraDosCards";
const comFora = (marcas: Marca[], fora: Record<string, unknown>): Marca[] =>
  Object.defineProperty(marcas, FORA, { value: fora, enumerable: false, configurable: true });
const foraDos = (lidas: Marca[]): Record<string, unknown> =>
  ((lidas as Marca[] & { [FORA]?: Record<string, unknown> })[FORA] ?? {});

/** O que veio do arquivo: as marcas aproveitadas e, quando ele não deu para ler, o aviso ao usuário. */
export type Lidas = { marcas: Marca[]; aviso: string | null };

// O nome do arquivo já vem na primeira frase de cada aviso; aqui ele seria a segunda vez.
const NAO_SALVA = "Dúvidas e prioridades mudadas agora não ficam salvas.";

/** As marcas guardadas, como estão no disco. Arquivo faltando ou quebrado vale como nenhuma. */
export const lerArquivo = (raw: string | null): Marca[] => lerTexto(raw).marcas;

/**
 * Lê o texto do arquivo sem nunca jogar fora o que sobrou: quebrado, ele ainda entrega os cartões
 * que dá para ler e devolve o aviso. Quem recebe um aviso não pode regravar o arquivo por cima.
 */
export function lerTexto(raw: string | null): Lidas {
  // Só o arquivo que não existe abre calado. O que existe e está vazio, ou só com espaços, conta
  // como quebrado: alguém de fora o esvaziou e as marcas que havia nele ainda estão nos outros
  // computadores. Sem aviso, a primeira mudança daqui regravaria o arquivo e apagaria todas elas.
  if (raw === null) return { marcas: [], aviso: null };
  if (!raw.trim()) return { marcas: [], aviso: `O ${ARQUIVO} está vazio. ${NAO_SALVA}` };
  if (raw.length > LIMITE) return { marcas: [], aviso: `O ${ARQUIVO} está grande demais para ser lido. ${NAO_SALVA}` };
  const inteiro = tentar(raw);
  if (inteiro && Array.isArray(inteiro.cards)) {
    const { cards, ...fora } = inteiro;
    const lista = (cards as unknown[]).filter(ehMarca);
    const curtas = lista.filter((m) => m.id.length <= LIMITE_DO_ID);
    return {
      marcas: comFora(curtas.map((m) => ({ ...m })), fora),
      aviso: curtas.length < lista.length ? `O ${ARQUIVO} tem linhas que não são de um cartão daqui. ${NAO_SALVA}` : null,
    };
  }
  // Nem JSON inteiro nem a lista de cartões: aproveita cada cartão que ainda dá para ler.
  const salvos = new Map<string, Marca>();
  for (const pedaco of objetosInteiros(raw)) {
    const o = tentar(pedaco);
    if (ehMarca(o) && o.id.length <= LIMITE_DO_ID && !salvos.has(o.id)) salvos.set(o.id, { ...o });
  }
  return { marcas: [...salvos.values()], aviso: `Não consegui ler o ${ARQUIVO} inteiro. ${NAO_SALVA}` };
}

/**
 * Lê o arquivo do disco sem derrubar o quadro: sem permissão, em outra codificação ou quebrado,
 * o quadro abre do mesmo jeito e o usuário recebe um aviso dizendo o nome do arquivo.
 */
export async function lerDoDisco(ler: (nome: string) => Promise<string | null>): Promise<Lidas> {
  try {
    return lerTexto(await ler(ARQUIVO));
  } catch (e) {
    return { marcas: [], aviso: `Não consegui ler o ${ARQUIVO}: ${e instanceof Error ? e.message : String(e)}. ${NAO_SALVA}` };
  }
}

const tentar = (texto: string): Record<string, unknown> | null => {
  try {
    const v: unknown = JSON.parse(texto);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

/**
 * Cada `{...}` que fecha no texto, do que começa antes para o que começa depois. O arquivo cortado
 * no meio não fecha a chave de fora, mas os cartões dentro dele continuam inteiros.
 *
 * Só os três níveis de fora: o arquivo, a lista `cards` e o cartão. Marca de cartão é rasa, então
 * nada se perde — e um arquivo cheio de chaves dentro de chaves não trava mais a janela, porque
 * cada chave aninhada deixava de ser um pedaço de texto copiado inteiro.
 */
function objetosInteiros(texto: string): string[] {
  const achados: [number, number][] = [];
  const abertos: number[] = [];
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === "\\") i++;
      else if (c === '"') aspas = false;
      continue;
    }
    if (c === '"') aspas = true;
    else if (c === "{") abertos.push(i);
    else if (c === "}" && abertos.length) {
      const de = abertos.pop() as number;
      if (abertos.length < 3) achados.push([de, i + 1]);
    }
  }
  return achados.sort((a, b) => a[0] - b[0]).map(([de, ate]) => texto.slice(de, ate));
}

/**
 * O arquivo pronto para gravar: o que os cartões dizem agora, por cima do que veio do disco.
 * Marca de cartão que não existe mais sai; campo desconhecido de quem continua fica, e o que o
 * arquivo trazia fora dos cartões (inclusive uma versão mais nova) continua como estava.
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
  return JSON.stringify({ versao: 1, ...foraDos(lidas), cards: marcas }, null, 2) + "\n";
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

