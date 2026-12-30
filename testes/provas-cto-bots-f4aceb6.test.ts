// Provas do CTO sobre f4aceb6: vagas da fila, conta por pedido e a espera do Parar.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, mock, test } from "node:test";
import { createServer, type ViteDevServer } from "vite";
import { guardado } from "./ambiente.ts";

type Job = { id: string; pedido: string; sistema: string; sessao: string | null; sessaoNova: string | null };
type Aberta = { job: Job; responder: (texto: string, custo?: number) => void; falhar: (e: string) => void };

const abertas = new Map<string, Aberta>();
const jobs: Job[] = [];
const paradas: string[] = [];
let lento = 0;
let naoMata = false;
let sinais: Record<string, { semAvanco: number | null; passo?: string; comando?: number }> = {};
const arquivos = new Map<string, string>();

(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
  metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
  transformCallback: () => 0,
  invoke: (comando: string, args: { job: Job; id: string; file: string; text: string }) => {
    if (comando === "bot_run") {
      const { job } = args;
      jobs.push(job);
      return new Promise((ok, erro) => {
        const fim = () => abertas.delete(job.id);
        abertas.set(job.id, {
          job,
          responder: (texto, custo = 0) => (fim(), ok({ texto, sessao: job.sessao ?? job.sessaoNova, negados: [], custo })),
          falhar: (e) => (fim(), erro(e)),
        });
      });
    }
    if (comando === "bot_stop") {
      paradas.push(args.id);
      if (!naoMata) abertas.get(args.id)?.falhar("Parado por você");
    }
    if (comando === "bot_sinais") return Promise.resolve(sinais);
    if (comando === "bot_write") { const g = () => void arquivos.set(`${args.id}/${args.file}`, args.text); if (!lento) g(); else return new Promise<void>((ok) => setTimeout(() => (g(), ok()), lento)); }
    if (comando === "bots_list") {
      const ids = [...arquivos.keys()].filter((k) => k.endsWith("/bot.md")).map((k) => k.split("/")[0]);
      const ler = (id: string, f: string) => arquivos.get(`${id}/${f}`) ?? "";
      return Promise.resolve(["/bots", ids.map((id) => ({ id, bot: ler(id, "bot.md"), memoria: "", historico: ler(id, "historico.json"), estado: ler(id, "estado.json") }))]);
    }
    if (comando === "pastas_existem") return Promise.resolve((args as unknown as { pastas: string[] }).pastas.map(() => true));
    if (comando === "conta_estado") return Promise.resolve({ computador: "PC", conta: null, nuvem: false, email: "" });
    return Promise.resolve();
  },
};

let vite: ViteDevServer;
let robos: typeof import("../src/robos");
before(async () => {
  vite = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  robos = (await vite.ssrLoadModule("/src/robos.ts")) as typeof robos;
});
after(() => vite.close());

const passar = () => new Promise((r) => setTimeout(r, 20));
const achar = (id: string) => robos.botsAgora().find((b) => b.id === id)!;
const fila = (id: string) => (achar(id).estado.fila ?? []).map((i) => i.texto);
const aberta = (id: string) => {
  const a = abertas.get(id);
  assert.ok(a, `${achar(id).config.nome} devia estar rodando`);
  return a;
};
const responder = async (id: string, texto: string, custo = 0) => {
  aberta(id).responder(texto, custo);
  await passar();
};
let grupos = 0;
/** Bots de um projeto só deles, para um teste não enxergar os do outro. */
async function equipe(...nomes: string[]) {
  const grupo = `projeto-${++grupos}`;
  const ids: string[] = [];
  for (const nome of nomes) ids.push(await robos.criarBot({ ...robos.configNova(nome), grupo, pasta: "/projeto", navegador: false, coordena: nome === "Chefe" }));
  return ids;
}
const mandar = async (id: string, texto: string) => {
  void robos.mandarMensagem(id, texto);
  await passar();
};





/** Uma volta do relógio `depois` de tanto tempo. */
const relogio = async (depois = 0) => {
  const agora = Date.now() + depois;
  const parado = mock.method(Date, "now", () => agora);
  await robos.conferirGatilhos(null, () => {});
  parado.mock.restore();
  await passar();
};
const falhar = async (id: string, erro: string) => {
  aberta(id).falhar(erro);
  await passar();
};
const limpar = async (id: string) => {
  for (const i of [...(achar(id).estado.fila ?? [])]) await robos.tirarMensagem(id, i.id);
};

const reabrir = async () => {
  abertas.clear(); // fechou à força: o Rust morreu, ninguém respondeu
  vite.moduleGraph.invalidateAll();
  robos = (await vite.ssrLoadModule("/src/robos.ts")) as typeof robos;
  await robos.carregarBots();
};
/** Também o que ficou guardado: os totais por pedido sobrevivem ao reabrir, e um teste não herda os do outro. */
const zerar = () => { abertas.clear(); arquivos.clear(); sinais = {}; guardado.clear(); };


const travar = async (id: string, passos: string[], de = 1) => { for (const [i, p] of passos.entries()) { sinais = { [id]: { semAvanco: 11 * 60_000, passo: p } }; await relogio((de + i) * 61_000); } sinais = {}; };
const noTeto = async (id: string) => { await travar(id, ["a", "b", "c", "d"]); assert.equal(robos.rodandoAgora()[id]?.teto, "retomadas"); assert.equal(abertas.has(id), false); };
const estadoNoDisco = (id: string) => JSON.parse(arquivos.get(`${id}/estado.json`) ?? "{}");

const CHAVE = "ignis.vigia.cadeias";
const totais = () => JSON.parse(guardado.getItem(CHAVE) ?? "{}") as Record<string, { retomadas: number; gasto: number }>;
const soma = (c: string) => totais()[c]?.gasto ?? 0;
const cadeiaDe = (id: string) => achar(id).estado.emAndamento!.cadeia!.id;
const comLimite = (p: Promise<unknown>, ms = 400) => Promise.race([p.then(() => "voltou"), new Promise((r) => setTimeout(() => r("preso"), ms))]);

/** Leva um de cada vez ao teto de retomadas: o vigia só retoma três ao mesmo tempo. */
const umPorVezNoTeto = async (ids: string[]) => {
  for (const [n, id] of ids.entries()) { await travar(id, ["a", "b", "c", "d"], 1 + n * 5); await robosRelogio(5 + n * 5); }
  for (const id of ids) { assert.equal(robos.rodandoAgora()[id]?.teto, "retomadas"); assert.equal(abertas.has(id), false); }
};
// ---------- Vagas ----------
test("V1 três soltos da fila param no teto: o quarto, na fila de antes, ainda sai", async () => {
  zerar(); await reabrir();
  const ids = await equipe("A", "B", "C", "D");
  for (const id of ids) await mandar(id, "tarefa");
  await reabrir(); await relogio();
  const tres = ids.filter((id) => abertas.has(id)); assert.equal(tres.length, 3);
  const quarto = ids.find((id) => !tres.includes(id))!;
  await umPorVezNoTeto(tres);
  for (const id of tres) { assert.equal(robos.rodandoAgora()[id]?.teto, "retomadas"); assert.equal(abertas.has(id), false); }
  for (let v = 16; v < 600; v += 3) await robosRelogio(v);
  assert.equal(robos.botOcupado(quarto), true, "dez horas depois, o quarto não saiu; pausada: " + achar(quarto).estado.pausada);
});
/** Volta do relógio sem esperar os 20 ms, para simular muitas. */
const robosRelogio = async (min: number) => { const agora = Date.now() + min * 61_000; const m = mock.method(Date, "now", () => agora); await robos.conferirGatilhos(null, () => {}); m.mock.restore(); await new Promise((r) => setTimeout(r)); };

test("V2 com as três vagas no teto, a repetição sozinha de outro bot (erro comum) também para", async () => {
  zerar(); await reabrir();
  const ids = await equipe("A", "B", "C"); const [outro] = await equipe("Outro");
  for (const id of ids) await mandar(id, "tarefa");
  await reabrir(); await relogio(); await umPorVezNoTeto(ids);
  await mandar(outro, "nova"); await falhar(outro, "quebrou");
  assert.equal(achar(outro).estado.pausada, "erro");
  for (let v = 16; v < 60; v += 3) await robosRelogio(v);
  assert.equal(robos.botOcupado(outro), true, "não repetiu; pausada: " + achar(outro).estado.pausada);
});

test("V3 três coordenadores soltos da fila, só esperando a equipe: outro bot ainda sai", async () => {
  zerar(); await reabrir();
  const times = [await equipe("Chefe", "Dev"), await equipe("Chefe", "Dev"), await equipe("Chefe", "Dev")];
  for (const [c] of times) await mandar(c, "grande");
  await reabrir(); await relogio();
  for (const [c] of times) await responder(c, '<delegar para="Dev">longa</delegar>');
  for (const [c, d] of times) { assert.equal(abertas.has(c), false); aberta(d); }
  const [outro] = await equipe("Outro"); await mandar(outro, "x"); await falhar(outro, "quebrou");
  for (let v = 6; v < 60; v += 3) await robosRelogio(v);
  assert.equal(robos.botOcupado(outro), true, "outro bot preso enquanto as equipes trabalham");
});

test("V4 trabalhando de verdade, continuam no máximo três, também com duas mensagens por bot", async () => {
  zerar(); await reabrir();
  const ids = await equipe("A", "B", "C", "D", "E", "F");
  for (const id of ids) { await mandar(id, "um"); await mandar(id, "dois"); }
  await reabrir(); await relogio(); assert.equal(abertas.size, 3);
  for (const id of [...abertas.keys()]) await responder(id, "feito");
  await relogio(61_000);
  assert.ok(abertas.size <= 3, `ficaram ${abertas.size} no ar`);
});

// ---------- Conta por pedido ----------
test("C1 falha, outra mensagem no meio, repetição: as retomadas da tarefa contam uma vez", async () => {
  zerar(); await reabrir();
  const [dev] = await equipe("Dev");
  await mandar(dev, "tarefa"); const c = cadeiaDe(dev);
  await travar(dev, ["a", "b"]); await falhar(dev, "quebrou");
  assert.equal(achar(dev).estado.fila?.[0]?.vigia?.retomadas, 2);
  await mandar(dev, "outra coisa"); assert.match(aberta(dev).job.pedido, /outra coisa/); await responder(dev, "ok");
  for (let v = 4; v < 40 && !abertas.has(dev); v += 3) await robosRelogio(v);
  await passar(); assert.match(aberta(dev).job.pedido, /tarefa/);
  const v = achar(dev).estado.vigia;
  const vivo = v?.cadeia === c ? v.retomadas : achar(dev).estado.emAndamento?.vigia?.retomadas ?? 0;
  assert.equal((totais()[c]?.retomadas ?? 0) + vivo, 2, JSON.stringify({ totais: totais(), v }));
});

test("C2 escrevo ao coordenador enquanto a equipe trabalha: o gasto do pedido não some", async () => {
  zerar(); await reabrir();
  const [chefe, d1, d2] = await equipe("Chefe", "D1", "D2");
  await mandar(chefe, "caro"); const c = cadeiaDe(chefe);
  await responder(chefe, '<delegar para="D1">1</delegar>', 1);
  await mandar(chefe, "como está?"); await responder(chefe, "andando");
  await responder(d1, "feito", 50);
  assert.ok(soma(c) >= 50, "US$ 50 do ajudante sumiram com o pedido em aberto: guardado " + JSON.stringify(totais()));
  await responder(chefe, '<delegar para="D2">2</delegar>');
  await travar(d2, ["p"]);
  assert.equal(robos.rodandoAgora()[d2]?.teto, "gasto");
});

test("C3 depois da minha mensagem, o que o coordenador gasta no pedido antigo conta no pedido antigo", async () => {
  zerar(); await reabrir();
  const [chefe, d1] = await equipe("Chefe", "D1");
  await mandar(chefe, "caro"); const c = cadeiaDe(chefe);
  await responder(chefe, '<delegar para="D1">1</delegar>', 1);
  await mandar(chefe, "como está?"); await responder(chefe, "andando");
  await responder(d1, "feito"); await responder(chefe, '<delegar para="D1">2</delegar>', 20); // de volta ao pedido antigo
  await relogio();
  const v = achar(chefe).estado.vigia;
  assert.equal(soma(c) + (v?.cadeia === c ? (v.gasto ?? 0) : 0), 21, JSON.stringify({ totais: totais(), v, c }));
});

test("C4 fecho com um ajudante pronto e outro trabalhando: ao reabrir e ele terminar, o gasto continua", async () => {
  zerar(); await reabrir();
  const [chefe, d1, d2, d3] = await equipe("Chefe", "D1", "D2", "D3");
  await mandar(chefe, "caro"); const c = cadeiaDe(chefe);
  await responder(chefe, '<delegar para="D1">1</delegar>'); await responder(d1, "feito", 50);
  await responder(chefe, '<delegar para="D2">2</delegar>'); aberta(d2);
  await reabrir(); assert.ok(soma(c) >= 50, "sumiu ao abrir"); await relogio();
  if (abertas.has(chefe)) await responder(chefe, "voltei");
  await responder(d2, "feito"); assert.ok(soma(c) >= 50, "sumiu quando D2 terminou: " + JSON.stringify(totais()));
  await responder(chefe, '<delegar para="D3">3</delegar>'); await travar(d3, ["p"]);
  assert.equal(robos.rodandoAgora()[d3]?.teto, "gasto");
});

test("C5 no teto, fecho, abro e mando retomar: a tarefa ganha um teto novo", async () => {
  zerar(); await reabrir();
  const [dev] = await equipe("Dev");
  await mandar(dev, "compile"); await relogio(); await noTeto(dev);
  await reabrir(); await relogio(10 * 61_000);
  await robos.enviarAgora(dev, achar(dev).estado.fila![0].id); await passar(); aberta(dev);
  await travar(dev, ["z"], 11);
  assert.equal(robos.rodandoAgora()[dev]?.teto, undefined, "parou de novo na primeira trava");
});

test("C5b o mesmo com o teto de US$ 10 do pedido", async () => {
  zerar(); await reabrir();
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "caro"); await responder(chefe, '<delegar para="Dev">1</delegar>', 12); await relogio();
  await travar(dev, ["p"]); assert.equal(robos.rodandoAgora()[dev]?.teto, "gasto");
  await reabrir(); await relogio(10 * 61_000);
  const i = achar(dev).estado.fila!.find((x) => x.teto)!;
  await robos.enviarAgora(dev, i.id); await passar(); aberta(dev);
  await travar(dev, ["z"], 11);
  assert.equal(robos.rodandoAgora()[dev]?.teto, undefined, "parou de novo na primeira trava");
});

test("C6 fecho logo depois de trocar de mensagem: a conta anterior não dobra", async () => {
  zerar(); await reabrir();
  const [chefe, d1] = await equipe("Chefe", "D1");
  await mandar(chefe, "caro"); const c = cadeiaDe(chefe);
  await responder(chefe, '<delegar para="D1">1</delegar>', 6); await relogio(); // 6 no estado.json
  await mandar(chefe, "como está?"); // passa ao guardado
  await reabrir();
  const v = achar(chefe).estado.vigia;
  assert.equal(soma(c) + (v?.cadeia === c ? (v.gasto ?? 0) : 0), 6, JSON.stringify({ t: totais(), v }));
});

test("C7 parar uma tarefa: o que ela gastou continua no pedido enquanto o resto trabalha, e uma vez só", async () => {
  zerar(); await reabrir();
  const [chefe, d1, d2] = await equipe("Chefe", "D1", "D2");
  await mandar(chefe, "caro"); const c = cadeiaDe(chefe);
  await responder(chefe, '<delegar para="D1">1</delegar><delegar para="D2">2</delegar>');
  await travar(d1, ["a", "b"]); await robos.pararBot(d1); await passar();
  const v = achar(d1).estado.vigia;
  assert.equal((totais()[c]?.retomadas ?? 0) + (v?.cadeia === c ? v.retomadas : 0), 2);
  aberta(d2);
});

// ---------- A espera do Parar ----------
for (const caso of ["rodando", "no teto", "coordenador esperando", "coordenador com filha no teto", "coordenador esperando a vez de um ocupado"] as const)
  test(`P1 pararBot volta: ${caso}`, async () => {
    zerar(); await reabrir();
    const [chefe, dev] = await equipe("Chefe", "Dev");
    if (caso === "coordenador esperando a vez de um ocupado") await mandar(dev, "minha");
    await mandar(chefe, "faça");
    if (caso === "no teto") await noTeto(chefe);
    if (caso.startsWith("coordenador")) await responder(chefe, '<delegar para="Dev">a</delegar>');
    if (caso === "coordenador com filha no teto") await noTeto(dev);
    assert.equal(await comLimite(robos.pararBot(chefe)), "voltou");
    assert.equal(robos.botOcupado(chefe), false);
  });

test("P2 'Parar tudo' com um processo que não morre: os outros param mesmo assim", async () => {
  zerar(); await reabrir();
  const ids = await equipe("A", "B", "C");
  for (const id of ids) await mandar(id, "tarefa");
  await reabrir(); await relogio(); for (const id of ids) aberta(id);
  paradas.length = 0; naoMata = true; const p = robos.pararRetomados(); await passar(); await passar(); naoMata = false;
  assert.deepEqual([...paradas].sort(), [...ids].sort(), `só ${paradas.length} de 3 receberam o pedido de parar`);
  for (const id of ids) abertas.get(id)?.falhar("Parado por você"); await p;
});

test("P3 Parar antes de o processo abrir (o Rust ainda não tem o que parar): ele insiste", async () => {
  zerar(); await reabrir();
  const [dev] = await equipe("Dev"); await mandar(dev, "tarefa");
  naoMata = true; const p = robos.pararBot(dev); await passar(); naoMata = false; // o processo abriu depois do pedido
  assert.equal(await comLimite(p, 2500), "voltou", "o pedido se perdeu: o bot trabalha até o fim e o Parar espera junto");
});

test("T1 no teto, depois de reabrir, o aviso da fila não promete voltar sozinho", async () => {
  zerar(); await reabrir();
  const { avisoDaFila } = await vite.ssrLoadModule("/src/fila.ts") as typeof import("../src/fila");
  const [dev] = await equipe("Dev"); await mandar(dev, "compile"); await relogio(); await noTeto(dev);
  await reabrir(); await relogio(10 * 61_000);
  assert.doesNotMatch(avisoDaFila(achar(dev).estado), /Retomo sozinho/);
});

// ---------- Pedidos do Controlador (item 2 e 3) ----------
test("A1 reabrir com a filha no teto: o coordenador não ouve que ela é retomada sozinha", async () => {
  zerar(); await reabrir();
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "faça"); await responder(chefe, '<delegar para="Dev">a</delegar>');
  await noTeto(dev); await reabrir(); await relogio(10 * 61_000);
  assert.equal(abertas.has(dev), false, "a filha segue parada no teto");
  const lido = aberta(chefe).job.pedido;
  assert.doesNotMatch(lido, /já tinha começado é retomado sozinho e/, lido);
  assert.match(lido, /limite/);
});

test("U1 recado urgente de outro pedido: a tarefa em curso continua na conta do pedido dela", async () => {
  zerar(); await reabrir();
  const [dev, b] = await equipe("Dev", "B");
  await mandar(dev, "tarefa"); const c = cadeiaDe(dev);
  await travar(dev, ["a", "b"]);
  await mandar(b, "outro pedido"); await responder(b, '<mensagem para="Dev" urgente="sim">olhe isto</mensagem>');
  await passar(); assert.match(aberta(dev).job.pedido, /olhe isto/, "o urgente entrou no meio");
  await relogio(3 * 61_000);
  await travar(dev, ["c", "d"], 4);
  assert.deepEqual([robos.rodandoAgora()[dev]?.teto, cadeiaDe(dev) === c], ["retomadas", true]);
});

test("U2 o urgente que você soltou de uma retida começa uma cadeia nova, como hoje", async () => {
  zerar(); await reabrir();
  const [dev, b] = await equipe("Dev", "B");
  await mandar(dev, "tarefa"); const c = cadeiaDe(dev);
  await mandar(b, "outro"); await responder(b, '<mensagem para="Dev">comum</mensagem>');
  await robos.enviarAgora(dev, achar(dev).estado.fila![0].id); await passar(); await passar();
  assert.match(aberta(dev).job.pedido, /comum/); assert.notEqual(cadeiaDe(dev), c);
});

test("R3 recado urgente de outro bot não desfaz o seu Parar: a filha parada continua no que estava", async () => {
  zerar(); await reabrir();
  const [chefe, dev, b] = await equipe("Chefe", "Dev", "B");
  await mandar(chefe, "faça"); await responder(chefe, '<delegar para="Dev">a longa</delegar>');
  assert.match(aberta(dev).job.pedido, /a longa/);
  // Você para o coordenador: o que saiu dele termina o que começou, mas não volta nem troca de tarefa sozinho.
  await robos.pararBot(chefe); await passar();
  aberta(dev);
  await mandar(b, "outro pedido"); await responder(b, '<mensagem para="Dev" urgente="sim">largue tudo e olhe isto</mensagem>');
  await passar();
  assert.match(aberta(dev).job.pedido, /a longa/, "o recado urgente de outro bot desfez o seu Parar e trocou a tarefa da filha");
  assert.deepEqual(fila(dev), ["largue tudo e olhe isto"], "o recado espera na fila dela, para você decidir");
});

// ---------- Faltavam na suíte: nenhum teste falhava sem estas duas regras ----------
test("L1 no teto e reaberto, a sua mensagem nova anda e a tarefa do teto continua esperando", async () => {
  zerar(); await reabrir();
  const [dev] = await equipe("Dev"); await mandar(dev, "compile"); await relogio(); await noTeto(dev);
  await reabrir(); await relogio(10 * 61_000);
  await mandar(dev, "outra coisa"); assert.match(aberta(dev).job.pedido, /outra coisa/); await responder(dev, "ok");
  for (let v = 11; v < 40; v += 3) await robosRelogio(v);
  await passar(); assert.equal(abertas.has(dev), false); assert.deepEqual(fila(dev), ["compile"]);
});

test("L2 o pedido acaba com gasto na conta: o total dele sai do guardado", async () => {
  zerar(); await reabrir();
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "caro"); const c = cadeiaDe(chefe);
  await responder(chefe, '<delegar para="Dev">1</delegar>', 1); await responder(dev, "feito", 5);
  assert.ok(soma(c) >= 5); await responder(chefe, "acabei"); await passar();
  assert.deepEqual(totais(), {});
});

test("C8 fecho antes da volta do relógio: o que a mensagem já gastou não some nem dobra", async () => {
  zerar(); await reabrir();
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "caro");
  await responder(chefe, '<delegar para="Dev">1</delegar>', 6); await responder(dev, "ok"); aberta(chefe); // segunda ida, sem relógio no meio
  const c = cadeiaDe(chefe); assert.equal(estadoNoDisco(chefe).emAndamento.vigia.gasto, 6);
  await reabrir(); await relogio(10 * 61_000); aberta(chefe);
  const v = achar(chefe).estado.vigia;
  assert.equal(soma(c) + (v?.cadeia === c ? (v.gasto ?? 0) : 0), 6, JSON.stringify([totais(), v]));
});
