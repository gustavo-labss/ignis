// A peça do losango precisa saber se está sobre fundo claro ou escuro para o contorno aparecer.
// Essa escolha é pela COR que o fundo tem de verdade, nunca pelo id do tema: só assim vale nos
// temas claros e nos que o usuário criou, que o aplicativo não conhece.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canaisDaCor, fundoClaro } from "../src/corDoFundo.ts";

test("lê a cor nos formatos que o navegador e os temas usam", () => {
  assert.deepEqual(canaisDaCor("rgb(208, 208, 208)"), [208, 208, 208]);
  assert.deepEqual(canaisDaCor("rgba(10, 10, 10, 0.6)"), [10, 10, 10]);
  assert.deepEqual(canaisDaCor("rgb(0 0 0 / 50%)"), [0, 0, 0]);
  assert.deepEqual(canaisDaCor("#0b1224"), [11, 18, 36]);
  assert.deepEqual(canaisDaCor("#fff"), [255, 255, 255]);
  assert.equal(canaisDaCor("transparent"), null);
  assert.equal(canaisDaCor(""), null);
});

test("fundo claro e fundo escuro, pelo brilho da cor", () => {
  // Molduras e páginas que existem no aplicativo.
  for (const clara of ["#ffffff", "#d0d0d0", "rgb(208, 208, 208)", "#f5f3ee"])
    assert.ok(fundoClaro(clara), `${clara} devia contar como claro`);
  for (const escura of ["#000000", "#0a0a0a", "#0b1224", "rgb(40, 42, 54)", "#313442"])
    assert.ok(!fundoClaro(escura), `${escura} devia contar como escuro`);
});

test("cor que não dá para ler conta como escura, que é o fundo da maioria dos temas", () => {
  assert.equal(fundoClaro("nenhuma"), false);
  assert.equal(fundoClaro(""), false);
});

test("o logo do rodapé não olha o id do tema para escolher o fundo da peça", () => {
  const fonte = readFileSync(new URL("../src/Logo.tsx", import.meta.url), "utf8");
  assert.ok(fonte.includes("useFundoDoElemento"), "o logo devia medir a cor real do rodapé");
  assert.ok(!/PRETO_E_BRANCO_ID|data-tema|tema\.id/.test(fonte), "o logo não pode decidir pelo id do tema");
});
