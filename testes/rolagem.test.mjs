// A barra de rolagem fina e sempre à vista mora num arquivo só: src/rolagem.css.
// Este teste guarda as duas coisas que a desfazem sem ninguém notar:
//   1. `scrollbar-width` ou `scrollbar-color` em qualquer arquivo de src: no WebKit e no
//      Chromium elas desligam o desenho de `::-webkit-scrollbar` no mesmo elemento, e a
//      barra volta a ser a do sistema (ou some de vez, com `scrollbar-width: none`).
//   2. O arquivo deixar de ser carregado no src/main.tsx, que é a entrada das três janelas
//      (principal, Terminais e Bots).
// Fora disso o teste não opina: largura, cor e cantos são escolha do arquivo.

import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";

const RAIZ = dirname(dirname(fileURLToPath(import.meta.url)));
const SRC = join(RAIZ, "src");

/** Todo arquivo de estilo ou de componente dentro de src, em qualquer subpasta. */
function arquivos(pasta) {
  const achados = [];
  for (const nome of readdirSync(pasta)) {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) achados.push(...arquivos(caminho));
    else if (/\.(css|tsx?)$/.test(nome)) achados.push(caminho);
  }
  return achados;
}

test("nenhum arquivo de src usa scrollbar-width nem scrollbar-color", () => {
  const culpados = [];
  for (const caminho of arquivos(SRC)) {
    const texto = readFileSync(caminho, "utf8");
    for (const [i, linha] of texto.split("\n").entries()) {
      // A explicação em src/rolagem.css cita os dois nomes de propósito; comentário não conta.
      if (/^\s*(\/\/|\*|\/\*)/.test(linha)) continue;
      if (/\bscrollbar-(width|color)\b/.test(linha)) {
        culpados.push(`${relative(RAIZ, caminho)}:${i + 1}  ${linha.trim()}`);
      }
    }
  }
  assert.deepEqual(culpados, [], `essas linhas apagam a barra fina:\n${culpados.join("\n")}`);
});

test("src/main.tsx carrega a regra da barra para as três janelas", () => {
  const main = readFileSync(join(SRC, "main.tsx"), "utf8");
  assert.match(main, /^import "\.\/rolagem\.css";$/m);
});

test("a regra vale para tudo e pinta a barra com a cor de destaque do tema", () => {
  const css = readFileSync(join(SRC, "rolagem.css"), "utf8");
  assert.match(css, /\*::-webkit-scrollbar\s*\{/, "a largura tem que valer para qualquer área que rola");
  assert.match(css, /--cor-da-rolagem:[^;]*var\(--accent\)/, "a cor é a do tema, não uma escrita na mão");
  assert.match(css, /background-clip:\s*padding-box/, "é o que transforma a barra larga num traço fino");
});

test("o quadro do kanban rola só para os lados, e cada coluna rola os cartões dela", () => {
  // A barra de baixo ocupa 7px. Com `overflow-y` livre, eles viravam uma segunda barra, em pé, sem nada para rolar.
  // As duas regras andam juntas: esconder no quadro só é seguro porque a coluna rola sozinha.
  const css = readFileSync(join(SRC, "Quadros.css"), "utf8");
  const regra = (seletor) => css.match(new RegExp(`^\\${seletor} \\{[^}]*\\}`, "m"))?.[0] ?? "";
  assert.match(regra(".kanban"), /overflow-x:\s*auto/);
  assert.match(regra(".kanban"), /overflow-y:\s*hidden/);
  assert.match(regra(".kb-cards"), /overflow-y:\s*auto/);
});
