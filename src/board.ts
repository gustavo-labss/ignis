// Formatos dos arquivos em .icarus/ (kanban.json e daily/AAAA-MM-DD.md).
import { invoke } from "@tauri-apps/api/core";
import { toLf } from "./platform";

export const readBoard = (root: string, name: string) =>
  invoke<string | null>("board_read", { root, name });
export const writeBoard = (root: string, name: string, content: string) =>
  invoke<void>("board_write", { root, name, content });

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
};
export type NewCard = Pick<Card, "title"> & Partial<Omit<Card, "id" | "title">>;

const text = (v: unknown) => (typeof v === "string" ? v : "");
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
  }));
}

export const formatKanban = (cards: Card[]) => JSON.stringify({ version: 1, cards }, null, 2) + "\n";

/** Move o cartão para a coluna, antes de `beforeId` ou no fim. */
export function moveCard(cards: Card[], id: string, column: ColumnId, beforeId?: string): Card[] {
  const card = cards.find((c) => c.id === id);
  if (!card || id === beforeId) return cards;
  const rest = cards.filter((c) => c.id !== id);
  const at = beforeId ? rest.findIndex((c) => c.id === beforeId) : -1;
  rest.splice(at < 0 ? rest.length : at, 0, { ...card, column });
  return rest;
}

/** Tarefas sugeridas pelo bot num bloco ```kanban. Devolve também o texto sem os blocos. */
export function extractSuggestions(reply: string): { body: string; cards: NewCard[] } {
  const cards: NewCard[] = [];
  const body = reply.replace(/```kanban\s*\n([\s\S]*?)```/g, (whole, json: string) => {
    try {
      const list: unknown = JSON.parse(json);
      if (!Array.isArray(list)) return whole;
      for (const c of list as Record<string, unknown>[]) {
        if (!text(c?.title).trim()) continue;
        cards.push({ title: text(c.title), description: text(c.description), kind: pick(KINDS, c.kind) });
      }
      return "";
    } catch {
      return whole;
    }
  });
  return { body: body.trim(), cards };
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
