// Kanban e daily: ficam na pasta do usuário e são os mesmos em qualquer projeto.
import { invoke } from "@tauri-apps/api/core";
import { toLf } from "./platform";
import type { Prioridade } from "./prioridade";

export const readBoard = (name: string) => invoke<string | null>("board_read", { name });
export const writeBoard = (name: string, content: string) => invoke<void>("board_write", { name, content });
/** Guarda a imagem de uma tarefa e devolve o caminho dela. */
export const gravarImagemDoCard = (nome: string, base64: string) => invoke<string>("kanban_anexo_gravar", { nome, base64 });
export const lerImagemDoCard = (caminho: string) => invoke<string>("kanban_anexo_ler", { caminho });

// ---------- Kanban ----------

export const COLUMNS = [
  { id: "todo", label: "A fazer" },
  { id: "doing", label: "Fazendo" },
  { id: "review", label: "Em revisão" },
  { id: "done", label: "Concluído" },
] as const;
export type ColumnId = (typeof COLUMNS)[number]["id"];

export const KINDS = [
  { id: "feature", label: "Funcionalidade" },
  { id: "bug", label: "Bug" },
  { id: "refactor", label: "Refatoração" },
  { id: "docs", label: "Documentação" },
] as const;
export type KindId = (typeof KINDS)[number]["id"];

export type Card = {
  id: string;
  title: string;
  description: string;
  kind: KindId;
  branch: string;
  column: ColumnId;
  archived: boolean;
  /** Nome da pasta do projeto; vazio quando a tarefa não é de nenhum. */
  project: string;
  /** Caminho das imagens da tarefa, em ~/.config/ignis/anexos-kanban. Ausente quando não há nenhuma. */
  anexos?: string[];
  /** Está na coluna Dúvidas, esperando resposta. Fica em `kanban-marcas.json`, não aqui (ver src/marcas.ts). */
  duvida?: boolean;
  /** P1, P2 ou P3. Ausente quando não foi escolhida. Também fica em `kanban-marcas.json`. */
  prioridade?: Prioridade;
};
export type NewCard = Pick<Card, "title"> & Partial<Omit<Card, "id" | "title">>;

const text = (v: unknown) => (typeof v === "string" ? v : "");
const caminhos = (v: unknown) => (Array.isArray(v) ? v.filter((c): c is string => typeof c === "string" && !!c) : []);
/** O campo `anexos` pronto para entrar num cartão: sem imagem, nem o campo vai. */
export const comImagens = (v: unknown): Pick<Card, "anexos"> => (caminhos(v).length ? { anexos: caminhos(v) } : {});
const pick = <T extends string>(list: readonly { id: T }[], v: unknown): T =>
  list.find((i) => i.id === v)?.id ?? list[0].id;

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export const makeCard = (c: NewCard): Card => ({
  id: newId(),
  title: c.title.trim(),
  description: c.description ?? "",
  kind: c.kind ?? "feature",
  branch: c.branch ?? "",
  column: c.column ?? "todo",
  archived: false,
  project: c.project ?? "",
  ...comImagens(c.anexos),
  ...(c.duvida ? { duvida: true } : {}),
  ...(c.prioridade ? { prioridade: c.prioridade } : {}),
});

/** Falha se o arquivo estiver quebrado (ex.: conflito de merge), para não gravar por cima. */
export function parseKanban(raw: string | null): Card[] {
  if (raw === null) return [];
  const cards = (JSON.parse(raw) as { cards?: unknown } | null)?.cards;
  if (!Array.isArray(cards)) throw new Error("formato inesperado");
  return cards.map((c: Record<string, unknown>) => ({
    id: text(c?.id) || newId(),
    title: text(c?.title) || "(sem título)",
    description: text(c?.description),
    kind: pick(KINDS, c?.kind),
    branch: text(c?.branch),
    column: pick(COLUMNS, c?.column),
    archived: c?.archived === true,
    project: text(c?.project),
    ...comImagens(c?.anexos),
  }));
}

/** `duvida` e `prioridade` ficam fora: são as marcas do cartão que não moram aqui (ver src/marcas.ts). */
export const formatKanban = (cards: Card[]) =>
  JSON.stringify({ version: 1, cards: cards.map(({ duvida: _duvida, prioridade: _prioridade, ...c }) => c) }, null, 2) + "\n";

/** Move o cartão, com a mudança que a coluna de destino pede, antes de `beforeId` ou no fim. */
export function moveCard(cards: Card[], id: string, mudanca: Partial<Card>, beforeId?: string): Card[] {
  const card = cards.find((c) => c.id === id);
  if (!card || id === beforeId) return cards;
  const rest = cards.filter((c) => c.id !== id);
  const at = beforeId ? rest.findIndex((c) => c.id === beforeId) : -1;
  rest.splice(at < 0 ? rest.length : at, 0, { ...card, ...mudanca });
  return rest;
}

// ---------- Daily ----------

export const SECTIONS = [
  { id: "ontem", label: "Ontem", hint: "O que foi feito" },
  { id: "hoje", label: "Hoje", hint: "O que vai ser feito" },
  { id: "impedimentos", label: "Impedimentos", hint: "O que está travando" },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];
/** `extra` guarda o que alguém escreveu antes da primeira seção, para não se perder. */
export type DailyDoc = Record<SectionId, string> & { extra: string };

export const emptyDaily = (): DailyDoc => ({ ontem: "", hoje: "", impedimentos: "", extra: "" });

export function parseDaily(raw: string | null): DailyDoc {
  const doc = emptyDaily();
  if (!raw) return doc;
  let current: keyof DailyDoc = "extra";
  const lines: Record<keyof DailyDoc, string[]> = { ontem: [], hoje: [], impedimentos: [], extra: [] };
  for (const line of toLf(raw).split("\n")) {
    const section = SECTIONS.find((s) => line.trim() === `## ${s.label}`);
    if (section) current = section.id;
    else if (!(current === "extra" && /^# Daily \d{4}-\d{2}-\d{2}$/.test(line.trim()))) lines[current].push(line);
  }
  for (const key of Object.keys(lines) as (keyof DailyDoc)[]) {
    doc[key] = lines[key].join("\n").replace(/^\n+|\n+$/g, "");
  }
  return doc;
}

export function formatDaily(date: string, doc: DailyDoc): string {
  const parts = [`# Daily ${date}`];
  if (doc.extra) parts.push(doc.extra);
  for (const s of SECTIONS) parts.push(`## ${s.label}`, ...(doc[s.id] ? [doc[s.id]] : []));
  return parts.join("\n\n") + "\n";
}

/** Data local em AAAA-MM-DD (toISOString usaria UTC e erraria o dia à noite). */
export function isoDate(d: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

export function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return isoDate(new Date(y, m - 1, d + days));
}

export function longDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
}

/** Junta duas dailies do mesmo dia, seção por seção, sem repetir o que já está na primeira. */
export function juntarDaily(date: string, atual: string | null, outra: string): string {
  const a = parseDaily(atual);
  const b = parseDaily(outra);
  for (const s of [...SECTIONS.map((x) => x.id), "extra" as const]) {
    if (b[s] && !a[s].includes(b[s])) a[s] = a[s] ? `${a[s]}\n${b[s]}` : b[s];
  }
  return formatDaily(date, a);
}

// ---------- Anotações ----------

/** A primeira linha escrita é o título, sem as marcas de Markdown. */
export const tituloDaNota = (texto: string) =>
  texto.split("\n").map((l) => l.replace(/^[#\-*\s]+/, "").trim()).find(Boolean) ?? "Nova anotação";

// ---------- Conteúdo antigo ----------

/**
 * Até a 0.1, kanban e daily ficavam dentro de cada projeto. Ao abrir um deles pela primeira vez,
 * junta o que havia lá com o que já existe, sem apagar nada. Devolve true se trouxe algo.
 */
export async function trazerConteudoAntigo(projeto: string): Promise<boolean> {
  const antigo = await invoke<[string, string][] | null>("board_old");
  if (!antigo) return false;
  for (const [nome, texto] of antigo) {
    const atual = await readBoard(nome);
    if (nome === "kanban.json") {
      const cards = parseKanban(atual);
      const novos = parseKanban(texto).filter((c) => !cards.some((x) => x.id === c.id));
      if (novos.length) await writeBoard(nome, formatKanban([...cards, ...novos.map((c) => ({ ...c, project: c.project || projeto }))]));
      continue;
    }
    await writeBoard(nome, juntarDaily(nome.slice(6, 16), atual, texto));
  }
  await invoke("board_old_done");
  return antigo.length > 0;
}
