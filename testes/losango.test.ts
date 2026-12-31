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
const { IgnisLosango, POSE, chaveDoDesenho, desenha, escolheAPeca, pecaDoApp, quadroDoMovimento } = await import("../src/ui/ignis-losango.js");
const { MOVIMENTOS, MOVIMENTO_PADRAO, PASSAGEM, PECAS, PECA_PADRAO, duracaoDoMovimento, movimentoDaPeca } = await import("../src/ui/pecasDoLosango.ts");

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
  // a peça entra no motor por fora, e o estado só escolhe o movimento
  assert.match(FONTE_MOTOR, /export function desenhaPeca\(\s*peca: PecaDoLosango,\s*estado: EstadoDoLosango,/);
  // um gesto de fora só, que serve às quatro peças
  assert.match(FONTE_MOTOR, /function gesto\(s: Palco, t: number\)/);
  // e cada peça desenha em qualquer estado
  for (const peca of IDS) for (const estado of ESTADOS) assert.ok(movimentoDaPeca(peca, estado), `${peca} ${estado}`);
});

test("a dúvida não tem mais figura própria: na peça, ela é igual a esperando", () => {
  for (const peca of IDS) assert.equal(movimentoDaPeca(peca, "duvida"), movimentoDaPeca(peca, "esperando"), peca);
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

/* ---------- o movimento mora junto da peça ---------- */

test("sem movimento definido para o estado, a peça flutua", () => {
  assert.equal(MOVIMENTO_PADRAO, "flutua");
  // estado que nenhuma peça declara, estado inventado, peça inventada, lixo: todos flutuam
  for (const estado of ["dormindo", "feliz", "raiva", "esperando", "duvida", "andando", "", null, undefined, 7]) {
    assert.equal(movimentoDaPeca("5", estado), "flutua", String(estado));
  }
  for (const peca of ["6A", "6B", "6C"]) for (const estado of ESTADOS) assert.equal(movimentoDaPeca(peca, estado), "flutua", `${peca} ${estado}`);
  for (const errado of ["7", "", null, undefined, {}]) assert.equal(movimentoDaPeca(errado, "trabalhando"), "flutua", String(errado));
});

test("só as Folhas giram, e só enquanto o bot trabalha", () => {
  assert.equal(movimentoDaPeca("5", "trabalhando"), "gira");
  for (const peca of IDS.filter((p) => p !== "5")) assert.equal(movimentoDaPeca(peca, "trabalhando"), "flutua", peca);
  // o motor conhece os mesmos movimentos que a lista das peças, e nenhum a mais
  for (const nome of Object.keys(MOVIMENTOS)) assert.match(FONTE_MOTOR, new RegExp(`"${nome}"|${nome}\\b`), nome);
  assert.match(FONTE_MOTOR, /function relogio\(t: number, movimento: Movimento, pose: number\)/);
  // o salto do "terminou", o tremor do "erro" e o quase parado do "dormindo" saíram por ora
  assert.doesNotMatch(FONTE_MOTOR, /const SALTO|const TREMOR/);
  // e nenhuma peça olha mais para o estado para se mexer: só recebe o movimento
  assert.doesNotMatch(FONTE_MOTOR, /anda\(t, pequeno, estado\)/);
  // três implementações para quatro peças: a 6A e a 6B são a mesma, com e sem o cristal dentro
  assert.equal(FONTE_MOTOR.match(/anda\(t, pequeno, movimento\)/g)?.length, 2);
  // e só as Folhas pedem há quanto tempo o movimento começou, para abrir e fechar sem pulo
  assert.equal(FONTE_MOTOR.match(/anda\(t, pequeno, movimento, desde\)/g)?.length, 1);
});

test("as Folhas têm dois jeitos: a pilha fechada e o giro, com passagem entre os dois", () => {
  // fechada é a pose de repouso: a pilha alinhada, sem nenhum leque
  assert.equal(Number(FONTE_MOTOR.match(/export const REPOUSO_5 = ([\d.]+)/)![1]), 0);
  // o leque só existe girando: ele entra pelo peso, que vai de 0 (fechada) a 1 (girando)
  assert.match(FONTE_MOTOR, /const leque = LEQUE \* \(pequeno \? [\d.]+ : 1\) \* peso;/);
  assert.match(FONTE_MOTOR, /const peso = girando \? andar : 1 - andar;/);
  // a passagem é curta, e a volta do giro é bem mais rápida do que a flutuação
  assert.ok(PASSAGEM > 0 && PASSAGEM <= 0.6, String(PASSAGEM));
  const T5 = Number(FONTE_MOTOR.match(/const T5 = ([\d.]+)/)![1]);
  assert.ok(T5 > 0 && T5 <= 2, String(T5));
  // mesmo na pilha fechada as lâminas ficam separadas na profundidade: nunca um quadrado chapado
  assert.ok(Number(FONTE_MOTOR.match(/const VAO = ([\d.]+)/)![1]) > 0);
  assert.match(FONTE_MOTOR, /m\.position\.z = meio - k \* VAO/);
});

/* ---------- quando desenhar ---------- */

test("nenhum movimento de hoje acaba: a peça não congela sozinha", () => {
  for (const nome of Object.keys(MOVIMENTOS)) {
    assert.equal(duracaoDoMovimento(nome), 0, nome);
    const q = quadroDoMovimento(nome as never, 0, 9e6, false);
    assert.equal(q.fim, false, nome);
    assert.equal(q.t, 9000, nome);
  }
  // movimento que não existe também não acaba, e não deixa a peça sem relógio
  assert.equal(duracaoDoMovimento("salta"), 0);
  assert.equal(quadroDoMovimento("salta" as never, 0, 3000, false).t, 3);
});

test("com movimento reduzido, é um quadro só e nada se mexe", () => {
  for (const nome of Object.keys(MOVIMENTOS)) {
    const q = quadroDoMovimento(nome as never, 0, 1234, true);
    assert.equal(q.fim, true, nome);
    assert.equal(q.t, POSE, nome);
    // o mesmo quadro sempre, por mais que o relógio ande
    assert.deepEqual(quadroDoMovimento(nome as never, 0, 9e6, true), q, nome);
    // a passagem já vem travada no fim: cada peça fica na própria pose, sem meio-caminho
    assert.equal(q.desde, PASSAGEM, nome);
  }
});

test("a passagem começa do zero e trava no fim, para todo mundo repartir o mesmo desenho", () => {
  assert.equal(quadroDoMovimento("gira", 1000, 1000, false).desde, 0);
  assert.ok(quadroDoMovimento("gira", 1000, 1000 + PASSAGEM * 500, false).desde > 0);
  assert.equal(quadroDoMovimento("gira", 1000, 1000 + PASSAGEM * 1000, false).desde, PASSAGEM);
  assert.equal(quadroDoMovimento("gira", 1000, 9e6, false).desde, PASSAGEM);
  // enquanto a passagem corre, cada instante é um desenho; passada ela, a chave volta a ser uma só
  const chave = (desde: number) => chaveDoDesenho("trabalhando", "5", 48, "escuro", 0.2, false, false, desde);
  assert.notEqual(chave(0), chave(PASSAGEM));
  assert.equal(chave(PASSAGEM), chave(PASSAGEM));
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
  // nos movimentos sem fim, o relógio é o mesmo para todos: um desenho serve a quem está igual
  assert.equal(chaveDoDesenho("duvida", "6A", 48, "escuro", 0.2, false), chaveDoDesenho("duvida", "6A", 48, "escuro", 0.5, false));
  assert.equal(chaveDoDesenho("trabalhando", "5", 48, "escuro", 0.2, false), chaveDoDesenho("trabalhando", "5", 48, "escuro", 0.5, false));
  // parado, todo mundo reparte o mesmo quadro
  assert.equal(chaveDoDesenho("feliz", "6A", 48, "escuro", 1.4, true), chaveDoDesenho("feliz", "6A", 48, "escuro", 1.4, true));
});

/* ---------- a reserva ---------- */

test("a reserva em SVG desenha a mesma peça do 3D, sem rosto e sem símbolo", () => {
  const figuras = IDS.map((peca) => desenha(peca, 20));
  const [folhas, completo, linhas, cristal] = figuras;
  // uma figura por peça, e nenhuma repetida: a reserva segue a peça, não o estado
  assert.equal(new Set(figuras).size, 4);
  // 6B é só o contorno; 6A é o contorno com o cristal dentro; 6C é a peça cheia; 5 é a pilha.
  assert.match(linhas, /class="aro"/);
  assert.doesNotMatch(linhas, /class="cristal"/);
  assert.match(completo, /class="aro"[\s\S]*class="cristal"/);
  assert.match(cristal, /class="frente"/);
  // 5: a pilha fechada, a mesma do 3D parado — três lâminas alinhadas, as de trás menores e
  // recuadas, para a espessura aparecer. Nunca o leque, que só existe girando.
  const lamina = [...folhas.matchAll(/class="folha([^"]*)"/g)].map((m) => m[1].trim());
  assert.deepEqual(lamina, ["atras", "meio", ""]);
  const regra = (classe: string) => FONTE_COMPONENTE.match(new RegExp(`\\.${classe} \\{[^}]*\\}`))![0];
  const giro = (classe: string) => Number(regra(classe).match(/rotate\(([-\d.]+)deg\)/)![1]);
  const tamanho = (classe: string) => Number(regra(classe).match(/scale\(([\d.]+)\)/)![1]);
  const recuo = (classe: string) => Number(regra(classe).match(/translate\((-[\d.]+)px/)![1]);
  // alinhadas: as três no mesmo ângulo
  assert.equal(giro("atras"), giro("folha"));
  assert.equal(giro("meio"), giro("folha"));
  // e desencontradas só na profundidade: cada uma atrás é menor e mais recuada que a da frente
  assert.ok(tamanho("atras") < tamanho("meio") && tamanho("meio") < 1, `${tamanho("atras")} < ${tamanho("meio")} < 1`);
  assert.ok(recuo("atras") < recuo("meio") && recuo("meio") < 0, `${recuo("atras")} < ${recuo("meio")} < 0`);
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
  // quem só flutua não precisa de 30 quadros: metade deles não muda nada que se veja
  assert.match(FONTE_COMPONENTE, /const PERIODO_PARADO = 1000 \/ 15/);
  assert.match(FONTE_COMPONENTE, /periodo = depressa \? PERIODO : PERIODO_PARADO/);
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
