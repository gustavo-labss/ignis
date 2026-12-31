// Provas do CTO sobre o commit 008b15d, trazidas para a suíte: o Parar que ficava desfeito, o teto que acordava
// sozinho ao reabrir e os totais por pedido (30 execuções e US$ 10) somando quem já terminou. Quem carrega o
// módulo é o Vite, com o Rust trocado por um de mentira que só responde quando o teste manda.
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

test("N1 parei o Dev numa tarefa do coordenador e o app fechou antes de o processo sair: continua parado", async () => {
  zerar(); await reabrir();
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "faça"); await responder(chefe, 'ok<delegar para="Dev">TAREFA</delegar>');
  aberta(dev);
  naoMata = true; void robos.pararBot(dev); await passar(); naoMata = false; // o processo ainda não saiu
  await reabrir(); await relogio(); await relogio(61_000);
  assert.equal(robos.botOcupado(dev), false, "voltou sozinho: " + abertas.get(dev)?.job.pedido.slice(0, 60));
});

for (const [nome, erro] of [["limite do plano", "You have hit your usage limit"], ["erro comum", "quebrou"], ["sem rede", "ENOTFOUND"]])
  test(`N2 fila parada por mim, tarefa do coordenador retomada, ${nome}: quantas idas sem o relógio andar`, async () => {
    zerar(); await reabrir();
    const [chefe, dev] = await equipe("Chefe", "Dev");
    await mandar(dev, "primeira"); await mandar(dev, "GUARDADA");
    await robos.pararBot(dev); await passar();
    await mandar(chefe, "faça"); await responder(chefe, 'ok<delegar para="Dev">tarefa</delegar>');
    await reabrir(); await relogio();
    let idas = 0;
    while (abertas.has(dev) && idas < 40) { idas++; await falhar(dev, erro); }
    assert.ok(idas <= 1, `repetiu ${idas} vezes sem esperar`);
  });

test("N3 no teto, fecho e abro o IGNIS: continua esperando você", async () => {
  zerar(); await reabrir();
  const [dev] = await equipe("Dev");
  await mandar(dev, "compile"); await relogio(); await noTeto(dev);
  await reabrir(); await relogio(10 * 61_000); await relogio(11 * 61_000);
  assert.equal(robos.botOcupado(dev), false, "rodou sozinho depois do teto");
});

test("N3b e quantas idas ele consegue a mais assim, em 5 aberturas", async () => {
  zerar(); await reabrir();
  const [dev] = await equipe("Dev");
  await mandar(dev, "compile"); await relogio(); await noTeto(dev);
  const antes = jobs.length;
  for (let k = 0; k < 5; k++) { await reabrir(); await relogio((10 + k * 5) * 61_000); await travar(dev, ["x" + k], 11 + k * 5); }
  assert.equal(jobs.length - antes, 0, "cada abertura dava idas a mais sem você");
});

test("N4 no teto: mensagem sua entra na hora; recado de bot espera; Continuar e Parar soltam", async () => {
  zerar(); await reabrir();
  const [a, b, c, outro] = await equipe("A", "B", "C", "Outro");
  await mandar(a, "compile"); await relogio(); await noTeto(a);
  await mandar(a, "e aí?");
  assert.match(aberta(a).job.pedido, /e aí\?/); await responder(a, "ok"); assert.equal(robos.botOcupado(a), false);
  await mandar(b, "compile"); await noTeto(b);
  await mandar(outro, "avise"); await responder(outro, '<mensagem para="B">recado comum</mensagem>');
  assert.equal(abertas.has(b), false, "recado de bot não acorda quem parou no teto");
  assert.deepEqual(fila(b), ["recado comum"], "ele espera na fila até você mandar");
  await mandar(outro, "avise"); await responder(outro, '<mensagem para="B" urgente="sim">recado urgente</mensagem>');
  assert.equal(abertas.has(b), false, "nem o urgente: no teto só a sua ação acorda");
  assert.deepEqual(fila(b), ["recado urgente", "recado comum"], "o urgente fura a fila, mas espera a sua vez de acordar");
  await mandar(c, "compile"); await noTeto(c);
  await robos.pararBot(c); await passar();
  assert.equal(robos.botOcupado(c), false); assert.equal(achar(c).estado.pausada, "parado");
  assert.equal(achar(c).historico[0].ok, false);
});

test("N4b coordenador do horário com a filha no teto: Parar aqui solta o coordenador", async () => {
  zerar(); await reabrir();
  const [chefe, dev] = await equipe("Chefe", "Dev");
  void robos.rodarBot(chefe, "horário"); await passar();
  await responder(chefe, 'x<delegar para="Dev">T</delegar>'); await noTeto(dev);
  assert.equal(robos.botOcupado(chefe), true); assert.equal(abertas.has(chefe), false);
  await robos.pararBot(dev); await passar();
  assert.match(aberta(chefe).job.pedido, /Dev/, "o coordenador volta sabendo o que houve com a filha");
});

test("N5 pararBot só volta depois de gravar o historico.json e a sessão (gravação de 80 ms)", async () => {
  zerar(); await reabrir();
  const [dev] = await equipe("Dev");
  await mandar(dev, "tarefa"); lento = 80;
  await robos.pararBot(dev);
  const naVolta = { historico: arquivos.has(`${dev}/historico.json`), ocupado: robos.botOcupado(dev), emAndamento: !!estadoNoDisco(dev).emAndamento, sessao: !!estadoNoDisco(dev).sessao };
  await new Promise((r) => setTimeout(r, 600)); lento = 0;
  assert.ok(naVolta.historico && !naVolta.ocupado, "voltou antes de gravar");
});

test("N6 o que as filhas que terminaram gastaram conta no teto de US$ 10", async () => {
  zerar(); await reabrir();
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "caro"); await responder(chefe, '<delegar para="Dev">1</delegar>', 0.1);
  await responder(dev, "feito", 50);
  await relogio(); await travar(chefe, ["p"]);
  assert.equal(robos.rodandoAgora()[chefe]?.teto, "gasto");
});

test("N7 o teto de US$ 10 é freio das retomadas: não interrompe execução em andamento", async () => {
  zerar(); await reabrir();
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "caro"); let gasto = 0, r = 0;
  // Com a volta do relógio no meio, o vigia confere a conta a cada rodada: é ela que prova que ele não interrompe.
  while (r < 6 && abertas.has(chefe)) { r++; gasto += 40; await responder(chefe, `<delegar para="Dev">p${r}</delegar>`, 20); if (abertas.has(dev)) await responder(dev, "ok", 20); await relogio(r * 61_000); }
  assert.equal(r, 6, "a equipe parou antes das seis rodadas: o teto interrompeu o que estava em andamento");
  assert.ok(gasto > 10, `a equipe passou de US$ 10 numa mensagem só (US$ ${gasto})`);
  assert.equal(robos.rodandoAgora()[chefe]?.teto, undefined, "e nada foi interrompido: a conta só é conferida antes de retomar");
});

test("N8 teto da cadeia: o seu Continuar dá um teto novo inteiro ao pedido", async () => {
  zerar(); await reabrir();
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "caro"); await responder(chefe, '<delegar para="Dev">1</delegar>', 12); await relogio();
  await travar(dev, ["p"]); assert.equal(robos.rodandoAgora()[dev]?.teto, "gasto");
  await robos.retomarTravado(dev); await passar(); aberta(dev);
  await travar(dev, ["q"], 3);
  // Sem teto e com a conta recomeçada em 1: o Continuar deu um teto novo inteiro, em vez de só soltar uma vez.
  assert.deepEqual(
    [robos.rodandoAgora()[dev]?.teto, robos.rodandoAgora()[dev]?.retomadas, achar(dev).estado.vigia?.retomadas],
    [undefined, 1, 1],
    "depois do Continuar a trava seguinte é retomada, sem pedir de novo e com a conta recomeçada",
  );
});

// Os totais por pedido: 30 retomadas e US$ 10 somam quem já terminou, também depois de fechar e abrir.
for (const fecha of [false, true])
  test(`N6b 10 ajudantes com 3 retomadas cada, todos terminaram${fecha ? " (o IGNIS fechou e abriu)" : ""}: a 31ª pergunta`, async () => {
    zerar(); await reabrir();
    const nomes = Array.from({ length: 11 }, (_, i) => `Aj${i}`);
    const [chefe, ...aj] = await equipe("Chefe", ...nomes);
    let t = 1;
    await mandar(chefe, "grande");
    for (const lote of [[0, 1, 2, 3, 4], [5, 6, 7, 8, 9]]) {
      await responder(chefe, lote.map((i) => `<delegar para="Aj${i}">p${i}</delegar>`).join("\n"));
      for (const i of lote) { await travar(aj[i], ["a", "b", "c"], t); t += 4; await responder(aj[i], "feito"); }
    }
    if (fecha) { await reabrir(); await relogio((t += 20) * 61_000); t++; }
    await responder(chefe, '<delegar para="Aj10">ultimo</delegar>');
    await travar(aj[10], ["a"], t); // sem salto: mais de 3 voltas paradas seriam lidas como computador dormindo
    assert.equal(robos.rodandoAgora()[aj[10]]?.teto, "execucoes");
  });

test("N6c US$ 50 de uma filha que terminou contam depois de fechar e abrir, e somem quando o pedido acaba", async () => {
  zerar(); await reabrir();
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "caro"); await responder(chefe, '<delegar para="Dev">1</delegar>', 0.1);
  await responder(dev, "feito", 50);
  await reabrir(); await relogio(30 * 61_000);
  await travar(chefe, ["p"], 31);
  assert.equal(robos.rodandoAgora()[chefe]?.teto, "gasto");
  await robos.retomarTravado(chefe); await passar(); await responder(chefe, "acabei"); await passar();
  // O pedido acabou (ninguém roda, espera ou tem recado dele na fila): a soma dele sai do guardado, e nada
  // disso fica no estado.json de bot nenhum.
  assert.equal(estadoNoDisco(chefe).gastos, undefined); assert.equal(estadoNoDisco(dev).gastos, undefined);
  assert.equal(guardado.getItem("ignis.vigia.cadeias") ?? "{}", "{}", "o total do pedido que acabou não fica guardado");
  await mandar(chefe, "outro pedido"); await relogio(32 * 61_000); await travar(chefe, ["q"], 33);
  assert.equal(robos.rodandoAgora()[chefe]?.retomadas, 1);
  assert.equal(robos.rodandoAgora()[chefe]?.teto, undefined, "o pedido novo herdou a conta do antigo");
});

test("N9 recado urgente de outro bot não acorda quem está no teto", async () => {
  zerar(); await reabrir();
  const [dev, outro] = await equipe("Dev", "Outro");
  await mandar(dev, "compile"); await noTeto(dev);
  await mandar(outro, "avise"); await responder(outro, '<mensagem para="Dev" urgente="sim">corre</mensagem>');
  assert.equal(abertas.has(dev), false); assert.deepEqual(fila(dev), ["corre"]);
});

test("N10 parei o coordenador; a neta não volta sozinha ao reabrir", async () => {
  zerar(); await reabrir();
  const [chefe] = await equipe("Chefe"); const g = achar(chefe).config.grupo;
  const novo = (nome: string, coordena: boolean) => robos.criarBot({ ...robos.configNova(nome), grupo: g, pasta: "/projeto", navegador: false, coordena });
  const meio = await novo("Meio", true), neta = await novo("Neta", false);
  await mandar(chefe, "grande"); await responder(chefe, '<delegar para="Meio">a</delegar>');
  await responder(meio, '<delegar para="Neta">b</delegar>'); aberta(neta);
  await robos.pararBot(chefe); await passar(); await passar();
  await reabrir(); await relogio(10 * 61_000);
  assert.equal(robos.botOcupado(neta), false, "a neta voltou sozinha");
});
