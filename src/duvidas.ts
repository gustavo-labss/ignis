// A coluna Dúvidas do Kanban: as tarefas que pararam esperando uma resposta do usuário.
//
// Por que num arquivo à parte: uma versão antiga do IGNIS não conhece esta coluna. Se a marca
// fosse um campo ou um nome de coluna dentro de `kanban.json`, bastava ela abrir e salvar o
// quadro para a marca sumir, porque ela só regrava os campos que conhece. Então o cartão continua
// em `kanban.json` na coluna em que estava (A fazer, Fazendo...) e o que ela não conhece fica em
// `kanban-marcas.json`, um arquivo que a versão antiga nunca abre. Ela mostra e grava os cartões
// como sempre, e a coluna Dúvidas continua inteira quando o IGNIS novo abre de novo.
//
// Pelo mesmo motivo, este arquivo nunca perde o que ele próprio não conhece: ao regravá-lo, cada
// marca sai com os campos que vieram do disco, mesmo os de uma versão mais nova.
import { invoke } from "@tauri-apps/api/core";
import { COLUMNS } from "./board";
import type { Card, ColumnId } from "./board";

export const DUVIDAS = "duvidas";
export type ColunaDoQuadro = ColumnId | typeof DUVIDAS;

/** As colunas do quadro, na ordem da tela: Dúvidas fica entre Fazendo e Em revisão. */
export const COLUNAS_DO_QUADRO: { id: ColunaDoQuadro; label: string }[] = [
  ...COLUMNS.slice(0, 2),
  { id: DUVIDAS, label: "Dúvidas" },
  ...COLUMNS.slice(2),
];

/** Nome do arquivo, ao lado de `kanban.json`, na pasta do usuário. */
export const ARQUIVO = "kanban-marcas.json";

/** Uma linha do arquivo: o id do cartão e as marcas dele, inclusive as que esta versão não conhece. */
export type Marca = { id: string } & Record<string, unknown>;

export const colunaDe = (c: Card): ColunaDoQuadro => (c.duvida ? DUVIDAS : c.column);

/**
 * O que muda num cartão ao cair nesta coluna. Entrar em Dúvidas não mexe na coluna guardada:
 * sair de lá sem escolher destino devolve o cartão ao lugar de onde veio.
 */
export const mudarPara = (coluna: ColunaDoQuadro): Partial<Card> =>
  coluna === DUVIDAS ? { duvida: true } : { duvida: false, column: coluna };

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
    .map(({ id, duvida }) => {
      const { duvida: _antigo, ...resto } = antes.get(id) ?? { id };
      return { ...resto, id, ...(duvida ? { duvida: true } : {}) };
    })
    .filter((m) => Object.keys(m).length > 1);
  return JSON.stringify({ versao: 1, cards: marcas }, null, 2) + "\n";
}

/** Marca, nos cartões lidos, os que estão na coluna Dúvidas. */
export function aplicar(cards: Card[], marcas: Marca[]): Card[] {
  const esperando = new Set(marcas.filter((m) => m.duvida === true).map((m) => m.id));
  return esperando.size ? cards.map((c) => (esperando.has(c.id) ? { ...c, duvida: true } : c)) : cards;
}

/** Se o arquivo precisa ser regravado: compara só o que mudaria nele. */
export const mudou = (antes: Card[], agora: Card[]) => resumo(antes) !== resumo(agora);
const resumo = (cards: Card[]) => cards.filter((c) => c.duvida).map((c) => c.id).join("\n");

/** Quantas esperam resposta agora, em qualquer projeto. Tarefa arquivada não conta. */
export const quantasEsperam = (cards: Card[]) => cards.filter((c) => c.duvida && !c.archived).length;

export const aviso = (quantas: number) =>
  quantas === 1 ? "1 dúvida espera a sua resposta no Kanban." : `${quantas} dúvidas esperam a sua resposta no Kanban.`;

/** Número no ícone do aplicativo. Zero tira o aviso; `subiu` pede atenção para a janela. */
export const avisarNoIcone = (quantas: number, subiu: boolean) =>
  void invoke("duvidas_no_icone", { quantas, subiu }).catch(() => {});

// ---------- O que os bots mandam para cá ----------

/** O que o bot escreve na resposta quando precisa de uma resposta do usuário para seguir. */
export const REGRA_DOS_BOTS =
  '- Se faltar uma resposta do usuário para seguir, mande a pergunta para a coluna Dúvidas do Kanban: <duvida titulo="a pergunta em poucas palavras">o que você precisa saber, com as opções e a sua recomendação</duvida>. Uma por assunto, e siga com o que não depende dela.';

/** Uma passada só: o que estiver dentro de trecho de código é texto dele, não pedido. */
const BLOCO = /(```[\s\S]*?```|`[^`\n]*`)|<duvida\s*([^>]*)>([\s\S]*?)<\/duvida>/g;
const atributo = (s: string, nome: string) => s.match(new RegExp(`(?:^|\\s)${nome}\\s*=\\s*"([^"]*)"`))?.[1].trim() ?? "";

export type Pergunta = { titulo: string; texto: string };

/**
 * Tira as dúvidas do texto e entrega cada uma a `abrir`. O bloco que não virou cartão (quadro
 * ainda fechado, arquivo quebrado) continua escrito na resposta, para o usuário ler mesmo assim.
 * Sem título, a primeira linha vira o título.
 */
export function separarPerguntas(resposta: string, abrir: (p: Pergunta) => boolean): string {
  return resposta
    .replace(BLOCO, (tudo, codigo: string | undefined, attrs: string, corpo: string) => {
      if (codigo) return tudo;
      const dentro = corpo.trim();
      if (!dentro) return tudo;
      const titulo = atributo(attrs, "titulo") || dentro.split("\n")[0].slice(0, 120);
      return abrir({ titulo, texto: dentro }) ? "" : tudo;
    })
    .trim();
}

/** Quem cria o cartão: o quadro da janela principal se registra aqui ao abrir. Devolve se conseguiu. */
let criar: ((p: Pergunta) => boolean) | null = null;
export function registrarQuadro(f: (p: Pergunta) => boolean) {
  criar = f;
  return () => {
    if (criar === f) criar = null;
  };
}

/** Tira as dúvidas da resposta do bot e abre um cartão para cada uma. Sem quadro, o texto fica como está. */
export const separarDaResposta = (resposta: string): string => (criar ? separarPerguntas(resposta, criar) : resposta);
