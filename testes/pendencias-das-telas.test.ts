// As seis travas da revisão das telas (453cc05), uma a uma. Cada teste daqui falha no código de antes.
// A lista das decisões está em _equipe/revisoes/telas-e-kanban-pendencias.md, seção Telas.
import "./ambiente.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const fonte = (nome: string) => readFileSync(new URL(`../src/${nome}`, import.meta.url), "utf8");

test("1 · texto não salvo não some calado: fechar, atualizar, trocar de seção e abrir pasta", async () => {
  const { escreverRascunho, lerRascunho, limparRascunho, porSalvar } = await import("../src/rascunhoDosProjetos.ts");
  // Trocar de seção desmonta a seção: o que foi escrito mora fora dela e volta inteiro.
  limparRascunho();
  assert.equal(lerRascunho(), null, "sem rascunho, a seção parte do que está no arquivo");
  escreverRascunho('{"dev": ["testar"]}');
  assert.equal(lerRascunho(), '{"dev": ["testar"]}', "o texto sobrevive à troca de seção");
  assert.equal(porSalvar("{}", lerRascunho()!), true, "e o ponto da aba continua aceso");
  limparRascunho();
  assert.equal(lerRascunho(), null, "salvar, desfazer ou fechar a página esquece o rascunho");

  const config = fonte("Configuracoes.tsx");
  assert.match(config, /useState\(\(\) => lerRascunho\(\) \?\? ""\)/, "a seção nasce com o rascunho");
  assert.match(config, /if \(lerRascunho\(\) === null\) setTextoAqui\(p\.usuario\)/, "o arquivo não passa por cima do rascunho");
  assert.match(config, /limparRascunho\(\)/);
  // O aviso não é apagado ao desmontar a seção: antes ele sumia junto com o texto.
  assert.doesNotMatch(config, /return \(\) => avisar\.current\?\.\(false\)/);

  const app = fonte("App.tsx");
  // Fechar a janela e o botão Atualizar passam pela mesma pergunta das abas.
  assert.match(
    app,
    /if \(motivo === "janela"\) \{\s*\n\s*const pedido = pedidoDeFechar\(naoSalvo, Object\.keys\(naoSalvo\)\);\s*\n\s*if \(pedido && !\(await confirmar\(pedido\)\)\) return false;/,
  );
  // Abrir a primeira pasta não pode remontar a tela noutro lugar: uma montagem só, com ou sem pasta.
  assert.equal(app.match(/TELAS_DO_REGISTRO\.filter/g)?.length, 1, "as telas do registro têm uma montagem só");
  assert.equal(app.match(/vista\(\s*"bots",/g)?.length, 1, "a tela dos bots tem uma montagem só");
});

test("2 · abrir arquivo de fora pergunta antes, mostrando a pasta que vai abrir", async () => {
  const { FRASE_DO_GIT, perguntaDaPasta } = await import("../src/avisoDaPasta.ts");
  const pedido = perguntaDaPasta("/Users/alguem/baixados/projeto");
  assert.match(pedido.titulo, /pasta/i);
  assert.deepEqual(pedido.detalhes, ["/Users/alguem/baixados/projeto"], "a pasta aparece na pergunta");
  assert.ok(pedido.texto.includes(FRASE_DO_GIT), "o aviso do Git entra no texto");
  assert.equal(pedido.rotuloConfirmar, "Abrir a pasta");

  const app = fonte("App.tsx");
  assert.match(
    app,
    /const pasta = pastaDoArquivo\(picked\);[\s\S]{0,200}?if \(!\(await confirmar\(perguntaDaPasta\(pasta\)\)\)\) return;/,
    "a pergunta vem antes de abrir a pasta",
  );
});

test("3 · sem pasta, abrir pelo ícone cai nos bots, com uma montagem só da tela", async () => {
  const { AVISO_PRECISA_DE_PASTA, semPastaParaTrabalhar } = await import("../src/semPasta.ts");
  const { precisaDePasta, telaSemPasta } = await import("../src/telaInicial.ts");
  assert.equal(precisaDePasta("bots"), false, "os bots funcionam sem pasta");
  assert.equal(precisaDePasta("editor"), true);
  assert.equal(telaSemPasta(["bots", "editor"], () => false), "bots");
  // Com os bots em outra janela, ou fora do menu principal, sobram as boas-vindas.
  assert.equal(telaSemPasta(["bots"], (id) => id === "bots"), "boas-vindas");
  assert.equal(telaSemPasta(["editor"], () => false), "boas-vindas");
  // O bot só fica sem onde trabalhar quando nem a janela nem ele têm pasta.
  assert.equal(semPastaParaTrabalhar(null, undefined, false), true);
  assert.equal(semPastaParaTrabalhar(null, "/projeto", false), false);
  assert.equal(semPastaParaTrabalhar("/projeto", undefined, false), false);
  assert.equal(semPastaParaTrabalhar(null, undefined, true), false, "bot parado não precisa de pasta");

  const app = fonte("App.tsx");
  assert.match(app, /if \(!rootRef\.current && precisaDePasta\(id\)\) return setStatus\(AVISO_PRECISA_DE_PASTA\)/);
  assert.ok(AVISO_PRECISA_DE_PASTA.length > 0);
  // Sem pasta, o menu principal só mostra o que funciona sem ela.
  assert.match(app, /\(root \|\| \(b === "principal" && !precisaDePasta\(id\)\)\)/);
  // A tela dos bots recebe o jeito de abrir pasta e sabe que está sem pasta.
  assert.match(app, /semPasta=\{!root && inicioResolvido\}/);
  const bots = fonte("Bots.tsx");
  assert.match(bots, /<AbrirPastaOuArquivo grande onPasta=\{onAbrirPasta\} onArquivo=\{onAbrirArquivo\} \/>/);
  assert.match(fonte("Bots.css"), /\.bots-abrir-pasta \{[^}]*position: sticky;[^}]*top: 0;/s);
  // O aviso do bot sem pasta não vira erro: a mensagem escrita fica guardada.
  assert.match(fonte("BotSemPasta.tsx"), /não tem pasta para trabalhar/);
});

test("4 · abas: voltar mantém a aba, nada de ícone repetido e fechar todas fecha as laterais", () => {
  const app = fonte("App.tsx");
  const registro = fonte("registroDeTelas.tsx");
  // "Voltar" troca de tela e mantém a aba; o × e o Delete é que fecham.
  assert.match(registro, /onVoltar: \(\) => void;/);
  assert.match(registro, /onVoltar=\{c\.onVoltar\}/);
  assert.doesNotMatch(registro, /onFechar=\{c\.onFechar\}/);
  assert.match(fonte("Configuracoes.tsx"), /onVoltar/);
  // A tela anterior é guardada em toda troca, não só ao abrir uma aba do registro.
  assert.match(app, /if \(telaDeAgora\.current === view\) return;\s*\n\s*antesDaAba\.current = telaDeAgora\.current;/);
  // Ícone repetido: a aba de quem voltou ao menu principal sai da lista.
  assert.match(app, /\.filter\(\(id\) => !barras\.itens\.principal\.includes\(id as ItemId\)\)/);
  assert.match(app, /setAbas\(\(l\) => l\.filter\(\(id\) => !barras\.itens\.principal\.includes\(id as ItemId\)\)\);\s*\n\s*\}, \[barras\]\)/);
  // "Fechar todas as páginas" leva todas as abas, inclusive as que vieram das laterais.
  assert.match(app, /const paginas = \[\.\.\.abas\];/);
  assert.match(app, /setAbas\(\[\]\);/);
  // O menu da aba de página só fecha, e o botão direito funciona mesmo sem pasta aberta.
  assert.match(app, /const pagina = item && \(ehTelaRegistrada\(item\) \|\| emAba\(item\)\) \? item : null;/);
  assert.match(app, /if \(root \|\| pagina\) setMenuDaBarra/);
  const barra = fonte("Barra.tsx");
  // Depois do Delete o foco fica na barra, não no corpo da página.
  assert.match(barra, /focoDepois\.current = \{ id: alvo, vizinho: \(telas\[n \+ 1\] \?\? telas\[n - 1\]\)\?\.id \};/);
  assert.match(barra, /\?\.focus\(\);/);
  // Em janela baixa a barra em pé aperta, para não cobrir a engrenagem do rodapé.
  assert.match(fonte("Barra.css"), /@media \(max-height: 640px\) \{[\s\S]*?gap: 4px;/);
  assert.match(fonte("App.css"), /@media \(max-height: 640px\) \{[\s\S]*?\.faixa-recolher \{/);
});

test("5 · Arquivos e Claude são painéis: o clique reabre a coluna, sem aba", async () => {
  const { aoAbrirDaBarra, ehPainel } = await import("../src/abasDoCentro.ts");
  assert.equal(ehPainel("arquivos"), true);
  assert.equal(ehPainel("claude"), true);
  assert.equal(ehPainel("kanban"), false);
  // Painel não vira aba nem recolhe a coluna; página de barra lateral vira aba e recolhe.
  assert.deepEqual(aoAbrirDaBarra("esquerda", "arquivos"), { aba: false, recolher: null });
  assert.deepEqual(aoAbrirDaBarra("direita", "claude"), { aba: false, recolher: null });
  assert.deepEqual(aoAbrirDaBarra("esquerda", "kanban"), { aba: true, recolher: "esquerda" });
  assert.deepEqual(aoAbrirDaBarra("principal", "bots"), { aba: false, recolher: null });
  assert.match(fonte("App.tsx"), /if \(ehPainel\(id\) && barra !== "principal" && barra !== null\) return abrirNoLado\(barra, id\)/);
});

test("6 · Windows: o mesmo arquivo não abre em duas abas, e a raiz do disco abre a pasta certa", async () => {
  const { normalizar, pastaDoArquivo } = await import("../src/caminhos.ts");
  // A janela do sistema devolve "\"; o resto do IGNIS trabalha com "/". Sem isto, o mesmo arquivo
  // escolhido de dois jeitos vira duas abas.
  assert.equal(normalizar("C:\\projeto\\src\\App.tsx"), "C:/projeto/src/App.tsx");
  assert.equal(normalizar("/Users/alguem/App.tsx"), "/Users/alguem/App.tsx");
  const escolher = fonte("AbrirPastaOuArquivo.tsx");
  assert.match(escolher, /escolherPasta[\s\S]{0,200}?normalizar\(escolhido\)/);
  assert.match(escolher, /escolherArquivo[\s\S]{0,200}?normalizar\(escolhido\)/);
  // "D:" sozinho é a pasta atual do disco D no Windows, não a raiz dele.
  assert.equal(pastaDoArquivo("D:/notas.txt"), "D:/");
  assert.equal(pastaDoArquivo("/notas.txt"), "/");
});
