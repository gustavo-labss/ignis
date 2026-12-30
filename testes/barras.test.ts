// A ordem das barras: o que veio de fábrica, o que a pessoa mudou e o que uma versão nova acrescenta.
import { guardado } from "./ambiente.ts";
import test from "node:test";
import assert from "node:assert/strict";

const { arrumar, porNaBarra, restaurarBarras } = await import("../src/barras.ts");
const conhecidos = ["editor", "terminals", "graph", "kanban", "notas", "bots", "arquivos", "pasta", "git", "claude"];

test("Abrir pasta saiu da barra: virou o + ao lado da pasta atual", () => {
  assert.deepEqual(arrumar(null).itens.esquerda, ["arquivos"]);
  const antiga = { itens: { principal: ["editor"], esquerda: ["arquivos", "pasta"], direita: ["claude"] }, conhecidos };
  assert.deepEqual(arrumar(antiga).itens.esquerda, ["arquivos"]);
});

test("o item Git das laterais, que virou tela do meio, some de qualquer barra", () => {
  const dela = { itens: { principal: ["graph"], esquerda: ["git", "arquivos"], direita: ["claude", "git"] }, aberta: { esquerda: "git", direita: "git" }, conhecidos };
  const { itens, aberta } = arrumar(dela);
  assert.deepEqual([itens.esquerda, itens.direita], [["arquivos"], ["claude"]]);
  assert.deepEqual(aberta, { esquerda: null, direita: null });
  assert.deepEqual(arrumar(null).aberta, { esquerda: "arquivos", direita: null });
});

test("uma barra mudada pela pessoa fica como ela deixou, e o item novo entra na barra dele", () => {
  const dela = { itens: { principal: ["bots", "editor"], esquerda: ["arquivos", "claude", "pasta"], direita: [] }, conhecidos };
  const { itens } = arrumar(dela);
  assert.deepEqual(itens.esquerda, ["arquivos", "claude"]);
  assert.deepEqual(itens.principal, ["bots", "editor", "quadros"]);
});

const gravado = () => JSON.parse(guardado.getItem("ignis.barras")!);

test("mandar para uma lateral: só o painel abre na coluna", () => {
  restaurarBarras();
  porNaBarra("kanban", "direita");
  assert.equal(gravado().aberta.direita, null);
  porNaBarra("claude", "direita");
  assert.equal(gravado().aberta.direita, "claude");
});

test("tirar o painel aberto não puxa uma página para a coluna", () => {
  restaurarBarras();
  porNaBarra("kanban", "esquerda");
  porNaBarra("arquivos", null);
  assert.equal(gravado().aberta.esquerda, null);
});

test("uma página gravada na coluna por uma versão anterior não reabre nela", () => {
  const dela = { itens: { principal: [], esquerda: ["arquivos"], direita: ["kanban", "claude"] }, aberta: { esquerda: "arquivos", direita: "kanban" }, conhecidos };
  assert.deepEqual(arrumar(dela).aberta, { esquerda: "arquivos", direita: null });
});
