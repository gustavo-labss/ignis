// A tarefa que um coordenador passa a um bot ocupado e fica esperando a vez dele: enquanto espera, ela está na
// fila, e o usuário pode mandá-la na frente ("Enviar agora") ou tirá-la. Nos dois casos ela não pode rodar duas
// vezes nem rodar depois de tirada, e o coordenador tem de saber o que aconteceu.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, mock, test } from "node:test";
import { createServer, type ViteDevServer } from "vite";
import { guardado } from "./ambiente.ts";

type Job = { id: string; pedido: string };
type Aberta = { job: Job; responder: (texto: string) => void };

const abertas = new Map<string, Aberta>();
const jobs: Job[] = [];
const arquivos = new Map<string, string>();

(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
  metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
  transformCallback: () => 0,
  invoke: (comando: string, args: { job: Job & { sessao: string | null; sessaoNova: string | null }; id: string; file: string; text: string }) => {
    if (comando === "bot_run") {
      const { job } = args;
      jobs.push(job);
      return new Promise((ok, erro) => {
        abertas.set(job.id, {
          job,
          responder: (texto) => (abertas.delete(job.id), ok({ texto, sessao: job.sessao ?? job.sessaoNova, negados: [], custo: 0 })),
        });
        (abertas.get(job.id) as unknown as { falhar: (e: string) => void }).falhar = (e) => (abertas.delete(job.id), erro(e));
      });
    }
    if (comando === "bot_stop") (abertas.get(args.id) as unknown as { falhar?: (e: string) => void } | undefined)?.falhar?.("Parado por você");
    if (comando === "bot_sinais") return Promise.resolve({});
    if (comando === "bot_write") arquivos.set(`${args.id}/${args.file}`, args.text);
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
const responder = async (id: string, texto: string) => {
  const a = abertas.get(id);
  assert.ok(a, `${achar(id).config.nome} devia estar rodando`);
  a.responder(texto);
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
const reabrir = async () => {
  abertas.clear();
  vite.moduleGraph.invalidateAll();
  robos = (await vite.ssrLoadModule("/src/robos.ts")) as typeof robos;
  await robos.carregarBots();
};
const zerar = () => { abertas.clear(); arquivos.clear(); jobs.length = 0; guardado.clear(); };

/** Deixa o Chefe e o Dev andarem até ninguém mais ter o que fazer. */
const andar = async () => {
  for (let v = 1; v <= 8; v++) {
    await relogio(v * 61_000);
    for (const [, a] of [...abertas]) a.responder("feito");
    await passar();
  }
};
/** O Chefe ocupado, o Dev ocupado antes dele, e a tarefa do Chefe esperando a vez na fila do Dev. */
async function naVez(texto: string) {
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(dev, "tarefa minha longa");
  await mandar(chefe, "peça ao Dev");
  await responder(chefe, `<delegar para="Dev">${texto}</delegar>`);
  const item = achar(dev).estado.fila?.find((i) => i.naEspera);
  assert.ok(item, `a tarefa devia esperar a vez na fila do Dev; fila: ${JSON.stringify(fila(dev))}`);
  return { chefe, dev, item };
}
const vezesQueRecebeu = (id: string, texto: string) => jobs.filter((j) => j.id === id && j.pedido.includes(texto)).length;
const ultimoPedido = (id: string) => [...jobs].reverse().find((j) => j.id === id)?.pedido ?? "";
/** Quantas vezes chegou ao Chefe um resultado do Dev, em qualquer das mensagens dele. */
const resultadosDoDev = (id: string) => jobs.filter((j) => j.id === id).map((j) => j.pedido).join("\n").split("[resultado: Dev]").length - 1;

test("B “Enviar agora” na tarefa que esperava a vez: o Dev a faz uma vez só", async () => {
  zerar(); await reabrir();
  const { chefe, dev, item } = await naVez("TAREFA-Z");
  await robos.enviarAgora(dev, item.id);
  await passar();
  await andar();
  assert.equal(vezesQueRecebeu(dev, "TAREFA-Z"), 1, "o Dev recebeu a mesma tarefa mais de uma vez");
  assert.equal(resultadosDoDev(chefe), 1, "o Chefe devia receber o resultado dessa vez, uma vez só");
});

test("C “Tirar” na tarefa que esperava a vez: ela não roda, e o Chefe fica sabendo", async () => {
  zerar(); await reabrir();
  const { chefe, dev, item } = await naVez("TAREFA-W");
  await robos.tirarMensagem(dev, item.id);
  await passar();
  await andar();
  assert.equal(vezesQueRecebeu(dev, "TAREFA-W"), 0, "a tarefa que você tirou rodou assim mesmo");
  assert.match(ultimoPedido(chefe), /tirou/, `o Chefe não soube que você tirou a tarefa: ${ultimoPedido(chefe)}`);
});

test("F fechar e abrir e então parar o coordenador: a tarefa que ainda esperava a vez não roda", async () => {
  zerar(); await reabrir();
  const { chefe, dev } = await naVez("TAREFA-P");
  // Fecha e abre: a tarefa guardada continua na fila do Dev, agora sem a marca de quem esperava a vez.
  await reabrir();
  await relogio(61_000);
  assert.ok(fila(dev).some((t) => t.includes("TAREFA-P")) || abertas.has(dev), "a tarefa devia ter sobrevivido a fechar e abrir");
  await robos.pararBot(chefe);
  await passar();
  const antes = jobs.length;
  await andar();
  assert.equal(jobs.slice(antes).filter((j) => j.id === dev && j.pedido.includes("TAREFA-P")).length, 0, "você parou o Chefe, e a tarefa que ele tinha passado começou assim mesmo");
});

test("C2 “Desfazer” depois de descartar devolve a tarefa, e ela roda uma vez só", async () => {
  zerar(); await reabrir();
  const { chefe, dev, item } = await naVez("TAREFA-D");
  await robos.tirarMensagem(dev, item.id);
  await passar();
  await robos.devolverNaFila(dev, item);
  await passar();
  await andar();
  assert.equal(vezesQueRecebeu(dev, "TAREFA-D"), 1, "depois do Desfazer a tarefa sumiu ou rodou duas vezes");
  assert.doesNotMatch(ultimoPedido(chefe), /tirou/, "o Chefe ouviu que foi tirada, mas o usuário desfez");
});
