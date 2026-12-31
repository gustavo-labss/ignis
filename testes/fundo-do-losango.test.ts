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

test("toda peça mede sozinha a cor do fundo onde está, sem olhar o id do tema", () => {
  const embrulho = readFileSync(new URL("../src/ui/Losango.tsx", import.meta.url), "utf8");
  assert.ok(embrulho.includes("useFundoDoElemento"), "o embrulho devia medir a cor real do fundo");
  assert.match(embrulho, /fundo: superficie/, "a superfície medida devia chegar na peça");
  assert.match(embrulho, /fundo \?\? medido|fundo\?:/, "quem passar fundo à mão continua mandando");

  // Ninguém decide pelo nome do tema: nos temas do usuário o aplicativo não sabe o nome.
  for (const arquivo of ["../src/Logo.tsx", "../src/ui/Losango.tsx", "../src/fundoDoElemento.ts"]) {
    const fonte = readFileSync(new URL(arquivo, import.meta.url), "utf8");
    assert.ok(!/PRETO_E_BRANCO_ID|data-tema|tema\.id/.test(fonte), `${arquivo} não pode decidir pelo id do tema`);
  }
});

test("a medida é no montar e na troca de tema, nunca a cada quadro", () => {
  const fonte = readFileSync(new URL("../src/fundoDoElemento.ts", import.meta.url), "utf8");
  assert.ok(fonte.includes("MutationObserver"), "a troca de tema reescreve as cores na raiz; é o que se vigia");
  assert.match(fonte, /attributeFilter: \["style", "class", "data-theme"\]/);
  assert.ok(!/requestAnimationFrame|setInterval/.test(fonte), "medir a cada quadro custaria caro");
});
