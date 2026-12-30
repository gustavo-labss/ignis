// Terceira revisão do CTO IGNIS para o Kanban (6b8b8dc): duas mudanças no ar e uma gravação que falha. Copie para `testes/` e rode com node --test.
// Roda o `useKanban` de verdade, com um disco falso que demora, sem navegador.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import React from "react";
import { createServer, type ViteDevServer } from "vite";
import "./ambiente.ts";

const disco = new Map<string, string>();
/** Qual gravação de cada arquivo falha, contando de 1 a partir de `abrir`. */
let falhar: Record<string, number[]> = {};
let pedidas: Record<string, number> = {};
let icone: { quantas: number; subiu: boolean }[] = [];
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
  metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
  transformCallback: () => 0,
  invoke: async (cmd: string, a: Record<string, never>) => {
    if (cmd === "duvidas_no_icone") return void icone.push(a as never);
    const n = cmd === "board_write" ? (pedidas[a.name] = (pedidas[a.name] ?? 0) + 1) : 0;
    await espera(5);
    if (cmd === "board_read") return disco.get(a.name) ?? null;
    if (cmd !== "board_write") return null;
    if (falhar[a.name]?.includes(n)) throw new Error("disco cheio");
    disco.set(a.name, a.content);
  },
};
(globalThis as Record<string, unknown>).matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
class Olheiro { observe() {} unobserve() {} disconnect() {} }
Object.assign(globalThis, { IntersectionObserver: Olheiro, ResizeObserver: Olheiro, MutationObserver: Olheiro, HTMLElement: class {}, customElements: { define() {}, get() {} }, addEventListener() {}, removeEventListener() {}, requestAnimationFrame: () => 0 });
Object.assign(document, { querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, removeEventListener() {} });

let vite: ViteDevServer;
let b: typeof import("../src/board");
let d: typeof import("../src/duvidas");
let m: typeof import("../src/marcas");
let k: typeof import("../src/Kanban");
let s: typeof import("../src/sincronia");
before(async () => {
  vite = await createServer({ configFile: false, root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "silent", server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  b = (await vite.ssrLoadModule("/src/board.ts")) as typeof b;
  d = (await vite.ssrLoadModule("/src/duvidas.ts")) as typeof d;
  m = (await vite.ssrLoadModule("/src/marcas.ts")) as typeof m;
  k = (await vite.ssrLoadModule("/src/Kanban.tsx")) as typeof k;
  s = (await vite.ssrLoadModule("/src/sincronia.ts")) as typeof s;
});
after(() => vite.close());

/** O mínimo do React para um hook só: guarda estado e refs, e roda os efeitos quando as dependências mudam. */
function montar<T>(usar: () => T) {
  const casas: { v?: unknown; deps?: unknown[] }[] = [];
  let i = 0, suja = false, valor: T;
  const efeitos: (() => void)[] = [];
  const mudou = (a?: unknown[], c?: unknown[]) => !a || !c || a.some((x, n) => !Object.is(x, c[n]));
  const H = {
    useState: (ini: unknown) => {
      const c = (casas[i++] ??= { v: typeof ini === "function" ? (ini as () => unknown)() : ini });
      return [c.v, (n: unknown) => { const x = typeof n === "function" ? (n as (v: unknown) => unknown)(c.v) : n; if (!Object.is(x, c.v)) { c.v = x; suja = true; queueMicrotask(desenhar); } }];
    },
    useRef: (ini: unknown) => (casas[i++] ??= { v: { current: ini } }).v,
    useCallback: (f: unknown, deps: unknown[]) => { const c = (casas[i++] ??= {}); if (mudou(c.deps, deps)) Object.assign(c, { v: f, deps }); return c.v; },
    useEffect: (f: () => unknown, deps?: unknown[]) => { const c = (casas[i++] ??= {}); if (mudou(c.deps, deps)) { c.deps = deps; efeitos.push(() => { (c.v as (() => void) | undefined)?.(); c.v = f(); }); } },
  };
  const dentro = (React as unknown as Record<string, { H: unknown }>).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  function desenhar(primeira = false) {
    if (!suja && !primeira) return;
    suja = false; i = 0;
    const antes = dentro.H; dentro.H = H;
    try { valor = usar(); } finally { dentro.H = antes; }
    efeitos.splice(0).forEach((f) => f());
  }
  desenhar(true);
  return () => valor;
}
type Card = import("../src/board").Card;
async function abrir(cards: Card[], marcas?: string) {
  falhar = {}; pedidas = {}; icone = []; disco.clear();
  disco.set("kanban.json", b.formatKanban(cards));
  disco.set("kanban-marcas.json", marcas ?? m.montarArquivo(cards, []));
  const q = montar(() => k.useKanban("p", 0, () => {}));
  await espera(40);
  assert.equal(q().ready, true, String(q().error));
  return q;
}
const noDisco = () => m.aplicar(b.parseKanban(disco.get("kanban.json")!), m.lerArquivo(disco.get("kanban-marcas.json")!));
const mover = (q: () => ReturnType<typeof k.useKanban>, id: string, para: Parameters<typeof d.mudarPara>[0]) => q().update((p) => b.moveCard(p, id, d.mudarPara(para)));

const Q = "kanban.json", M = "kanban-marcas.json";
const titulo = (q: () => ReturnType<typeof k.useKanban>, t: string) => q().update((p) => p.map((x) => ({ ...x, title: t })));
const naTela = (q: () => ReturnType<typeof k.useKanban>) => q().cards.map((c) => [d.colunaDe(c), c.title]);
const gravado = () => noDisco().map((c) => [d.colunaDe(c), c.title]);
async function comeco() {
  const c = b.makeCard({ title: "T", column: "doing" });
  return { c, q: await abrir([c]) };
}

for (const arquivo of [M, Q]) {
  test(`duas marcas no ar, ${arquivo}: falha só a primeira`, async () => {
    const { c, q } = await comeco();
    falhar = { [arquivo]: [1] };
    mover(q, c.id, "duvidas"); mover(q, c.id, "review");
    await espera(80);
    assert.deepEqual(gravado(), naTela(q));
  });
  test(`duas marcas no ar, ${arquivo}: falha só a segunda, e a mudança seguinte conserta`, async () => {
    const { c, q } = await comeco();
    falhar = { [arquivo]: [2] };
    mover(q, c.id, "duvidas"); mover(q, c.id, "review");
    await espera(80);
    titulo(q, "outro");
    await espera(80);
    assert.deepEqual(gravado(), naTela(q));
  });
  test(`marca e depois título no ar, ${arquivo}: falha só a primeira`, async () => {
    const { c, q } = await comeco();
    falhar = { [arquivo]: [1] };
    mover(q, c.id, "duvidas"); titulo(q, "outro");
    await espera(80);
    assert.deepEqual(gravado(), naTela(q));
  });
  // Pulada de propósito, sem apagar: fechar depois de uma falha só grava de novo com o "gravar ao
  // fechar" do C4, desde que ele leve junto as marcas. Tirar o `skip` na junção.
  test(`fechar logo depois de uma falha, ${arquivo}: a última mudança chega ao disco`, { skip: "só passa na junção com o C4, que grava de novo ao fechar" }, async () => {
    const { c, q } = await comeco();
    falhar = { [arquivo]: [1] };
    mover(q, c.id, "duvidas");
    await espera(40);
    await s.gravarPendencias();
    assert.deepEqual(gravado(), naTela(q));
  });
}
test("fechar com marca e título no ar: gravarPendencias espera a marca", async () => {
  const { c, q } = await comeco();
  mover(q, c.id, "duvidas"); titulo(q, "outro");
  await s.gravarPendencias();
  assert.deepEqual(gravado(), naTela(q));
});
