// A ordem das barras: o que veio de fábrica, o que a pessoa mudou e o que uma versão nova acrescenta.
import "./ambiente.ts";
import test from "node:test";
import assert from "node:assert/strict";

const { arrumar } = await import("../src/barras.ts");
const conhecidos = ["editor", "terminals", "graph", "kanban", "notas", "bots", "arquivos", "pasta", "git", "claude"];

test("Abrir pasta vem antes de Arquivos, também para quem não mexeu na barra", () => {
  assert.deepEqual(arrumar(null).itens.esquerda, ["pasta", "arquivos"]);
  const antiga = { itens: { principal: ["editor"], esquerda: ["arquivos", "pasta"], direita: ["claude"] }, conhecidos };
  assert.deepEqual(arrumar(antiga).itens.esquerda, ["pasta", "arquivos"]);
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
  assert.deepEqual(itens.esquerda, ["arquivos", "claude", "pasta"]);
  assert.deepEqual(itens.principal, ["bots", "editor", "quadros"]);
});
