// Abrir pasta ou arquivo pelo "+" ao lado da pasta atual (e pelo botão da tela inicial).
import "./ambiente.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { dentroDaPasta, pastaDoArquivo } = await import("../src/caminhos.ts");
const fonte = (nome: string) => readFileSync(new URL(`../src/${nome}`, import.meta.url), "utf8");

test("a pasta de um arquivo é o que vem antes do nome, no Mac e no Windows", () => {
  assert.equal(pastaDoArquivo("/Users/alguem/projeto/src/App.tsx"), "/Users/alguem/projeto/src");
  assert.equal(pastaDoArquivo("C:\\projeto\\src\\App.tsx"), "C:\\projeto\\src");
  assert.equal(pastaDoArquivo("App.tsx"), "App.tsx");
});

// Item 6: arquivo na raiz do disco. "D:" sozinho, no Windows, é "a pasta atual do disco D".
test("arquivo na raiz abre a raiz, com a barra: nem a pasta atual do disco, nem o próprio arquivo", () => {
  assert.equal(pastaDoArquivo("/App.tsx"), "/");
  assert.equal(pastaDoArquivo("D:/notas.txt"), "D:/");
  assert.equal(pastaDoArquivo("D:\\notas.txt"), "D:\\");
  assert.equal(pastaDoArquivo("//servidor/pasta/notas.txt"), "//servidor/pasta/");
  // Dentro da raiz, o corte continua sendo o da última barra.
  assert.equal(pastaDoArquivo("D:/projeto/notas.txt"), "D:/projeto");
});

test("arquivo da pasta aberta não troca a pasta; arquivo de fora troca", () => {
  assert.equal(dentroDaPasta("/projeto", "/projeto/src/App.tsx"), true);
  assert.equal(dentroDaPasta("/projeto/", "/projeto/App.tsx"), true);
  assert.equal(dentroDaPasta("/projeto", "/projeto2/App.tsx"), false);
  assert.equal(dentroDaPasta("/projeto", "/outro/App.tsx"), false);
  assert.equal(dentroDaPasta(null, "/projeto/App.tsx"), false, "sem pasta aberta, abre a pasta do arquivo");
});

test("no Windows a barra invertida e as maiúsculas dão no mesmo", () => {
  assert.equal(dentroDaPasta("C:\\Projeto", "c:/projeto/src/App.tsx"), true);
  assert.equal(dentroDaPasta("C:\\Projeto", "C:\\Projeto2\\App.tsx"), false);
});

test("o + fica ao lado do nome da pasta atual, no cabeçalho da árvore", () => {
  const app = fonte("App.tsx");
  assert.match(
    app,
    /className="sidebar-top">[\s\S]*?projeto-nome[\s\S]*?<AbrirPastaOuArquivo onPasta=\{openFolder\} onArquivo=\{openAnyFile\} \/>/,
  );
  const botao = fonte("AbrirPastaOuArquivo.tsx");
  assert.match(botao, /Icone nome="mais"/);
  assert.match(botao, /Abrir pasta…/);
  assert.match(botao, /Abrir arquivo…/);
});

test("sem nada aberto, a tela inicial mostra o botão Abrir pasta ou arquivo", () => {
  assert.match(fonte("Welcome.tsx"), /<AbrirPastaOuArquivo grande onPasta=\{onAbrirPasta\} onArquivo=\{onAbrirArquivo\} \/>/);
  assert.match(fonte("AbrirPastaOuArquivo.tsx"), /const ROTULO = "Abrir pasta ou arquivo"/);
});

test("o ícone de abrir pasta saiu da barra lateral", () => {
  const barras = fonte("barras.ts");
  assert.doesNotMatch(barras, /"pasta"/);
  assert.doesNotMatch(fonte("App.tsx"), /\bpasta:\s*\{/);
});

test("abrir um arquivo de fora abre antes a pasta dele; se não der, não abre o arquivo", () => {
  assert.match(
    fonte("App.tsx"),
    /if \(!\(await openPath\(pasta\)\)\) return;\s*\n\s*\}\s*\n\s*openFile\(picked\);/,
  );
  assert.match(fonte("App.tsx"), /const openPath = async \(picked: string\): Promise<boolean> => \{\s*\n\s*if \(!\(await liberar\("trocar"\)\)\) return false;/);
});
