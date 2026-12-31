// O losango: a peça é escolha do usuário e vale para o app todo, o estado só manda no movimento,
// e sem WebGL fica a reserva em SVG, parada.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// O mínimo do navegador para o componente carregar no Node. Sem DOM de verdade e sem WebGL:
// aqui o motor 3D nunca carrega, que é justamente o caso em que a reserva tem que aparecer.
const atributos = new WeakMap<object, Map<string, string>>();
function noFalso(marca: string) {
  // o canvas nasce escondido: a figura que aparece primeiro é sempre a reserva
  const classes = new Set<string>(marca === "canvas" ? ["escondida"] : []);
  return {
    marca,
    innerHTML: "",
    width: 0,
    height: 0,
    classes,
    classList: {
      toggle: (c: string, v: boolean) => (v ? classes.add(c) : classes.delete(c)),
      add: (c: string) => classes.add(c),
      remove: (c: string) => classes.delete(c),
      contains: (c: string) => classes.has(c),
    },
    getContext: () => null,
  };
}
class Elemento {
  clientWidth = 24;
  isConnected = true;
  shadowRoot: any = null;
  attachShadow() {
    const svg = noFalso("svg");
    const tela = noFalso("canvas");
    this.shadowRoot = { set innerHTML(_: string) {}, querySelector: (q: string) => (q === "svg" ? svg : tela) };
    return this.shadowRoot;
  }
  getAttribute(n: string) { return atributos.get(this)?.get(n) ?? null; }
  hasAttribute(n: string) { return atributos.get(this)?.has(n) ?? false; }
  setAttribute(n: string, v: string) {
    if (!atributos.has(this)) atributos.set(this, new Map());
    atributos.get(this)!.set(n, v);
  }
}
Object.assign(globalThis, {
  HTMLElement: Elemento,
  customElements: { get: () => undefined, define: () => {} },
  // o motor é pedido sem pressa; aqui sem espera nenhuma
  requestIdleCallback: (fn: () => void) => setTimeout(fn, 0),
});
const { IgnisLosango, POSE, UMA_VEZ, chaveDoDesenho, desenha, escolheAPeca, pecaDoApp, quadroDoEstado } = await import("../src/ui/ignis-losango.js");
const { PECAS, PECA_PADRAO } = await import("../src/ui/pecasDoLosango.ts");

const FONTE_COMPONENTE = readFileSync(new URL("../src/ui/ignis-losango.js", import.meta.url), "utf8");
const FONTE_MOTOR = readFileSync(new URL("../src/ui/losango3d.ts", import.meta.url), "utf8");

type Fingido = { innerHTML: string; classes: Set<string> };
/** O que está à mostra: a peça 3D ou a reserva. */
const aparece = (no: Fingido) => !no.classes.has("escondida");
function nova(dele: Record<string, string>) {
  const e = new IgnisLosango() as any;
  for (const [n, v] of Object.entries(dele)) e.setAttribute(n, v);
  e.connectedCallback();
  return { el: e, svg: e.shadowRoot.querySelector("svg") as Fingido, tela: e.shadowRoot.querySelector("canvas") as Fingido };
}

const ESTADOS = ["trabalhando", "duvida", "raiva", "feliz", "esperando", "dormindo"] as const;
const IDS = PECAS.map((p) => p.id);

/* ---------- as peças ---------- */

test("as quatro peças da rodada 3 estão num lugar só, e o padrão é a 6A", () => {
  assert.deepEqual(IDS, ["5", "6A", "6B", "6C"]);
  assert.equal(PECA_PADRAO, "6A");
  // cada peça tem nome e explicação para o campo das Configurações
  for (const p of PECAS) assert.ok(p.nome && p.nota, p.id);
  // o motor sabe construir as quatro, e só elas
  const construtores = FONTE_MOTOR.match(/const CONSTRUTORES[\s\S]*?\n\};/)![0];
  assert.deepEqual([...construtores.matchAll(/"([^"]+)":/g)].map((m) => m[1]), IDS);
});

test("o desenho não depende mais do estado: acabou o mapa de peça por estado", () => {
  assert.doesNotMatch(FONTE_COMPONENTE, /PECA_DO_ESTADO/);
  assert.doesNotMatch(FONTE_MOTOR, /PECA_DO_ESTADO/);
  // a peça entra no motor por fora, e o estado é só o movimento
  assert.match(FONTE_MOTOR, /export function desenhaPeca\(peca: PecaDoLosango, estado: EstadoDoLosango/);
  // um gesto só, que serve às quatro peças, e cada peça atende a todos os estados
  assert.match(FONTE_MOTOR, /function gesto\(/);
  for (const estado of ESTADOS) assert.match(FONTE_MOTOR, new RegExp(`${estado}:`), estado);
});

test("a dúvida não tem mais figura própria: na peça, ela é igual a esperando", () => {
  assert.equal(POSE.duvida, POSE.esperando);
  // o movimento dos dois é o mesmo no motor
  const ritmo = (estado: string) => FONTE_MOTOR.match(new RegExp(`${estado}: \\{([^}]+)\\}`))![1].trim();
  assert.equal(ritmo("duvida"), ritmo("esperando"));
});

test("nenhuma peça leva o quadrado cinza atrás, nem rosto, nem símbolo", () => {
  // no protótipo era o `atras` dentro de aresta(): uma placa girando no fundo, em z = -0.9
  assert.doesNotMatch(FONTE_MOTOR, /atras/);
  assert.doesNotMatch(FONTE_MOTOR, /position\.z\s*=\s*-0\.9/);
  // a única placa que sobrou é a das lâminas: a definição e uma chamada
  assert.equal(FONTE_MOTOR.match(/placa\(/g)?.length, 2);
  // e nada de "?", "!" ou certo: no 3D não há máscara, glifo nem traço de símbolo
  assert.doesNotMatch(FONTE_MOTOR, /glifo|mask=|corte\(/);
});

test("o gesto que acontece uma vez dura mais do que o movimento no motor", () => {
  const salto = Number(FONTE_MOTOR.match(/const SALTO = ([\d.]+)/)![1]);
  const tremor = Number(FONTE_MOTOR.match(/const TREMOR = ([\d.]+)/)![1]);
  // se o palco declarasse o fim antes da hora, a peça congelaria no meio do salto
  assert.ok(UMA_VEZ.feliz >= salto, `${UMA_VEZ.feliz} >= ${salto}`);
  assert.ok(UMA_VEZ.raiva >= tremor, `${UMA_VEZ.raiva} >= ${tremor}`);
});

/* ---------- quando desenhar ---------- */

test("feliz e raiva acabam e param; os outros estados não param", () => {
  for (const estado of ["feliz", "raiva"] as const) {
    const dura = UMA_VEZ[estado]!;
    const comecou = quadroDoEstado(estado, 1000, 1000, false);
    assert.equal(comecou.fim, false, estado);
    assert.equal(comecou.t, 0, estado);
    // passos de 1/30 s: quem entrou junto reparte o mesmo desenho
    assert.equal(quadroDoEstado(estado, 1000, 1040, false).t, 1 / 30, estado);
    assert.equal(quadroDoEstado(estado, 1000, 1033, false).t, 1 / 30, estado);
    const acabou = quadroDoEstado(estado, 1000, 1000 + dura * 1000 + 1, false);
    assert.deepEqual(acabou, { t: dura, fim: true }, estado);
  }
  for (const estado of ["trabalhando", "esperando", "duvida", "dormindo"] as const) {
    const q = quadroDoEstado(estado, 0, 9e6, false);
    assert.equal(q.fim, false, estado);
    assert.equal(q.t, 9000, estado);
  }
});

test("com movimento reduzido, cada estado tem um quadro só e nada se mexe", () => {
  for (const estado of ESTADOS) {
    const q = quadroDoEstado(estado, 0, 1234, true);
    assert.equal(q.fim, true, estado);
    assert.equal(q.t, POSE[estado], estado);
    // o mesmo quadro sempre, por mais que o relógio ande
    assert.deepEqual(quadroDoEstado(estado, 0, 9e6, true), q, estado);
  }
  // trabalhando para com o leque aberto, e não no começo, senão vira um losango chapado
  assert.ok(POSE.trabalhando > 0);
});

test("um desenho por combinação de peça, estado, tamanho e fundo", () => {
  const chave = (e: any, peca: any, lado: number, fundo: any) => chaveDoDesenho(e, peca, lado, fundo, 12.3, false);
  // dois losangos iguais pedem o mesmo desenho: um desenha, o outro copia
  assert.equal(chave("duvida", "6A", 48, "escuro"), chave("duvida", "6A", 48, "escuro"));
  assert.notEqual(chave("duvida", "6A", 48, "escuro"), chave("duvida", "6A", 44, "escuro"));
  assert.notEqual(chave("duvida", "6A", 48, "escuro"), chave("dormindo", "6A", 48, "escuro"));
  // a peça separa: o mesmo estado em duas peças são dois desenhos
  for (const outra of IDS.filter((p) => p !== "6A")) assert.notEqual(chave("duvida", "6A", 48, "escuro"), chave("duvida", outra, 48, "escuro"), outra);
  // o fundo entra na conta: a peça sobre cinza claro tem outro contorno
  assert.notEqual(chave("duvida", "6A", 48, "escuro"), chave("duvida", "6A", 48, "claro"));
  // nos gestos de uma vez, o ponto do gesto separa; nos sem fim, o relógio é o mesmo para todos
  assert.notEqual(chaveDoDesenho("feliz", "6A", 48, "escuro", 0.2, false), chaveDoDesenho("feliz", "6A", 48, "escuro", 0.5, false));
  assert.equal(chaveDoDesenho("duvida", "6A", 48, "escuro", 0.2, false), chaveDoDesenho("duvida", "6A", 48, "escuro", 0.5, false));
  // acabado o gesto, todo mundo volta a repartir o mesmo quadro parado
  assert.equal(chaveDoDesenho("feliz", "6A", 48, "escuro", 1.4, true), chaveDoDesenho("feliz", "6A", 48, "escuro", 1.4, true));
});

/* ---------- a reserva ---------- */

test("a reserva em SVG desenha a mesma peça do 3D, sem rosto e sem símbolo", () => {
  const figuras = IDS.map((peca) => desenha(peca, 20));
  const [folhas, completo, linhas, cristal] = figuras;
  // uma figura por peça, e nenhuma repetida: a reserva segue a peça, não o estado
  assert.equal(new Set(figuras).size, 4);
  // 6B é só o contorno; 6A é o contorno com o cristal dentro; 6C é a peça cheia; 5 é o leque.
  assert.match(linhas, /class="aro"/);
  assert.doesNotMatch(linhas, /class="cristal"/);
  assert.match(completo, /class="aro"[\s\S]*class="cristal"/);
  assert.match(cristal, /class="frente"/);
  assert.match(folhas, /class="fundo"[\s\S]*class="frente"/);
  assert.match(FONTE_COMPONENTE, /\.peca-5 \.frente \{ transform: none \}/);
  // nada de "?", "!", certo, máscara ou rosto em nenhuma figura
  for (const figura of figuras) assert.doesNotMatch(figura, /mask|path|glifo|ponto|text/);
  // a reserva nunca se mexe: não sobrou animação nenhuma no CSS
  assert.doesNotMatch(FONTE_COMPONENTE, /@keyframes|animation:/);
});

test("figurinha pequena ganha traço mais grosso que a grande", () => {
  const grossura = (svg: string) => [...svg.matchAll(/stroke-width="([\d.]+)"/g)].map((a) => Number(a[1]));
  for (const peca of ["6A", "6B"] as const) {
    const pequena = grossura(desenha(peca, 20));
    const grande = grossura(desenha(peca, 96));
    assert.ok(pequena.length, peca);
    assert.deepEqual(pequena.length, grande.length, peca);
    pequena.forEach((p, i) => assert.ok(p > grande[i], `${peca}: ${p} > ${grande[i]}`));
  }
});

test("sem WebGL o losango cai na reserva, e nunca num buraco", async () => {
  const { svg, tela } = nova({ estado: "duvida", tamanho: "24" });
  // antes mesmo de saber se há WebGL, já há figura na tela
  assert.match(svg.innerHTML, /<rect|<path|<g/);
  assert.equal(aparece(svg), true);
  // aqui o `import()` do motor não vai a lugar nenhum: o palco desiste e fica com a reserva
  await new Promise((pronto) => setTimeout(pronto, 50));
  assert.equal(aparece(svg), true);
  assert.equal(aparece(tela), false);
  for (const estado of ESTADOS) {
    const sem = nova({ estado, tamanho: "44" });
    assert.ok(sem.svg.innerHTML.length > 10, estado);
    // uma figura de cada vez, e nunca nenhuma
    assert.equal(aparece(sem.svg), true, estado);
    assert.equal(aparece(sem.tela), false, estado);
  }
});

/* ---------- a entrada ---------- */

test("cada estado entra com a sua classe; desconhecido trabalha", () => {
  for (const estado of ESTADOS) {
    const { svg } = nova({ estado, tamanho: "24" });
    assert.ok(svg.classes.has(estado), estado);
    // uma classe de estado por vez, senão dois desenhos brigariam
    assert.equal(ESTADOS.filter((e) => svg.classes.has(e)).length, 1, estado);
  }
  assert.ok(nova({ estado: "concluido", tamanho: "24" }).svg.classes.has("trabalhando"));
});

/* ---------- a peça é trocável ---------- */

test("sem o atributo, o losango usa a peça escolhida; com ele, a do atributo", () => {
  escolheAPeca(PECA_PADRAO);
  assert.equal(pecaDoApp(), PECA_PADRAO);
  const livre = nova({ estado: "esperando", tamanho: "24" });
  assert.equal(livre.el.peca, PECA_PADRAO);
  assert.ok(livre.svg.classes.has(`peca-${PECA_PADRAO}`));
  // a marca do rodapé é assim: ela pede a 6A e não segue a escolha do usuário
  const fixa = nova({ estado: "esperando", tamanho: "24", peca: "6C" });
  assert.equal(fixa.el.peca, "6C");
  assert.ok(fixa.svg.classes.has("peca-6C"));
  // uma classe de peça por vez, senão dois desenhos brigariam
  assert.equal(IDS.filter((p) => fixa.svg.classes.has(`peca-${p}`)).length, 1);
});

test("trocar a peça redesenha quem não pediu peça nenhuma, e só eles", () => {
  escolheAPeca(PECA_PADRAO);
  const livre = nova({ estado: "esperando", tamanho: "24" });
  const fixa = nova({ estado: "esperando", tamanho: "24", peca: "6B" });
  const antes = livre.svg.innerHTML;
  escolheAPeca("5");
  assert.equal(pecaDoApp(), "5");
  assert.equal(livre.el.peca, "5");
  assert.ok(livre.svg.classes.has("peca-5"));
  assert.notEqual(livre.svg.innerHTML, antes);
  // quem pediu uma peça fica com ela
  assert.equal(fixa.el.peca, "6B");
  assert.ok(fixa.svg.classes.has("peca-6B"));
  escolheAPeca(PECA_PADRAO);
});

test("peça desconhecida volta ao padrão, e não deixa o losango sem figura", () => {
  for (const errado of ["7", "", "6a", null, undefined, 6, {}]) {
    escolheAPeca(errado as never);
    assert.equal(pecaDoApp(), PECA_PADRAO, String(errado));
  }
  // no atributo também: a tela não pode ficar com um buraco por causa de um valor estranho
  const { el, svg } = nova({ estado: "esperando", tamanho: "24", peca: "7" });
  assert.equal(el.peca, PECA_PADRAO);
  assert.match(svg.innerHTML, /<rect/);
});

test("escrever a propriedade vale como o atributo (é o que o React faz)", () => {
  const e = new IgnisLosango() as any;
  e.estado = "raiva";
  e.tamanho = 44;
  e.fundo = "claro";
  assert.equal(e.getAttribute("estado"), "raiva");
  assert.equal(e.estado, "raiva");
  assert.equal(e.tamanho, 44);
  assert.equal(e.getAttribute("fundo"), "claro");
  assert.equal(e.fundo, "claro");
});

test("o fundo é escuro por padrão e só aceita escuro ou claro", () => {
  const e = new IgnisLosango() as any;
  assert.equal(e.fundo, "escuro");
  e.fundo = "cinza";
  assert.equal(e.fundo, "escuro");
  e.fundo = "claro";
  assert.equal(e.fundo, "claro");
  // trocar de fundo redesenha: a chave do elemento muda junto
  const { el } = nova({ estado: "duvida", tamanho: "24", fundo: "claro" });
  assert.match(el.chave, /\|claro$/);
});

/* ---------- as economias ---------- */

test("o palco respeita o teto de quadros, a tela e a janela", () => {
  assert.match(FONTE_COMPONENTE, /const PERIODO = 1000 \/ 30/);
  assert.match(FONTE_COMPONENTE, /visibilitychange/);
  assert.match(FONTE_COMPONENTE, /new IntersectionObserver/);
  // o three entra sob demanda, e não no pacote de abertura
  assert.doesNotMatch(FONTE_COMPONENTE, /^import .*three/m);
  assert.match(FONTE_COMPONENTE, /import\('\.\/losango3d'\)/);
  // o motor libera o que gastou e tem um contexto só
  assert.match(FONTE_MOTOR, /export function libera/);
  assert.match(FONTE_MOTOR, /webglcontextlost/);
  // devolver o contexto de verdade: `dispose()` sozinho só limpa os caches de JS
  assert.match(FONTE_MOTOR, /forceContextLoss\(\)/);
  assert.equal(FONTE_MOTOR.match(/new THREE\.WebGLRenderer/g)?.length, 1);
  // perder o contexto não condena a sessão: passado um tempo, o motor é montado de novo
  assert.match(FONTE_COMPONENTE, /ESPERA_PARA_REVIVER/);
  assert.match(FONTE_COMPONENTE, /situacao !== 'perdido'/);
});
