// As três barras da janela e o que há em cada uma. O item do menu principal abre no meio; o das barras
// laterais abre na coluna daquele lado. Um item está em uma barra só, ou em nenhuma (removido).
import { useSyncExternalStore } from "react";

export const BARRAS = [
  { id: "principal", nome: "Menu principal" },
  { id: "esquerda", nome: "Barra da esquerda" },
  { id: "direita", nome: "Barra da direita" },
] as const;
export type BarraId = (typeof BARRAS)[number]["id"];
export type LadoId = Exclude<BarraId, "principal">;

const PADRAO = {
  principal: ["editor", "terminals", "graph", "kanban", "notas", "bots", "quadros"],
  esquerda: ["pasta", "arquivos"],
  direita: ["git", "claude"],
} as const satisfies Record<BarraId, readonly string[]>;
/** Tudo o que pode ir para uma barra. "pasta" é uma ação (abrir pasta); o resto são telas. */
export type ItemId = (typeof PADRAO)[BarraId][number];
export type VisaoId = Exclude<ItemId, "pasta">;
export const ITENS: ItemId[] = Object.values(PADRAO).flat();
export const ehVisao = (id: ItemId): id is VisaoId => id !== "pasta";

type Estado = {
  itens: Record<BarraId, ItemId[]>;
  /** Tela aberta em cada coluna; null com ela recolhida. */
  aberta: Record<LadoId, VisaoId | null>;
};

const KEY = "ignis.barras";
const novo = (): Estado => ({
  itens: { principal: [...PADRAO.principal], esquerda: [...PADRAO.esquerda], direita: [...PADRAO.direita] },
  aberta: { esquerda: "arquivos", direita: "git" },
});

/** Só entra o que existe, uma vez. Um item que apareceu numa versão nova vai para a barra padrão dele. */
export function arrumar(salvo: unknown): Estado {
  const s = salvo as { itens?: Record<string, unknown>; aberta?: Record<string, unknown>; conhecidos?: unknown } | null;
  if (!s?.itens) return novo();
  const vistos = new Set<string>();
  const lista = (b: BarraId) => {
    const l = s.itens![b];
    return (Array.isArray(l) ? l : []).filter((i): i is ItemId => ITENS.includes(i) && !vistos.has(i) && !!vistos.add(i));
  };
  const itens = { principal: lista("principal"), esquerda: lista("esquerda"), direita: lista("direita") };
  // Até a 0.7.0, Abrir pasta ficava embaixo de Arquivos. Quem não mexeu na barra recebe a ordem nova.
  if (itens.esquerda.join() === "arquivos,pasta") itens.esquerda.reverse();
  const conhecidos = Array.isArray(s.conhecidos) ? s.conhecidos : ITENS;
  for (const { id: b } of BARRAS) itens[b].push(...PADRAO[b].filter((i) => !vistos.has(i) && !conhecidos.includes(i)));
  const aberta = (b: LadoId) => (itens[b].find((i) => i === s.aberta?.[b] && ehVisao(i)) as VisaoId | undefined) ?? null;
  return { itens, aberta: { esquerda: aberta("esquerda"), direita: aberta("direita") } };
}

function ler(): Estado {
  try {
    return arrumar(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return novo();
  }
}

let atual = ler();
const ouvintes = new Set<() => void>();
// As barras vieram da conta ou mudaram noutra janela.
window.addEventListener("storage", (e) => {
  if (e.key !== KEY) return;
  atual = ler();
  ouvintes.forEach((f) => f());
});
function guardar(e: Estado) {
  atual = e;
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...e, conhecidos: ITENS }));
  } catch {
    // Sem armazenamento, vale só até fechar.
  }
  ouvintes.forEach((f) => f());
}
export const useBarras = () =>
  useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => atual,
  );

export const barraDe = (id: ItemId): BarraId | null => BARRAS.find((b) => atual.itens[b.id].includes(id))?.id ?? null;

/** Põe o item no fim de uma barra, tirando da outra; `null` remove. Numa lateral, ele já abre ali. */
export function porNaBarra(id: ItemId, barra: BarraId | null) {
  const sem = (l: ItemId[]) => l.filter((i) => i !== id);
  const itens = { principal: sem(atual.itens.principal), esquerda: sem(atual.itens.esquerda), direita: sem(atual.itens.direita) };
  const aberta = { ...atual.aberta };
  for (const lado of ["esquerda", "direita"] as const) {
    if (aberta[lado] === id) aberta[lado] = itens[lado].find(ehVisao) ?? null;
  }
  if (barra) itens[barra] = [...itens[barra], id];
  if (barra && barra !== "principal" && ehVisao(id)) aberta[barra] = id;
  guardar({ itens, aberta });
}

/** Abre uma tela na coluna, ou recolhe com `null`. */
export const abrirNoLado = (lado: LadoId, id: VisaoId | null) => guardar({ ...atual, aberta: { ...atual.aberta, [lado]: id } });

export const restaurarBarras = () => guardar(novo());
