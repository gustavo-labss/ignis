// O losango que carrega: cada estado desenha a sua figura, e só "trabalhando" gira sem parar.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// O mínimo do navegador para o componente carregar no Node. Sem desenhar nada.
const atributos = new WeakMap<object, Map<string, string>>();
class Elemento {
  clientWidth = 24;
  isConnected = true;
  shadowRoot: any = null;
  attachShadow() {
    const classes = new Set<string>();
    const svg = {
      innerHTML: "",
      classList: { toggle: (c: string, v: boolean) => (v ? classes.add(c) : classes.delete(c)), contains: (c: string) => classes.has(c) },
      classes,
    };
    this.shadowRoot = { set innerHTML(_: string) {}, lastElementChild: svg };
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
const { IgnisLosango, desenha } = await import("../src/ui/ignis-losango.js");

function nova(dele: Record<string, string>) {
  const e = new IgnisLosango() as any;
  for (const [n, v] of Object.entries(dele)) e.setAttribute(n, v);
  e.connectedCallback();
  return e.shadowRoot.lastElementChild as { innerHTML: string; classes: Set<string> };
}

const ESTADOS = ["trabalhando", "duvida", "raiva", "feliz", "esperando", "dormindo"] as const;

test("cada estado entra com a sua classe; desconhecido trabalha", () => {
  for (const estado of ESTADOS) {
    const svg = nova({ estado, tamanho: "24" });
    assert.ok(svg.classes.has(estado), estado);
    // uma classe de estado por vez, senão duas animações brigariam
    assert.equal(ESTADOS.filter((e) => svg.classes.has(e)).length, 1, estado);
  }
  assert.ok(nova({ estado: "concluido", tamanho: "24" }).classes.has("trabalhando"));
});

test("escrever a propriedade vale como o atributo (é o que o React faz)", () => {
  const e = new IgnisLosango() as any;
  e.estado = "raiva";
  e.tamanho = 44;
  assert.equal(e.getAttribute("estado"), "raiva");
  assert.equal(e.estado, "raiva");
  assert.equal(e.tamanho, 44);
});

test("a 20 px os estados se distinguem sem cor: cinco figuras, e o par que repete se separa pelo giro", () => {
  const figuras = ESTADOS.map((estado) => desenha(estado, 20));
  const [trabalhando, duvida, raiva, feliz, esperando, dormindo] = figuras;
  // trabalhando e esperando são os mesmos dois quadrados: o que os separa é o giro, que vem da classe
  assert.equal(trabalhando, esperando);
  assert.equal(new Set(figuras).size, ESTADOS.length - 1);
  assert.match(dormindo, /class="oco"/);
  assert.match(duvida, /class="glifo"/);
  assert.match(feliz, /mask="url\(#corte\)"/);
  assert.match(raiva, /class="cheio"/);
  // e, com movimento reduzido, trabalhando para num quadro que também não é o esperando
  const fonte = readFileSync(new URL("../src/ui/ignis-losango.js", import.meta.url), "utf8");
  const reduzido = fonte.slice(fonte.indexOf("prefers-reduced-motion"));
  assert.match(reduzido, /animation: none !important/);
  assert.match(reduzido, /\.trabalhando \.frente \{ transform: none \}/);
});

test("figurinha pequena ganha traço mais grosso que a grande", () => {
  const grossura = (svg: string) => [...svg.matchAll(/stroke-width="([\d.]+)"/g)].map((a) => Number(a[1]));
  for (const estado of ["dormindo", "duvida", "feliz"] as const) {
    const pequena = grossura(desenha(estado, 20));
    const grande = grossura(desenha(estado, 96));
    assert.ok(pequena.length, estado);
    assert.deepEqual(pequena.length, grande.length, estado);
    pequena.forEach((p, i) => assert.ok(p > grande[i], `${estado}: ${p} > ${grande[i]}`));
  }
  // a raiva não tem traço: o "!" é recortado, e é a largura dele que engorda no pequeno
  const barra = (svg: string) => Number(svg.match(/<rect x="[\d.]+" y="12" width="([\d.]+)"/)![1]);
  assert.ok(barra(desenha("raiva", 20)) > barra(desenha("raiva", 96)));
});

test("só trabalhando é marcado como grande quando é grande, e a geometria não muda de tamanho", () => {
  assert.ok(nova({ estado: "dormindo", tamanho: "96" }).classes.has("grande"));
  assert.equal(nova({ estado: "dormindo", tamanho: "24" }).classes.has("grande"), false);
  // os quadrados são sempre os mesmos 32 dentro da caixa de 48
  for (const tam of [20, 24, 44, 96]) assert.match(desenha("trabalhando", tam), /x="8" y="8" width="32" height="32"/);
});
