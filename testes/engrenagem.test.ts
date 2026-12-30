import assert from "node:assert/strict";
import { test } from "node:test";

// O mínimo do navegador para o componente carregar no Node. Sem desenhar nada.
const atributos = new WeakMap<object, Map<string, string>>();
class Elemento {
  clientWidth = 24;
  isConnected = false;
  shadowRoot = { innerHTML: "", querySelector: () => ({ getContext: () => null }) };
  attachShadow() { return this.shadowRoot; }
  getAttribute(n: string) { return atributos.get(this)?.get(n) ?? null; }
  hasAttribute(n: string) { return atributos.get(this)?.has(n) ?? false; }
  setAttribute(n: string, v: string) {
    if (!atributos.has(this)) atributos.set(this, new Map());
    atributos.get(this)!.set(n, v);
  }
}
class Observador { observe() {} unobserve() {} }
Object.assign(globalThis, {
  HTMLElement: Elemento,
  customElements: { get: () => undefined, define: () => {} },
  matchMedia: () => ({ matches: false, addEventListener: () => {} }),
  document: { addEventListener: () => {} },
  addEventListener: () => {},
  IntersectionObserver: Observador,
  ResizeObserver: Observador,
});
const { IgnisEngrenagem } = await import("../src/ui/ignis-engrenagem.js");

function nova(atributosDele: Record<string, string>, largura = 24) {
  const e = new IgnisEngrenagem() as any;
  e.clientWidth = largura;
  for (const [n, v] of Object.entries(atributosDele)) e.setAttribute(n, v);
  e._look();
  e.spin = e._gira();
  e.awake = e._acorda();
  return e;
}

test("ícone pequeno que não faz nada não pede quadro; trabalhando e grande pedem", () => {
  for (const estado of ["parado", "dormindo", "concluido", "erro"]) assert.equal(nova({ estado })._vivo(), false, estado);
  assert.equal(nova({ estado: "trabalhando" })._vivo(), true);
  assert.equal(nova({ estado: "dormindo" }, 96)._vivo(), true);
});

test("cor clara do tema ganha a cara escura", () => {
  for (const cor of ["#f8f8f2", "#f1fa8c", "#dcdcaa", "#ebcb8b"]) assert.equal(nova({ cor }).d.claro, true, cor);
  // as faixas do tema IGNIS seguem com a cara branca
  for (const cor of ["#5fa6ff", "#5fd6b4", "#f2c078", "#c3a2ff", "#6fd8e8", "#ff7a90"]) assert.equal(nova({ cor }).d.claro, false, cor);
});
