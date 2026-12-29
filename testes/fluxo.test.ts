// As regras das automações do quadro: o que passa de uma etapa para a outra e por qual caminho segue.
import test from "node:test";
import assert from "node:assert/strict";
import { avaliar, lerCampos, lerPedidos, primeiroBot, pedidoDo, preencher, rodarFluxo, type Maos } from "../src/quadros/fluxo.ts";
import { caixaDe, comZoom, conectar, duplicar, enquadrar, idsDaCopia, formatarQuadro, lerQuadro, novoBloco, novoQuadro, organizar, semItens, simplificar, type Agente, type Condicao, type Quadro, type Saida } from "../src/quadros/modelo.ts";

const quadro = (): Quadro & { a: Agente; c: Condicao; s: Saida } => {
  const g = novoBloco("gatilho", 0, 0);
  const a = { ...novoBloco("agente", 400, 0), bot: "b1", pedido: "Veja se há card novo" } as Agente;
  const c = { ...novoBloco("condicao", 800, 0), campo: "iniciou", operador: "igual", valor: "sim" } as Condicao;
  const s = { ...novoBloco("saida", 1200, 0), titulo: "Card {card}", texto: "Começou o {card}" } as Saida;
  let q = { ...novoQuadro("desenho", "Card automático"), tipo: "automacao" as const, itens: [g, a, c, s] } as Quadro;
  for (const [de, porta, para] of [[g.id, "", a.id], [a.id, "", c.id], [c.id, "sim", s.id]] as const) q = conectar(q, de, porta, para) as Quadro;
  return { ...q, a, c, s };
};
const maos = (resposta: string, entregues: string[][] = [], pedidos: string[] = []): Maos => ({
  perguntar: async (_, p) => (pedidos.push(p), { ok: true, texto: resposta }),
  entregar: async (_, titulo, texto) => void entregues.push([titulo, texto]),
});

test("o bot devolve campos em linhas, com ou sem enfeite do Markdown", () => {
  assert.deepEqual(lerCampos("Feito.\n\n- **iniciou:** Sim\ncard: 14161 em andamento\nveja https://x.y/z"), { iniciou: "Sim", card: "14161 em andamento" });
});

test("sim, yes e true são a mesma resposta; sem o campo, a condição não passa", () => {
  const c = quadro().c;
  for (const v of ["sim", "Sim.", "YES", "true"]) assert.equal(avaliar(c, "", { iniciou: v }), true, v);
  for (const v of ["não", "no", ""]) assert.equal(avaliar(c, "", { iniciou: v }), false, v);
  assert.equal(avaliar(c, "", {}), false);
  assert.equal(avaliar({ ...c, campo: "", operador: "contem", valor: "ação" }, "Terminei a AÇÃO.", {}), true);
  assert.equal(avaliar({ ...c, campo: "", operador: "nao-contem", valor: "erro" }, "tudo certo", {}), true);
});

test("o texto recebe o que veio antes, e o que não existe fica à vista", () => {
  assert.equal(preencher("{Card}: {resultado} {outro}", "ok", { card: "7" }), "7: ok {outro}");
});

test("o bot é avisado dos campos que as etapas seguintes vão ler", () => {
  const q = quadro();
  const p = pedidoDo(q, q.a, "", {});
  assert.match(p, /^Veja se há card novo/);
  assert.match(p, /iniciou: valor\ncard: valor/);
  assert.match(pedidoDo(q, { ...q.a, pedido: "" }, "antes", {}), /Faça agora[\s\S]*Recebido da etapa anterior:\n\nantes/);
});

test("segue pelo Sim, e pelo Não a saída não roda", async () => {
  const q = quadro();
  const entregues: string[][] = [];
  const vistos: string[] = [];
  const r = await rodarFluxo(q, maos("iniciou: sim\ncard: 14161", entregues), { aoMudar: (b, x) => x !== "rodando" && vistos.push(b) });
  assert.deepEqual(r, { ok: true, rodaram: 4 });
  assert.deepEqual(entregues, [["Card 14161", "Começou o 14161"]]);
  assert.equal(vistos.at(-1), q.s.id);
  const nao: string[][] = [];
  assert.equal((await rodarFluxo(q, maos("iniciou: não", nao), { aoMudar: () => {} })).rodaram, 3);
  assert.deepEqual(nao, []);
});

test("uma falha para o caminho dela e aparece na etapa", async () => {
  const q = quadro();
  const saiu: Record<string, unknown> = {};
  const r = await rodarFluxo(q, { ...maos(""), perguntar: async () => { throw "Está ocupado"; } }, { aoMudar: (b, x) => (saiu[b] = x) });
  assert.deepEqual(r, { ok: false, rodaram: 2 });
  assert.equal((saiu[q.a.id] as { texto: string }).texto, "Está ocupado");
  assert.equal(saiu[q.s.id], undefined);
});

test("etapa com dois caminhos espera os dois e roda uma vez", async () => {
  let q = novoQuadro("automacao", "Dois");
  const [g, a, s] = q.itens;
  const b = { ...novoBloco("agente", 0, 300), bot: "b2" } as Agente;
  q = { ...q, itens: [g, { ...a, bot: "b1" } as Agente, s, b] };
  q = conectar(conectar(q, g.id, "", b.id) as Quadro, b.id, "", s.id) as Quadro;
  const entregues: string[][] = [];
  await rodarFluxo(q, { ...maos("", entregues), perguntar: async (bot) => ({ ok: true, texto: `de ${bot}` }) }, { aoMudar: () => {} });
  assert.deepEqual(entregues, [["Dois", "de b1\n\nde b2"]]);
});

test("uma etapa sozinha usa o que as anteriores já tinham devolvido", async () => {
  const q = quadro();
  const entregues: string[][] = [];
  const resultados = { [q.c.id]: { ok: true, porta: "sim" as const, texto: "card: 9", em: 1 } };
  await rodarFluxo(q, maos("", entregues), { so: q.s.id, resultados, aoMudar: () => {} });
  assert.deepEqual(entregues, [["Card 9", "Começou o 9"]]);
});

test("não liga em círculo, no gatilho nem duas vezes", () => {
  const q = quadro();
  const [g, a, c] = q.itens;
  assert.match(conectar(q, c.id, "nao", a.id) as string, /círculo/);
  assert.match(conectar(q, a.id, "", g.id) as string, /começo/);
  assert.equal(conectar(q, g.id, "", a.id), "");
  assert.equal((conectar(q, c.id, "nao", q.itens[3].id) as Quadro).ligacoes.length, 4);
});

test("grava e lê igual; o que não entende fica de fora e arquivo quebrado não é aceito", () => {
  const { a: _a, c: _c, s: _s, ...q } = quadro();
  assert.deepEqual(lerQuadro(q.id, formatarQuadro(q)), q);
  const lido = lerQuadro("x", JSON.stringify({ itens: [{ tipo: "bomba" }, { id: "n", tipo: "nota", w: -5 }], ligacoes: [{ de: "n", para: "z" }] }));
  assert.deepEqual([lido.itens.length, lido.ligacoes.length, lido.nome, lido.tipo], [1, 0, "Sem nome", "desenho"]);
  assert.throws(() => lerQuadro("x", "[]"));
  assert.throws(() => lerQuadro("x", "<<<<<<<"));
});

test("excluir leva as ligações, duplicar refaz as de dentro", () => {
  const q = quadro();
  assert.equal(semItens(q, new Set([q.a.id])).ligacoes.length, 1);
  const d = duplicar(q, idsDaCopia(new Set([q.a.id, q.c.id])));
  assert.deepEqual([d.itens.length, d.ligacoes.length], [6, 4]);
});

test("o zoom mantém o ponto embaixo do mouse e o enquadrar mostra tudo", () => {
  const c = comZoom({ x: 10, y: 20, z: 1 }, 2, 110, 120);
  assert.deepEqual(c, { x: -90, y: -80, z: 2 });
  const e = enquadrar({ x: -500, y: 0, w: 2000, h: 100 }, 800, 600);
  assert.ok(-500 * e.z + e.x >= 0 && 1500 * e.z + e.x <= 800);
});

test("o traço fica com menos pontos e as mesmas pontas", () => {
  const reta = Array.from({ length: 200 }, (_, i) => (i % 2 ? 0 : i));
  assert.deepEqual(simplificar(reta), [0, 0, 198, 0]);
  const curva = Array.from({ length: 400 }, (_, i) => (i % 2 ? Math.sin(i / 40) * 50 : i));
  const s = simplificar(curva);
  assert.ok(s.length < 200 && s.length > 10);
});

test("organizar põe cada etapa depois da anterior", () => {
  const q = quadro();
  const baguncado = { ...q, itens: q.itens.map((i) => ({ ...i, x: 0, y: 0 })) };
  const o = organizar(baguncado, new Map());
  assert.deepEqual(o.itens.map((i) => i.x), [0, 410, 820, 1230]);
  assert.equal(caixaDe(o.itens[0], new Map()).w, 300);
});

test("campo pedido pelo nome exato, com qualquer sinal", () => {
  assert.deepEqual(lerPedidos("Ok.\n**PR aberto?:** sim\n- status/PR: em revisão\ntem erro (sim/não): não", ["PR aberto?", "status/PR", "tem erro (sim/não)"]), {
    "pr aberto?": "sim", "status/pr": "em revisão", "tem erro (sim/não)": "não",
  });
});

test("condições em fila: o bot é avisado das duas e as duas leem a resposta dele", async () => {
  let q: Quadro = quadro();
  const c2 = { ...novoBloco("condicao", 0, 0), campo: "urgente", operador: "igual", valor: "sim" } as Condicao;
  const s2 = { ...novoBloco("saida", 0, 0), texto: "urgente" } as Saida;
  q = { ...q, itens: [...q.itens, c2, s2] };
  q = conectar(conectar(q, q.itens[2].id, "sim", c2.id) as Quadro, c2.id, "sim", s2.id) as Quadro;
  const [entregues, pedidos]: [string[][], string[]] = [[], []];
  await rodarFluxo(q, maos("iniciou: sim\nurgente: sim\ncard: 1", entregues, pedidos), { aoMudar: () => {} });
  assert.match(pedidos[0], /urgente: valor/);
  assert.ok(entregues.some((e) => e[1] === "urgente"));
});

test("sem o campo na resposta, a condição avisa em vez de escolher um caminho", async () => {
  const q = quadro();
  const saiu: Record<string, unknown> = {};
  const r = await rodarFluxo(q, maos("esqueci"), { aoMudar: (b, x) => (saiu[b] = x) });
  assert.deepEqual(r, { ok: false, rodaram: 3 });
  assert.match((saiu[q.c.id] as { texto: string }).texto, /não trouxe o campo "iniciou"/);
});

test("dois gatilhos no mesmo quadro: só roda o caminho do que disparou", async () => {
  let q = novoQuadro("automacao", "Dois começos");
  const g2 = novoBloco("gatilho", 0, 400);
  const b2 = { ...novoBloco("agente", 400, 400), bot: "publicar" } as Agente;
  q = { ...q, itens: [q.itens[0], { ...q.itens[1], bot: "relatorio" } as Agente, q.itens[2], g2, b2] };
  q = conectar(q, g2.id, "", b2.id) as Quadro;
  const chamados: string[] = [];
  const m: Maos = { ...maos(""), perguntar: async (b) => (chamados.push(b), { ok: true, texto: "ok" }) };
  await rodarFluxo(q, m, { de: [q.itens[0].id], aoMudar: () => {} });
  assert.deepEqual(chamados, ["relatorio"]);
  assert.equal(primeiroBot(q, g2.id)?.bot, "publicar");
});
