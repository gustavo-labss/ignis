// A largura que a pessoa escolheu para uma coluna: onde fica guardada, o que volta ao abrir
// o aplicativo de novo e o que entra no grid-template-columns da tela.
import "./ambiente.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { limpar } from "./ambiente.ts";

const { LISTA, chaveDaLargura, colunasDaGrade, gradeDaLista, gravarLargura, lerLarguras } = await import("../src/larguras.ts");

const COLUNAS = ["todo", "doing", "done"];

test("fechar e abrir mantém a largura escolhida", () => {
  limpar();
  gravarLargura("kanban", "doing", 320);
  // Abrir de novo é ler do zero o que ficou guardado.
  assert.deepEqual(lerLarguras("kanban", COLUNAS, 160, 480), { doing: 320 });
  assert.equal(localStorage.getItem(chaveDaLargura("kanban", "doing")), "320");
});

test("cada tela guarda a sua largura, sem pisar na da outra", () => {
  limpar();
  gravarLargura("kanban", "doing", 320);
  gravarLargura("bots", "doing", 240);
  assert.deepEqual(lerLarguras("kanban", COLUNAS, 160, 480), { doing: 320 });
  assert.deepEqual(lerLarguras("bots", ["doing"], 160, 480), { doing: 240 });
});

test("largura fora dos limites volta para dentro deles, e lixo é ignorado", () => {
  limpar();
  gravarLargura("kanban", "todo", 9000);
  gravarLargura("kanban", "doing", 10);
  localStorage.setItem(chaveDaLargura("kanban", "done"), "não é número");
  assert.deepEqual(lerLarguras("kanban", COLUNAS, 160, 480), { todo: 480, doing: 160 });
});

test("voltar ao automático apaga a escolha", () => {
  limpar();
  gravarLargura("kanban", "todo", 300);
  gravarLargura("kanban", "todo", null);
  assert.deepEqual(lerLarguras("kanban", COLUNAS, 160, 480), {});
});

test("a grade usa px em quem escolheu e o automático no resto", () => {
  assert.equal(
    colunasDaGrade(COLUNAS, { doing: 320 }, "minmax(150px, 1fr)"),
    "minmax(150px, 1fr) 320px minmax(150px, 1fr)",
  );
  assert.equal(gradeDaLista({}, "var(--bots-lista)", 220), "var(--bots-lista) minmax(0, 1fr)");
  assert.equal(
    gradeDaLista({ [LISTA]: 260 }, "var(--bots-lista)", 220),
    "min(260px, max(220px, 100% - 320px)) minmax(0, 1fr)",
  );
});

test("a lista escolhida larga demais para no mínimo do detalhe", () => {
  // Painel de 560 px com a lista em 420: sobrariam 140 para o detalhe, menos que o mínimo de 320.
  // A grade resolve isso sozinha: min(420px, max(220px, 560px - 320px)) = 240px.
  const grade = gradeDaLista({ [LISTA]: 420 }, "var(--bots-lista)", 220);
  assert.equal(grade, "min(420px, max(220px, 100% - 320px)) minmax(0, 1fr)");
  // E a lista nunca cai abaixo do mínimo dela, mesmo num painel estreitíssimo.
  assert.match(grade, /max\(220px, /);
});
