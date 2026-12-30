// As abas do dock central: uma tela aberta vira aba, dá para voltar a ela e dá para fechá-la.
import "./ambiente.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { aoAbrirDaBarra, comAba, ondeAparece, semAba } = await import("../src/abasDoCentro.ts");
const fonte = (nome: string) => readFileSync(new URL(`../src/${nome}`, import.meta.url), "utf8");

test("a tela aberta vira aba, na ordem em que foi aberta, e não repete", () => {
  const abas = comAba(comAba([], "config"), "arquivos");
  assert.deepEqual(abas, ["config", "arquivos"]);
  assert.equal(comAba(abas, "config"), abas);
});

test("fechar a aba tira só ela; fechar o que não está aberto não mexe na lista", () => {
  const abas = comAba(comAba([], "config"), "arquivos");
  assert.deepEqual(semAba(abas, "config"), ["arquivos"]);
  assert.equal(semAba(abas, "notas"), abas);
});

test("a página aberta por uma barra lateral vai para o centro com aba, e a coluna fecha", () => {
  assert.deepEqual(aoAbrirDaBarra("esquerda"), { aba: true, recolher: "esquerda" });
  assert.deepEqual(aoAbrirDaBarra("direita"), { aba: true, recolher: "direita" });
});

test("a tela do menu principal já está no centro: o ícone dela é a aba", () => {
  assert.deepEqual(aoAbrirDaBarra("principal"), { aba: false, recolher: null });
  assert.deepEqual(aoAbrirDaBarra(null), { aba: false, recolher: null });
});

test("em aba, a tela aparece no centro; sem aba, na coluna da barra dela", () => {
  assert.equal(ondeAparece("esquerda", true), "principal");
  assert.equal(ondeAparece("esquerda", false), "esquerda");
  assert.equal(ondeAparece("principal", false), "principal");
});

test("a aba do dock tem um x para fechar", () => {
  const barra = fonte("Barra.tsx");
  assert.match(barra, /onFechar/);
  assert.match(barra, /rotulo=\{`Fechar \$\{i\.rotulo\}`\}/);
});

test("quem já está em janela separada volta para a janela dela, sem virar aba repetida", () => {
  const app = fonte("App.tsx");
  const abrir = app.slice(app.indexOf("const abrirVisao"), app.indexOf("const abrirVisao") + 400);
  assert.match(abrir, /foraRef\.current\(id\)\) return mostrarFora\.current\(id\)/);
  assert.ok(abrir.indexOf("foraRef") < abrir.indexOf("comAba"), "a janela separada é vista antes de abrir a aba");
});

test("o dock mostra os ícones do menu principal mais as abas", () => {
  assert.match(fonte("App.tsx"), /itens=\{\[\.\.\.itensDe\("principal"\), \.\.\.abasDoDock\(\)\]\}/);
});

test("as abas vêm depois de um risco, separadas dos ícones fixos", () => {
  assert.match(fonte("Barra.tsx"), /primeiraAba && <span className="barra-risco"/);
});

test("a aba também fecha pelo botão do meio do mouse e por Delete", () => {
  const barra = fonte("Barra.tsx");
  assert.match(barra, /onAuxClick=\{\(e\) => e\.button === 1 && i\.onFechar\?\.\(\)\}/);
  assert.match(barra, /\["Delete", "Backspace"\]\.includes\(e\.key\)/);
});

test("o botão direito numa aba de página só oferece fechar", () => {
  const app = fonte("App.tsx");
  assert.match(app, /texto: "Fechar", onEscolher: \(\) => fecharAba\(pagina\)/);
  assert.match(app, /texto: "Fechar todas as páginas", onEscolher: fecharAsPaginas/);
});

test("mover a tela de lugar não desmonta nada: o elemento dela é que muda de coluna", () => {
  const vista = fonte("Vista.tsx");
  assert.match(vista, /destino\.appendChild\(casa\)/);
  // A tela da aba fica montada enquanto a aba existir, mesmo com outra na frente.
  assert.match(fonte("App.tsx"), /abas\.includes\(t\.id\)\)\.map\(\(t\) => \(\s*<Vista/);
});

test("o editor pergunta pelo que não foi salvo antes de fechar a aba, a tela e a janela", () => {
  const ed = fonte("useEditor.tsx");
  assert.match(ed, /perguntar\.pendentes\(\[file\], "aba"\)/);
  assert.match(ed, /const liberar = async \(motivo: "trocar" \| "janela"\)/);
  const app = fonte("App.tsx");
  assert.match(app, /if \(!\(await liberar\("trocar"\)\)\) return false;/);
  assert.match(app, /if \(!\(await liberarRef\.current\("janela"\)\)\) return event\.preventDefault\(\);/);
  // Indo para a janela própria, o que está escrito vai junto, e volta se a janela não abrir.
  assert.match(app, /const abertos = id === "editor" && !foraDaqui\(id\) \? editor\.entregar\(\) : null;/);
  assert.match(app, /if \(abertos\) editor\.receber\(abertos\);/);
});
