// As telas que abrem na janela delas são ditas em dois lugares, a interface e o Rust, e a permissão das janelas em
// um terceiro. Se um deles ficar para trás, a janela não abre ou abre sem poder fazer nada.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { TELAS_SOLTAS } from "../src/telasSoltas.ts";

const ler = (caminho: string) => readFileSync(new URL(`../${caminho}`, import.meta.url), "utf8");

test("a interface e o Rust conhecem as mesmas telas", () => {
  const rust = ler("src-tauri/src/janelas.rs");
  const tabela = rust.slice(rust.indexOf("const TELAS"), rust.indexOf("];"));
  assert.deepEqual([...tabela.matchAll(/^\s*\("(\w+)"/gm)].map((m) => m[1]).sort(), [...TELAS_SOLTAS].sort());
});

test("as janelas soltas têm permissão para falar com o app", () => {
  const prefixo = ler("src-tauri/src/janelas.rs").match(/const PREFIXO: &str = "(.+)"/)![1];
  assert.ok(JSON.parse(ler("src-tauri/capabilities/default.json")).windows.includes(`${prefixo}*`));
});

test("todo item do menu principal tem como ir para outra janela", () => {
  const principal = ler("src/barras.ts").match(/principal: \[(.+)\]/)![1].match(/"(\w+)"/g)!.map((s) => s.slice(1, -1));
  const temJanela = new Set<string>([...TELAS_SOLTAS, "terminals", "bots"]);
  assert.deepEqual(principal.filter((id) => !temJanela.has(id)), []);
  // E um comando para isso.
  const comandos = ler("src/commands.ts");
  assert.equal([...comandos.matchAll(/id: "new\w+Window"/g)].length, principal.length);
});
