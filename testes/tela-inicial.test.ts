// O IGNIS abre na tela de Bots, sem mudar a ordem dos ícones do menu.
import "./ambiente.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { telaInicial, TELA_INICIAL } = await import("../src/telaInicial.ts");
const { arrumar, ehVisao } = await import("../src/barras.ts");
const fonte = (nome: string) => readFileSync(new URL(`../src/${nome}`, import.meta.url), "utf8");

test("ao abrir, a primeira tela é a de Bots", () => {
  assert.equal(TELA_INICIAL, "bots");
  assert.equal(telaInicial(arrumar(null).itens.principal.filter(ehVisao)), "bots");
});

test("a ordem dos ícones do menu principal continua a mesma", () => {
  assert.deepEqual(arrumar(null).itens.principal, ["editor", "terminals", "graph", "kanban", "notas", "bots", "quadros"]);
  // Quem mexeu na barra também fica com a ordem dela, e abre nos Bots mesmo estando no fim.
  const dela = { itens: { principal: ["quadros", "editor", "bots"], esquerda: ["arquivos"], direita: [] }, conhecidos: ["editor", "bots", "quadros", "arquivos"] };
  const { itens } = arrumar(dela);
  assert.deepEqual(itens.principal.slice(0, 3), ["quadros", "editor", "bots"]);
  assert.equal(telaInicial(itens.principal.filter(ehVisao)), "bots");
});

test("sem os Bots no menu, abre na primeira tela que estiver lá", () => {
  assert.equal(telaInicial(["kanban", "editor"]), "kanban");
  assert.equal(telaInicial([]), null);
});

test("o app usa essa tela ao abrir", () => {
  assert.match(fonte("App.tsx"), /useState<View>\(\(\) => telaInicial\(barras\.itens\.principal\.filter\(ehVisao\)\) \?\? "vazio"\)/);
});
