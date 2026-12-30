// Imagens anexadas a uma mensagem: o que entra, o texto que o agente recebe e o que fica quando o envio falha.
// rascunhos.ts importa outros módulos de `src`, por isso quem carrega é o Vite.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { createServer, type ViteDevServer } from "vite";
import "./ambiente.ts";
import { base64De, comAnexos, MAX_BYTES, nomeDoAnexo, nomeDoCaminho, separarAnexos, triar } from "../src/anexos.ts";

const arquivo = (name: string, type = "image/png", size = 10) => ({ name, type, size });

test("só entram imagens aceitas, de até 5 MB", () => {
  const { aceitos, aviso } = triar(0, [
    arquivo("a.png"),
    arquivo("b.jpg", "image/jpeg", MAX_BYTES),
    arquivo("c.webp", ""),
    arquivo("grande.gif", "image/gif", MAX_BYTES + 1),
    arquivo("nota.pdf", "application/pdf"),
    arquivo("vazia.png", "image/png", 0),
  ]);
  assert.deepEqual(aceitos.map((a) => a.name), ["a.png", "b.jpg", "c.webp"]);
  assert.match(aviso, /grande\.gif não entrou: passa de 5 MB/);
  assert.match(aviso, /nota\.pdf não entrou: só aceito imagem png, jpg, gif ou webp/);
  assert.match(aviso, /vazia\.png não entrou: está vazio/);
});

test("no máximo 5 por mensagem", () => {
  const { aceitos, aviso } = triar(4, [arquivo("a.png"), arquivo("b.png"), arquivo("c.png")]);
  assert.deepEqual(aceitos.map((a) => a.name), ["a.png"]);
  assert.equal(aviso, "Só cabem 5 imagens por mensagem. 2 ficaram de fora.");
  assert.equal(triar(0, [arquivo("a.png")]).aviso, "");
});

test("nome e conteúdo que vão para o disco", () => {
  assert.equal(nomeDoAnexo(arquivo("foto.JPEG", "image/jpeg")), "foto.jpg");
  assert.equal(nomeDoAnexo(arquivo("", "image/png")), "imagem.png");
  assert.equal(base64De("data:image/png;base64,QUJD"), "QUJD");
  assert.equal(nomeDoCaminho("C:\\Exemplo\\anexos\\1767000000000-3-tela.png"), "tela.png");
  assert.equal(nomeDoCaminho("/exemplo/2026-12-29-tela.png"), "2026-12-29-tela.png");
});

test("a mensagem leva um caminho por linha, e a conversa separa de volta", () => {
  const caminhos = ["C:\\Exemplo\\com espaço\\a.png", "/exemplo/b.jpg"];
  const mensagem = comAnexos("Veja estas telas", caminhos);
  assert.match(mensagem, /ferramenta Read/);
  assert.deepEqual(mensagem.split("\n").slice(-2), caminhos);
  assert.deepEqual(separarAnexos(mensagem), { texto: "Veja estas telas", caminhos });
  assert.deepEqual(separarAnexos(comAnexos("  ", caminhos)), { texto: "", caminhos });
  assert.equal(comAnexos("só texto", []), "só texto");
  assert.deepEqual(separarAnexos("só texto"), { texto: "só texto", caminhos: [] });
});

let vite: ViteDevServer;
let r: typeof import("../src/rascunhos");
before(async () => {
  vite = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  r = (await vite.ssrLoadModule("/src/rascunhos.ts")) as typeof r;
});
after(() => vite.close());

const passar = () => new Promise((ok) => setTimeout(ok, 10));
const ler = async () => "data:image/png;base64,QUJD";
const imagem = (name: string) => arquivo(name) as File;

test("envia só a imagem e esvazia o rascunho", async () => {
  await r.anexar("b1", [imagem("tela.png")], ler);
  const gravados: string[][] = [];
  let enviada = "";
  await r.enviarRascunho("b1", {
    gravar: async (nome, base64) => (gravados.push([nome, base64]), `/anexos/${nome}`),
    enviar: async (m) => ((enviada = m), {}),
  });
  await passar();
  assert.deepEqual(gravados, [["tela.png", "QUJD"]]);
  assert.deepEqual(separarAnexos(enviada), { texto: "", caminhos: ["/anexos/tela.png"] });
  assert.equal(r.rascunhoDe("b1").anexos.length, 0);
});

test("falha ao gravar a imagem não perde nada nem envia", async () => {
  r.mudarRascunho("b2", { texto: "olhe isto" });
  await r.anexar("b2", [imagem("tela.png")], ler);
  let enviou = false;
  await r.enviarRascunho("b2", {
    gravar: async () => {
      throw "disco cheio";
    },
    enviar: async () => (enviou = true),
  });
  const agora = r.rascunhoDe("b2");
  assert.equal(enviou, false);
  assert.equal(agora.texto, "olhe isto");
  assert.equal(agora.anexos.length, 1);
  assert.equal(agora.enviando, false);
  assert.match(agora.aviso, /disco cheio/);
});

test("mensagem não aceita pelo bot volta para o campo", async () => {
  for (const [bot, enviar] of [
    ["b3", async () => null],
    ["b4", async () => Promise.reject("janela principal fechada")],
  ] as const) {
    r.mudarRascunho(bot, { texto: "olhe isto" });
    await r.anexar(bot, [imagem("tela.png")], ler);
    await r.enviarRascunho(bot, { gravar: async (nome) => nome, enviar });
    await passar();
    assert.equal(r.rascunhoDe(bot).texto, "olhe isto");
    assert.equal(r.rascunhoDe(bot).anexos.length, 1);
    assert.match(r.rascunhoDe(bot).aviso, /^Não enviei/);
  }
});

test("duas levas ao mesmo tempo não passam de 5", async () => {
  const tres = () => [imagem("a.png"), imagem("b.png"), imagem("c.png")];
  await Promise.all([r.anexar("b5", tres(), ler), r.anexar("b5", tres(), ler)]);
  assert.equal(r.rascunhoDe("b5").anexos.length, 5);
  assert.match(r.rascunhoDe("b5").aviso, /Só cabem 5/);
  assert.equal(r.rascunhoDe("b5").lendo, 0);
});

test("tarefa do Kanban: o limite conta o que o cartão já tem", async () => {
  r.mudarRascunho("kanban:card:c1", { salvas: 3 });
  await r.anexar("kanban:card:c1", [imagem("a.png"), imagem("b.png"), imagem("c.png")], ler);
  assert.equal(r.rascunhoDe("kanban:card:c1").anexos.length, 2);
  assert.equal(r.rascunhoDe("kanban:card:c1").aviso, "Só cabem 5 imagens por tarefa. 1 ficou de fora.");
});

test("tarefa do Kanban: guardar devolve os caminhos, e uma falha não perde as imagens", async () => {
  const chave = "kanban:nova:todo";
  assert.deepEqual(await r.guardarAnexos(chave, async () => "nunca"), []);
  await r.anexar(chave, [imagem("tela.png")], ler);
  const falha = await r.guardarAnexos(chave, async () => {
    throw "disco cheio";
  });
  assert.equal(falha, null);
  assert.equal(r.rascunhoDe(chave).anexos.length, 1);
  assert.equal(r.rascunhoDe(chave).enviando, false);
  assert.match(r.rascunhoDe(chave).aviso, /disco cheio/);
  assert.deepEqual(await r.guardarAnexos(chave, async (nome) => `/anexos-kanban/${nome}`), ["/anexos-kanban/tela.png"]);
  assert.equal(r.rascunhoDe(chave).anexos.length, 0);
});

test("as imagens do cartão sobrevivem a ler e gravar o kanban.json", async () => {
  const b = (await vite.ssrLoadModule("/src/board.ts")) as typeof import("../src/board");
  const com = b.makeCard({ title: "com", anexos: ["C:\\Exemplo\\anexos-kanban\\1-0-a.png"] });
  const sem = b.makeCard({ title: "sem", anexos: [] });
  const lidos = b.parseKanban(b.formatKanban([com, sem]));
  assert.deepEqual(lidos, [com, sem]);
  assert.deepEqual(b.moveCard(lidos, com.id, { column: "done" }).find((c) => c.id === com.id)?.anexos, com.anexos);
  // Sem imagem, o arquivo continua como antes.
  assert.ok(!("anexos" in lidos[1]));
  assert.deepEqual(b.parseKanban('{"cards":[{"id":"1","anexos":["a",2,""]}]}')[0].anexos, ["a"]);
});
