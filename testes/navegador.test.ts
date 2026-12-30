import assert from "node:assert/strict";
import { test } from "node:test";
import { lugarDoMouse, painelAparece, tarefaConcluida } from "../src/navegadorRegra.ts";

test("o navegador só fecha com a tarefa concluída", () => {
  assert.equal(tarefaConcluida({ ok: true, fila: [], equipe: false }), true);
  assert.equal(tarefaConcluida({ ok: false, equipe: false }), false); // falhou ou foi parado
  assert.equal(tarefaConcluida({ ok: true, pergunta: { texto: "qual o código?" }, equipe: false }), false);
  assert.equal(tarefaConcluida({ ok: true, fila: [{}], equipe: false }), false);
  assert.equal(tarefaConcluida({ ok: true, equipe: true }), false);
});

test("o painel aparece sozinho só para quem nunca o abriu nem fechou", () => {
  assert.equal(painelAparece(null, false), false);
  assert.equal(painelAparece(null, true), true);
  assert.equal(painelAparece("1", false), true);
  assert.equal(painelAparece("0", true), false);
});

test("o mouse vai em porcentagem da página, e no meio enquanto não se mexeu", () => {
  const pagina = { largura: 1000, altura: 500 };
  assert.deepEqual(lugarDoMouse({ ...pagina, mouse: { x: 250, y: 400, cliques: 0 } }), { left: "25%", top: "80%" });
  assert.deepEqual(lugarDoMouse({ ...pagina, mouse: null }), { left: "50%", top: "50%" });
  assert.deepEqual(lugarDoMouse({ ...pagina, mouse: { x: -5, y: 900, cliques: 1 } }), { left: "0%", top: "100%" });
  assert.deepEqual(lugarDoMouse({ largura: 0, altura: 0, mouse: { x: 1, y: 1, cliques: 0 } }), { left: "50%", top: "50%" });
});
