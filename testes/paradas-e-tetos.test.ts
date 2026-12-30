// O que não pode voltar a rodar sozinho (o que você parou, e o que saiu disso) e os tetos do vigia de ponta a
// ponta. Quem carrega o módulo é o Vite, com o Rust trocado por um de mentira que só responde quando o teste manda.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, mock, test } from "node:test";
import { createServer, type ViteDevServer } from "vite";
import { destravar } from "../src/filaAutomatica.ts";
import { desistida, type Item } from "../src/fila.ts";
import { NOME_DO_TETO } from "../src/vigia/regras.ts";
import "./ambiente.ts";

type Job = { id: string; pedido: string; sessao: string | null; sessaoNova: string | null };
type Aberta = { job: Job; responder: (texto: string, custo?: number) => void; falhar: (e: string) => void };

const abertas = new Map<string, Aberta>();
const paradas: string[] = [];
let sinais: Record<string, { semAvanco: number | null; passo?: string; comando?: number }> = {};
const arquivos = new Map<string, string>();

(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
  metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
  transformCallback: () => 0,
  invoke: (comando: string, args: { job: Job; id: string; file: string; text: string }) => {
    if (comando === "bot_run") {
      const { job } = args;
      return new Promise((ok, erro) => {
        const fim = () => abertas.delete(job.id);
        abertas.set(job.id, {
          job,
          // O Claude Code informa quanto a ida custou: é esse valor que o teto em dinheiro usa.
          responder: (texto, custo = 0) => (fim(), ok({ texto, sessao: job.sessao ?? job.sessaoNova, negados: [], custo })),
          falhar: (e) => (fim(), erro(e)),
        });
      });
    }
    if (comando === "bot_stop") {
      paradas.push(args.id);
      abertas.get(args.id)?.falhar("Parado por você");
    }
    if (comando === "bot_sinais") return Promise.resolve(sinais);
    if (comando === "bot_write") arquivos.set(`${args.id}/${args.file}`, args.text);
    if (comando === "bots_list") return Promise.resolve(["/bots", []]);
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
const fila = (id: string): Item[] => achar(id).estado.fila ?? [];
const aberta = (id: string) => {
  const a = abertas.get(id);
  assert.ok(a, `${achar(id).config.nome} devia estar rodando`);
  return a;
};
const responder = async (id: string, texto: string, custo?: number) => {
  aberta(id).responder(texto, custo);
  await passar();
};
const falhar = async (id: string, erro: string) => {
  aberta(id).falhar(erro);
  await passar();
};
const mandar = async (id: string, texto: string, de?: { id: string; nome: string }) => {
  void robos.mandarMensagem(id, texto, de);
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

/** O bot não avança há muito tempo, e dá para saber em que passo ele ficou. */
const travado = (passo: string) => ({ semAvanco: 20 * 60_000, passo });

let avanco = 0;
/** Uma volta do relógio, dois minutos depois da anterior: o vigia confere uma vez por minuto. */
const relogio = async () => {
  avanco += 2 * 60_000;
  const agora = Date.now() + avanco;
  const parado = mock.method(Date, "now", () => agora);
  await robos.conferirGatilhos(null, () => {});
  parado.mock.restore();
  await passar();
};

/** Deixa tudo livre e com as filas vazias: o que um teste deixou aberto não entra na conta do seguinte. */
const encerrar = async () => {
  for (let volta = 0; volta < 4 && abertas.size; volta++) {
    for (const [, a] of [...abertas]) a.responder("ok");
    await passar();
  }
  // O que ficou esperando você (um teto) não responde sozinho: sai pelo Parar, para não entrar na conta do seguinte.
  for (const bot of robos.botsAgora()) if (robos.botOcupado(bot.id)) await robos.pararBot(bot.id);
  await passar();
  for (const bot of robos.botsAgora()) for (const i of bot.estado.fila ?? []) await robos.tirarMensagem(bot.id, i.id);
  sinais = {};
  paradas.length = 0;
};

test("o que você parou continua parado, mesmo com outra execução falhando depois", async () => {
  const [dev] = await equipe("Dev");
  await mandar(dev, "primeira");
  await mandar(dev, "guardada");
  await robos.pararBot(dev);
  await passar();
  assert.equal(achar(dev).estado.pausada, "parado");
  assert.deepEqual(fila(dev).map((i) => i.texto), ["guardada"]);

  // Uma automação (ou agendamento, ou delegação) para o mesmo bot falha depois do seu "Parar".
  void robos.rodarBot(dev, "horário");
  await passar();
  await falhar(dev, "deu ruim no meio");
  assert.equal(achar(dev).estado.pausada, "parado", "a falha não solta a fila que você parou");
  assert.equal(destravar(achar(dev).estado, Date.now() + 24 * 3_600_000), null, "nada dela sai sozinho");
  assert.deepEqual(fila(dev).map((i) => i.texto), ["guardada"]);
  assert.equal(robos.botOcupado(dev), false);
  await encerrar();
});

test("a filha de uma tarefa que você parou não volta sozinha; a outra volta e o aviso segue a cadeia", async () => {
  const [chefeA, devA] = await equipe("Chefe", "Dev");
  const [chefeB, devB] = await equipe("Chefe", "Dev");
  await mandar(chefeA, "pedido A");
  await responder(chefeA, '<delegar para="Dev">parte A</delegar>');
  await mandar(chefeB, "pedido B");
  await responder(chefeB, '<delegar para="Dev">parte B</delegar>');
  const ida = aberta(devA);
  aberta(devB);

  await robos.pararBot(chefeA);
  await passar();
  paradas.length = 0;
  sinais = { [devA]: travado("editar arquivo"), [devB]: travado("editar arquivo") };
  await relogio();

  assert.deepEqual(paradas, [devB], "só a filha que você não parou é retomada");
  assert.equal(abertas.get(devA), ida, "a filha da tarefa parada continua na mesma ida, sem ninguém mexer");
  assert.match(aberta(devB).job.pedido, /^\(Aviso do IGNIS/);
  const [recado, ...resto] = fila(chefeB);
  assert.deepEqual(resto, []);
  assert.match(recado.texto, /^Aviso do IGNIS sobre a tarefa que você passou a Dev: travou em editar arquivo/);
  assert.equal(recado.cadeia!.id, achar(devB).estado.emAndamento!.cadeia!.id, "o aviso entra na cadeia do pedido");
  assert.ok(recado.cadeia!.n >= 1, "e conta como recado dela");
  assert.deepEqual(fila(chefeA), [], "do que você parou não chega aviso nenhum");
  await encerrar();
});

test("as retomadas não zeram a cada execução: no teto a tarefa para, diz qual foi e espera você", async () => {
  const [dev] = await equipe("Dev");
  await mandar(dev, "tarefa longa");
  const passos = ["editar arquivo", "rodar teste", "ler arquivo", "procurar texto"];

  sinais = { [dev]: travado(passos[0]) };
  await relogio();
  assert.deepEqual(paradas, [dev]);
  assert.match(aberta(dev).job.pedido, /^\(Aviso do IGNIS/, "a primeira retomada continua a mesma conversa");

  // A execução acaba em erro e a mesma mensagem é mandada de novo: a conta do vigia é dela, não da execução.
  await falhar(dev, "deu ruim no meio");
  assert.equal(achar(dev).estado.pausada, "erro");
  await robos.enviarAgora(dev, fila(dev)[0].id);
  await passar();
  for (const passo of passos.slice(1)) {
    sinais = { [dev]: travado(passo) };
    await relogio();
  }

  // Terceira retomada feita: no teto o agente para onde está e a tela diz qual teto foi.
  assert.equal(robos.rodandoAgora()[dev]?.teto, "retomadas");
  assert.equal(robos.rodandoAgora()[dev]?.aviso, "teto");
  assert.equal(abertas.get(dev), undefined, "o agente foi parado");
  assert.equal(robos.botOcupado(dev), true, "a tarefa continua aberta, esperando você");
  const ateAqui = paradas.length;
  for (const passo of ["ler arquivo", "rodar teste"]) {
    sinais = { [dev]: travado(passo) };
    await relogio();
  }
  assert.equal(paradas.length, ateAqui, "no teto nada mais é tentado sozinho");
  assert.equal(abertas.get(dev), undefined);

  // Só você solta: aí ela continua na mesma conversa.
  sinais = {};
  await robos.retomarTravado(dev);
  await passar();
  assert.match(aberta(dev).job.pedido, /sem avançar/, "o que você mandou continuar volta de onde parou");
  await encerrar();
});

test("o teto em dinheiro vale pelo que as idas custaram de verdade", async () => {
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "pedido caro");
  await responder(chefe, '<delegar para="Dev">parte</delegar>', 6);
  await responder(dev, "feita a parte");
  await responder(chefe, '<delegar para="Dev">outra parte</delegar>', 6);
  await responder(dev, "feita a outra");

  sinais = { [chefe]: travado("escrever a resposta") };
  await relogio();

  assert.equal(robos.rodandoAgora()[chefe]?.teto, "gasto", "US$ 12 nas idas: o teto em dinheiro é o que para");
  assert.equal(abertas.get(chefe), undefined, "o agente foi parado");
  assert.equal(robos.botOcupado(chefe), true, "e a tarefa espera você");
  await encerrar();
});

test("Parar tudo alcança a filha e o que veio por recado, e deixa o que você mandou", async () => {
  const [chefe, ajudante] = await equipe("Chefe", "Ajudante");
  const [outro, solo] = await equipe("Outro", "Solo");
  // Uma mensagem sua que o IGNIS fechou no meio: a fila a retoma sozinha.
  await mandar(chefe, "no meio");
  await falhar(chefe, "Parado por você");
  assert.equal(achar(chefe).estado.pausada, "fechou");
  await relogio();
  aberta(chefe);
  await responder(chefe, '<delegar para="Ajudante">parte</delegar>');
  aberta(ajudante);
  // Recado solto: o Outro atende sem você ter mandado nada.
  await mandar(outro, "cuide disso", { id: solo, nome: "Solo" });
  aberta(outro);
  // E uma que é sua, começada agora.
  void robos.rodarBot(solo, "manual", { pedido: "minha tarefa" });
  await passar();
  aberta(solo);

  paradas.length = 0;
  await robos.pararRetomados();
  await passar();
  assert.deepEqual([...paradas].sort(), [ajudante, chefe, outro].sort());
  assert.equal(robos.botOcupado(solo), true, "o que você mandou continua");
  for (const id of [chefe, ajudante, outro]) assert.equal(robos.botOcupado(id), false);
  await encerrar();
});

test("com o Parar tudo ligado, a fila que ficou não sai sozinha", async () => {
  const [dev] = await equipe("Dev");
  const item: Item = { id: "guardada-1", texto: "depois", em: Date.now() };
  await robos.devolverNaFila(dev, item);
  localStorage.setItem("ignis.vigia", JSON.stringify({ suspenso: true }));
  await relogio();
  assert.equal(robos.botOcupado(dev), false, "suspenso: nem a fila que ficou sai sozinha");
  assert.deepEqual(fila(dev).map((i) => i.texto), ["depois"]);
  localStorage.removeItem("ignis.vigia");
  await relogio();
  assert.equal(aberta(dev).job.pedido, "depois");
  await encerrar();
});
