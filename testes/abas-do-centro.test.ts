// As abas do dock central: uma tela aberta vira aba, dá para voltar a ela e dá para fechá-la.
import "./ambiente.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { abasQueCabem, aoAbrirDaBarra, comAba, comNaoSalvo, dobrarAbas, ondeAparece, pedidoDeFechar, semAba } = await import("../src/abasDoCentro.ts");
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
  const abrir = app.slice(app.indexOf("const abrirVisao"), app.indexOf("const abrirVisao") + 900);
  assert.match(abrir, /foraRef\.current\(id\)\) return mostrarFora\.current\(id\)/);
  assert.ok(abrir.indexOf("foraRef") < abrir.indexOf("comAba"), "a janela separada é vista antes de abrir a aba");
});

test("o dock mostra os ícones do menu principal mais as abas", () => {
  assert.match(fonte("App.tsx"), /itens=\{\[\.\.\.itensDe\("principal"\), \.\.\.abasDoDock\(\)\]\}/);
});

test("as abas vêm depois de um risco, separadas dos ícones fixos", () => {
  const barra = fonte("Barra.tsx");
  assert.match(barra, /const risco = <span className="barra-risco" aria-hidden="true" \/>;/);
  assert.match(barra, /\{n === primeiraAba && risco\}/);
});

test("a aba também fecha pelo botão do meio do mouse e por Delete", () => {
  const barra = fonte("Barra.tsx");
  assert.match(barra, /onAuxClick=\{\(e\) => e\.button === 1 && i\.onFechar\?\.\(\)\}/);
  assert.match(barra, /\["Delete", "Backspace"\]\.includes\(e\.key\)/);
});

test("o botão direito numa aba de página só oferece fechar", () => {
  const app = fonte("App.tsx");
  assert.match(app, /texto: "Fechar", onEscolher: \(\) => void fecharAba\(pagina\)/);
  assert.match(app, /texto: "Fechar todas as páginas", onEscolher: \(\) => void fecharAsPaginas\(\)/);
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

// --- Muitas abas: o "+N" no fim da barra ---

test("enquanto cabe, nenhuma aba vai para o +N (a conta é da barra, não da janela)", () => {
  // Barra de 900px, vaga de 36px, 7 ícones fixos, risco de 5px: três abas cabem com folga.
  assert.equal(abasQueCabem(900, 36, 7, 5, 3), 3);
  assert.equal(abasQueCabem(365, 36, 7, 5, 3), 3, "no limite exato ainda cabe");
  assert.equal(abasQueCabem(900, 36, 7, 5, 0), 0);
});

test("sem espaço, uma vaga vira o +N e o resto das abas vai para dentro dele", () => {
  // 340px: sobram 83px para as abas; uma vira o "+N", então só uma aba fica à vista.
  assert.equal(abasQueCabem(340, 36, 7, 5, 3), 1);
  // Barra apertada demais: a aba ativa fica assim mesmo.
  assert.equal(abasQueCabem(200, 36, 7, 5, 3), 1);
  assert.equal(abasQueCabem(500, 36, 7, 5, 8), 5);
});

test("vão para o +N as inativas mais antigas; a ativa nunca sai", () => {
  const abas = ["config", "arquivos", "claude"];
  assert.deepEqual(dobrarAbas(abas, "config", 3), { visiveis: abas, escondidas: [] });
  assert.deepEqual(dobrarAbas(abas, "claude", 2), { visiveis: ["arquivos", "claude"], escondidas: ["config"] });
  // A ativa é a mais antiga: ela fica e sai a inativa mais velha.
  assert.deepEqual(dobrarAbas(abas, "config", 2), { visiveis: ["config", "claude"], escondidas: ["arquivos"] });
  assert.deepEqual(dobrarAbas(abas, "config", 1), { visiveis: ["config"], escondidas: ["arquivos", "claude"] });
});

test("o +N abre um menu com as páginas escondidas e o fechar todas", () => {
  const barra = fonte("Barra.tsx");
  assert.match(barra, /abasQueCabem\(cabe\.espaco, cabe\.passo, fixos\.length, cabe\.risco, todasAsAbas\.length\)/);
  assert.match(barra, /\+\{guardadas\.length\}/);
  assert.match(barra, /texto: "Fechar todas as páginas", onEscolher: onFecharPaginas/);
  assert.match(barra, /onEscolher: \(\) => onAbrir\(i\.id\)/, "clicar no nome ativa a página");
  // Mede a barra, não a janela: deitada, a fila de itens; em pé, o que a faixa deixa para ela.
  assert.match(barra, /fila\?\.clientWidth \?\? 0/);
  assert.match(barra, /: sobraDaFaixa\(\) - vazio\(parseFloat\(estilo\.paddingTop\)\)/);
  assert.match(barra, /pai\.clientHeight - vazio\(parseFloat\(dele\.paddingTop\)\) - vazio\(parseFloat\(dele\.paddingBottom\)\) - outros/);
  assert.match(barra, /if \(el\.parentElement\) o\.observe\(el\.parentElement\);/, "em pé, quem muda com a janela é a faixa");
});

// --- Página com alteração não salva ---

test("a página de mentira avisa que tem coisa não salva, e o aviso some ao salvar", () => {
  const vazio = {};
  const comeco = comNaoSalvo(vazio, "mentira", "Página de teste", true);
  assert.deepEqual(comeco, { mentira: "O que você começou em Página de teste será perdido." });
  const login = comNaoSalvo(comeco, "mentira", "Página de teste", "O login em andamento será cancelado.");
  assert.deepEqual(login, { mentira: "O login em andamento será cancelado." });
  // O que salva sozinho não mostra ponto.
  assert.deepEqual(comNaoSalvo(login, "mentira", "Página de teste", false), {});
  assert.equal(comNaoSalvo(vazio, "mentira", "Página de teste", false), vazio, "nada mudou: a mesma lista");
});

test("fechar uma página não salva pergunta antes, com o botão vermelho", () => {
  const mapa = comNaoSalvo({}, "config", "Configurações", true);
  assert.deepEqual(pedidoDeFechar(mapa, ["config"]), {
    titulo: "Fechar sem salvar?",
    texto: "O que você começou em Configurações será perdido.",
    rotuloConfirmar: "Fechar",
    perigo: true,
  });
  assert.equal(pedidoDeFechar(mapa, ["arquivos"]), null, "o que está salvo fecha direto");
  assert.equal(pedidoDeFechar({}, ["config"]), null);
  // Fechar todas as páginas junta os avisos numa pergunta só.
  const duas = comNaoSalvo(mapa, "mentira", "Página de teste", "O login em andamento será cancelado.");
  assert.deepEqual(pedidoDeFechar(duas, ["config", "mentira"])?.detalhes, ["O login em andamento será cancelado."]);
});

test("a aba com coisa não salva mostra o ponto, e o +N mostra o ponto da que está escondida", () => {
  const barra = fonte("Barra.tsx");
  // O aviso vale para a dica e para o leitor de tela: os dois usam o mesmo nome.
  assert.match(barra, /nomeDoItem = \(i: ItemDaBarra\) => \(i\.naoSalvo \? `\$\{i\.rotulo\} · alteração não salva` : i\.rotulo\)/);
  assert.match(barra, /<Dica texto=\{nomeDoItem\(i\)\}>/);
  assert.match(barra, /aria-label=\{nomeDoItem\(i\)\}/);
  assert.match(barra, /\{i\.naoSalvo && <span className="barra-ponto"/);
  assert.match(barra, /\{guardadas\.some\(\(i\) => i\.naoSalvo\) && <span className="barra-ponto"/);
  const css = fonte("Barra.css");
  assert.match(css, /\.barra-ponto \{[^}]*top: 0;[^}]*left: 0;[^}]*width: var\(--ig-alt-ponto\);[^}]*background: var\(--accent\);/s);
});

test("as Configurações avisam enquanto o JSON dos tipos de projeto não foi salvo", async () => {
  const { porSalvar } = await import("../src/rascunhoDosProjetos.ts");
  // Antes de ler o arquivo não há com o que comparar: nada de aviso.
  assert.equal(porSalvar(null, "{}"), false);
  assert.equal(porSalvar("{}", "{}"), false);
  assert.equal(porSalvar("{}", "{ }"), true);
  const config = fonte("Configuracoes.tsx");
  assert.match(config, /const mudado = porSalvar\(perfis\?\.usuario \?\? null, texto\);/);
  assert.match(config, /avisar\.current\?\.\(mudado\);/);
  assert.match(fonte("registroDeTelas.tsx"), /onNaoSalvo=\{c\.onNaoSalvo\}/);
});

test("a página declara o não salvo pelo registro de telas, e o App pergunta antes de fechar a aba", () => {
  assert.match(fonte("registroDeTelas.tsx"), /onNaoSalvo: \(aviso: string \| boolean\) => void;/);
  const app = fonte("App.tsx");
  assert.match(app, /onNaoSalvo: \(aviso\) => setNaoSalvo\(\(m\) => comNaoSalvo\(m, id, telaRegistrada\(id\)\?\.titulo \?\? "", aviso\)\)/);
  assert.match(app, /const pedido = pedidoDeFechar\(naoSalvo, \[id\]\);\s*\n\s*if \(pedido && !\(await confirmar\(pedido\)\)\) return;/);
  assert.match(app, /naoSalvo: !!naoSalvo\[id\]/);
});
