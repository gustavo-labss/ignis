// Confere os temas próprios do IGNIS (IGNIS e IGNIS Preto e Branco) sem precisar compilar o
// TypeScript: lê os arquivos como texto.
//
// O que é garantido aqui:
//   1. Cada tema tem exatamente as chaves de TOKENS. Chave a mais ou a menos apagaria, na
//      sincronização, os temas que o usuário criou.
//   2. Texto, estado e sintaxe passam de 4,5:1 sobre o fundo do editor, e o texto do
//      terminal passa sobre o fundo do terminal.
//   3. No preto e branco, duas faixas vizinhas do grafo se distinguem uma da outra.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";

const RAIZ = dirname(dirname(fileURLToPath(import.meta.url)));
const temas = readFileSync(join(RAIZ, "src", "themes.ts"), "utf8");

const def = /const DEF = \[([\s\S]*?)\] as const;/.exec(temas)[1];
const chavesTokens = [...def.matchAll(/\["([a-zA-Z0-9]+)",/g)].map((m) => m[1]);
const grupos = Object.fromEntries([...def.matchAll(/\["([a-zA-Z0-9]+)", "[^"]*", "([^"]+)"\]/g)].map((m) => [m[1], m[2]]));

/** As cores do arquivo de um tema, lidas do texto. */
function coresDe(arquivo) {
  const fonte = readFileSync(join(RAIZ, "src", arquivo), "utf8");
  const corpo = /const CORES: ThemeColors = \{([\s\S]*?)\n\};/.exec(fonte)[1];
  return Object.fromEntries([...corpo.matchAll(/([a-zA-Z0-9]+): "(#[0-9a-f]{6})"/g)].map((m) => [m[1], m[2]]));
}

const NOSSOS = [
  ["IGNIS", coresDe("temaIgnis.ts")],
  ["IGNIS Preto e Branco", coresDe("temaPretoEBranco.ts")],
];

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

test("os temas do IGNIS têm exatamente as chaves de TOKENS", () => {
  assert.ok(chavesTokens.length >= 40, "não achei a lista de tokens em themes.ts");
  for (const [nome, cores] of NOSSOS) assert.deepEqual(Object.keys(cores), chavesTokens, nome);
});

test("todas as cores estão em #rrggbb minúsculo", () => {
  for (const [nome, cores] of NOSSOS) {
    for (const [k, v] of Object.entries(cores)) assert.match(v, /^#[0-9a-f]{6}$/, `${nome}: ${k} = ${v}`);
  }
});

test("texto, estado e sintaxe passam de 4,5:1 sobre o fundo do editor", () => {
  const ruins = [];
  for (const [nome, cores] of NOSSOS) {
    for (const [k, v] of Object.entries(cores)) {
      if (!["Texto", "Estado", "Sintaxe"].includes(grupos[k])) continue;
      const r = contraste(v, cores.bg1);
      if (r < 4.5) ruins.push(`${nome}: ${k} ${v} = ${r.toFixed(2)}:1`);
    }
  }
  assert.deepEqual(ruins, []);
});

test("o texto do terminal passa de 4,5:1 sobre o fundo do terminal", () => {
  for (const [nome, cores] of NOSSOS) assert.ok(contraste(cores.termFg, cores.termBg) >= 4.5, nome);
});

test("no preto e branco, faixas vizinhas do grafo se distinguem, e todas aparecem no fundo", () => {
  const cores = coresDe("temaPretoEBranco.ts");
  const faixas = Array.from({ length: 6 }, (_, i) => cores[`lane${i}`]);
  for (let i = 0; i < faixas.length; i++) {
    const vizinha = faixas[(i + 1) % faixas.length];
    const r = contraste(faixas[i], vizinha);
    assert.ok(r >= 2.5, `faixa ${i} e ${(i + 1) % faixas.length}: ${r.toFixed(2)}:1`);
    assert.ok(contraste(faixas[i], cores.bg1) >= 3, `faixa ${i} no fundo`);
  }
});
