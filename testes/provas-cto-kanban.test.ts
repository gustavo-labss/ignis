// Provas do CTO IGNIS para o Kanban, do jeito que ele as escreveu. Cada teste diz o que deveria
// acontecer: as setas levam o cartão de ponta a ponta do quadro e o arquivo de marcas que não deu
// para ler nunca é regravado por cima.
// A prova de M3 (a mesma dúvida mandada duas vezes pelo bot) saiu: o bot não abre mais cartão.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { createElement, isValidElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { createServer, type ViteDevServer } from "vite";
import "./ambiente.ts";

(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
  metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
  transformCallback: () => 0,
  invoke: () => Promise.resolve(null),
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
before(async () => {
  vite = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  b = (await vite.ssrLoadModule("/src/board.ts")) as typeof b;
  d = (await vite.ssrLoadModule("/src/duvidas.ts")) as typeof d;
  m = (await vite.ssrLoadModule("/src/marcas.ts")) as typeof m;
  k = (await vite.ssrLoadModule("/src/Kanban.tsx")) as typeof k;
});
after(() => vite.close());

type Card = import("../src/board").Card;
type Botao = { "aria-label"?: string; disabled?: boolean; onClick?: () => void; children?: ReactNode };

/** Desenha a tela Kanban de verdade com um quadro na memória e devolve o botão pedido. */
function botao(quadro: { cards: Card[] }, comeca: string, termina: string): Botao {
  let achado: Botao | undefined;
  const olhar = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(olhar);
    if (!isValidElement<Botao>(n)) return;
    const rotulo = n.props["aria-label"] ?? "";
    if (rotulo.startsWith(comeca) && rotulo.endsWith(termina)) achado = n.props;
    olhar(n.props.children);
  };
  const board = {
    cards: quadro.cards, error: null, ready: true, esperando: 0, projeto: "p", add: () => true,
    update: (f: (c: Card[]) => Card[]) => ((quadro.cards = f(quadro.cards)), true),
  };
  const Espia = () => {
    olhar(k.Kanban({ board } as unknown as Parameters<typeof k.Kanban>[0]));
    return null;
  };
  renderToString(createElement(Espia));
  assert.ok(achado, `não achei o botão ${comeca} ... ${termina}`);
  return achado;
}

function andar(coluna: Partial<Card>, para: "a próxima coluna" | "a coluna anterior", vezes: number): string[] {
  const quadro = { cards: [b.makeCard({ title: "T", ...coluna })] };
  const passou: string[] = [d.colunaDe(quadro.cards[0])];
  for (let i = 0; i < vezes; i++) {
    const alvo = botao(quadro, "Mover", para);
    if (alvo.disabled) break;
    alvo.onClick!();
    passou.push(d.colunaDe(quadro.cards[0]));
  }
  return passou;
}

test("A1: com a seta → o cartão sai de Fazendo e chega a Concluído", () => {
  const passou = andar({ column: "doing" }, "a próxima coluna", 6);
  assert.ok(passou.includes("done"), passou.join(" → "));
});

test("A1: com a seta ← o cartão sai de Concluído e chega a A fazer", () => {
  const passou = andar({ column: "done" }, "a coluna anterior", 6);
  assert.ok(passou.includes("todo"), passou.join(" → "));
});

test("M1: arquivo de marcas quebrado não é apagado pela próxima mudança", () => {
  const cards = [b.makeCard({ title: "um" }), b.makeCard({ title: "dois" }), b.makeCard({ title: "três" })];
  const inteiro = m.montarArquivo([{ ...cards[0], duvida: true }, { ...cards[1], prioridade: "P1" }, cards[2]], []);
  const quebrado = inteiro.slice(0, -4);
  // O mesmo caminho de useKanban: ler, aplicar, mudar um cartão, montar o arquivo.
  const lidas = m.lerArquivo(quebrado);
  const naTela = m.aplicar(cards, lidas);
  const depois = m.montarArquivo(naTela.map((c) => (c.id === cards[2].id ? { ...c, prioridade: "P3" as const } : c)), lidas);
  assert.ok(depois.includes(cards[0].id) && depois.includes(cards[1].id), `sobrou só: ${depois}`);
});

test("M1: campo de fora dos cards e versão maior continuam ao regravar", () => {
  const c = b.makeCard({ title: "um", prioridade: "P1" });
  const deOutraVersao = JSON.stringify({ versao: 2, ordem: ["x"], cards: [{ id: c.id, prioridade: "P2", cor: "azul" }] });
  const v = JSON.parse(m.montarArquivo([c], m.lerArquivo(deOutraVersao)));
  assert.equal(v.cards[0].cor, "azul");
  assert.deepEqual({ versao: v.versao, ordem: v.ordem }, { versao: 2, ordem: ["x"] });
});

