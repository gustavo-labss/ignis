import assert from "node:assert/strict";
import { test } from "node:test";

// O mínimo do navegador para o componente carregar no Node. Sem desenhar nada.
const atributos = new WeakMap<object, Map<string, string>>();
class Elemento {
  clientWidth = 24;
  isConnected = true;
  shadowRoot: any = null;
  attachShadow() {
    const classes = new Set<string>();
    const palco = { innerHTML: "", style: { setProperty() {} }, classList: { toggle: (c: string, v: boolean) => (v ? classes.add(c) : classes.delete(c)) }, classes };
    this.shadowRoot = { set innerHTML(_: string) {}, lastElementChild: palco };
    return this.shadowRoot;
  }
  getAttribute(n: string) { return atributos.get(this)?.get(n) ?? null; }
  hasAttribute(n: string) { return atributos.get(this)?.has(n) ?? false; }
  setAttribute(n: string, v: string) {
    if (!atributos.has(this)) atributos.set(this, new Map());
    atributos.get(this)!.set(n, v);
  }
}
Object.assign(globalThis, { HTMLElement: Elemento, customElements: { get: () => undefined, define: () => {} } });
const { IgnisEngrenagem, ficaParada } = await import("../src/ui/ignis-engrenagem.js");

function nova(dele: Record<string, string>, largura = 24) {
  const e = new IgnisEngrenagem() as any;
  e.clientWidth = largura;
  for (const [n, v] of Object.entries(dele)) e.setAttribute(n, v);
  e.connectedCallback();
  return e.shadowRoot.lastElementChild as { innerHTML: string; classes: Set<string> };
}

test("só a pequena que espera ou dorme fica parada", () => {
  for (const estado of ["esperando", "dormindo"] as const) {
    assert.equal(ficaParada(estado, 24), true, estado);
    assert.equal(ficaParada(estado, 96), false, estado);
    assert.ok(nova({ estado }).classes.has("quieta"), estado);
  }
  for (const estado of ["trabalhando", "duvida", "raiva", "feliz"] as const) assert.equal(nova({ estado }).classes.has("quieta"), false, estado);
});

test("escrever a propriedade vale como o atributo (é o que o React faz)", () => {
  const e = new IgnisEngrenagem() as any;
  e.estado = "raiva";
  assert.equal(e.getAttribute("estado"), "raiva");
  assert.equal(e.estado, "raiva");
});

test("cada estado desenha a sua expressão; desconhecido trabalha", () => {
  assert.match(nova({ estado: "duvida" }).innerHTML, /class="marca"/);
  assert.match(nova({ estado: "dormindo" }).innerHTML, /palco calma dormindo/);
  assert.match(nova({ estado: "concluido", tipo: "curiosa" }).innerHTML, /palco curiosa trabalhando/);
});
