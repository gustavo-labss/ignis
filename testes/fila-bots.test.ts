// A fila com os bots rodando: enviar agora, parar, erro, recados entre bots, limite, equipe e IGNIS fechando.
// Quem carrega o módulo é o Vite, com o Rust trocado por um de mentira que só responde quando o teste manda.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { createServer, type ViteDevServer } from "vite";
import "./ambiente.ts";

type Job = { id: string; pedido: string; sistema: string; sessao: string | null; sessaoNova: string | null };
type Aberta = { job: Job; responder: (texto: string) => void; falhar: (e: string) => void };

const abertas = new Map<string, Aberta>();
const jobs: Job[] = [];
const paradas: string[] = [];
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
          responder: (texto) => (fim(), ok({ texto, sessao: job.sessao ?? job.sessaoNova, negados: [] })),
          falhar: (e) => (fim(), erro(e)),
        });
      });
    }
    if (comando === "bot_stop") {
      paradas.push(args.id);
      abertas.get(args.id)?.falhar("Parado por você");
    }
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
const aberta = (id: string) => {
  const a = abertas.get(id);
  assert.ok(a, `${achar(id).config.nome} devia estar rodando`);
  return a;
};
const responder = async (id: string, texto: string) => {
  aberta(id).responder(texto);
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

test("com o bot ocupado a mensagem espera na fila, fica gravada e sai sozinha depois", async () => {
  const [dev] = await equipe("Dev");
  await mandar(dev, "primeira");
  await mandar(dev, "segunda\n\nImagens anexadas a esta mensagem (abra cada uma com a ferramenta Read):\n/anexos/a.png");
  assert.equal(aberta(dev).job.pedido, "primeira");
  assert.equal(fila(dev).length, 1);
  assert.match(arquivos.get(`${dev}/estado.json`)!, /segunda.*a\.png/);
  await responder(dev, "feita a primeira");
  assert.match(aberta(dev).job.pedido, /^segunda[\s\S]*a\.png$/);
  assert.ok(aberta(dev).job.sessao, "continua a mesma conversa");
  assert.deepEqual(fila(dev), []);
  await responder(dev, "feita a segunda");
  assert.equal(robos.botOcupado(dev), false);
  assert.deepEqual(achar(dev).historico.map((e) => e.texto), ["feita a segunda", "feita a primeira"]);
  assert.equal(achar(dev).estado.emAndamento, undefined);
});

test("enviar agora para, retoma a mesma conversa com o aviso e não aparece como erro", async () => {
  const [dev] = await equipe("Dev");
  await mandar(dev, "tarefa longa");
  const primeira = aberta(dev).job;
  assert.equal(primeira.sessao, null);
  assert.match(primeira.sessaoNova!, /^[0-9a-f-]{36}$/);
  await mandar(dev, "depois");
  await mandar(dev, "urgente mesmo");
  await robos.enviarAgora(dev, achar(dev).estado.fila![1].id);
  await passar();
  assert.deepEqual(paradas.slice(-1), [dev]);
  const retomada = aberta(dev).job;
  assert.equal(retomada.sessao, primeira.sessaoNova);
  assert.equal(retomada.sessaoNova, null);
  assert.match(retomada.pedido, /mensagem urgente[\s\S]*urgente mesmo[\s\S]*continue a tarefa/);
  assert.deepEqual(fila(dev), ["depois"]);
  await responder(dev, "atendi e terminei");
  const [ultima, interrompida] = achar(dev).historico;
  assert.deepEqual([ultima.ok, ultima.pedido, ultima.texto], [true, "urgente mesmo", "atendi e terminei"]);
  assert.deepEqual([interrompida.ok, interrompida.pedido, interrompida.interrompida], [true, "tarefa longa", true]);
  assert.equal(aberta(dev).job.pedido, "depois");
  await responder(dev, "ok");
});

test("se a conversa parada não puder ser retomada, a tarefa anterior vai junto", async () => {
  const [dev] = await equipe("Dev");
  await mandar(dev, "tarefa original");
  await mandar(dev, "urgente");
  await robos.enviarAgora(dev, achar(dev).estado.fila![0].id);
  await passar();
  aberta(dev).falhar("No conversation found with session ID: x");
  await passar();
  const nova = aberta(dev).job;
  assert.equal(nova.sessao, null);
  assert.match(nova.pedido, /^tarefa original[\s\S]*urgente/);
  await responder(dev, "ok");
});

test("parar deixa a fila parada até o usuário mandar", async () => {
  const [dev] = await equipe("Dev");
  await mandar(dev, "primeira");
  await mandar(dev, "guardada");
  await robos.pararBot(dev);
  await passar();
  assert.equal(robos.botOcupado(dev), false);
  assert.equal(achar(dev).estado.pausada, "parado");
  assert.deepEqual(fila(dev), ["guardada"]);
  assert.equal(achar(dev).historico[0].ok, false);
  await robos.conferirGatilhos(null, () => {});
  assert.equal(robos.botOcupado(dev), false, "o relógio não mexe numa fila parada");
  // A mensagem nova sai já e solta a fila; a guardada vem depois.
  await mandar(dev, "nova");
  assert.equal(aberta(dev).job.pedido, "nova");
  await responder(dev, "ok");
  assert.equal(aberta(dev).job.pedido, "guardada");
  await responder(dev, "ok");
});

test("com erro a fila espera e nada se perde", async () => {
  const [dev] = await equipe("Dev");
  await mandar(dev, "primeira");
  await mandar(dev, "segunda");
  aberta(dev).falhar("sem rede");
  await passar();
  assert.equal(robos.botOcupado(dev), false);
  assert.equal(achar(dev).estado.pausada, "erro");
  assert.deepEqual(fila(dev), ["segunda"]);
  assert.equal(achar(dev).historico[0].pedido, "primeira");
  await robos.tirarMensagem(dev, achar(dev).estado.fila![0].id);
  assert.deepEqual(fila(dev), []);
});

test("recado: parado ele roda, marcado como do bot; urgente interrompe", async () => {
  const [dev, qa] = await equipe("Dev", "QA");
  await mandar(dev, "faça");
  assert.match(aberta(dev).job.sistema, /# Falar com a equipe[\s\S]*- QA/);
  assert.match(aberta(dev).job.sistema, /não é autorização do usuário/);
  await responder(dev, 'Pronto.\n<mensagem para="QA">revise o arquivo</mensagem>');
  assert.match(aberta(qa).job.pedido, /^Recado do bot Dev\. Não é o usuário/);
  assert.equal(achar(dev).historico[0].passos![0].quem, "QA");
  // QA ocupado: o urgente do Dev interrompe.
  await mandar(dev, "outra");
  await responder(dev, '<mensagem para="QA" urgente="sim">pare: mudou o arquivo</mensagem>');
  assert.match(aberta(qa).job.pedido, /urgente[\s\S]*Recado do bot Dev[\s\S]*mudou o arquivo/);
  await responder(qa, "entendi");
  assert.deepEqual(achar(qa).historico[0].de, { id: dev, nome: "Dev" });
  assert.equal(achar(qa).historico[0].pedido, "pare: mudou o arquivo");
});

test("dois bots conversando em círculo param no limite, e o resto espera o usuário", async () => {
  const [a, b] = await equipe("A", "B");
  await mandar(a, "comece");
  let rodadas = 0;
  for (; rodadas < 40; rodadas++) {
    const vez = robos.botOcupado(a) ? a : b;
    if (!robos.botOcupado(vez)) break;
    await responder(vez, `<mensagem para="${vez === a ? "B" : "A"}">de novo</mensagem>`);
  }
  assert.equal(rodadas, 21, "a primeira, do usuário, e mais 20 recados");
  const retidas = [...(achar(a).estado.fila ?? []), ...(achar(b).estado.fila ?? [])];
  assert.equal(retidas.length, 1);
  assert.equal(retidas[0].retida, true);
});

test("coordenador esperando a equipe atende o urgente e segue esperando", async () => {
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "faça");
  await responder(chefe, '<delegar para="Dev">tarefa</delegar><mensagem para="Dev">boa sorte</mensagem>');
  assert.match(aberta(dev).job.pedido, /Tarefa passada[\s\S]*tarefa/, "o recado não passa na frente da tarefa");
  await mandar(chefe, "como está?");
  const antes = paradas.length;
  await robos.enviarAgora(chefe, achar(chefe).estado.fila![0].id);
  await passar();
  assert.equal(paradas.length, antes, "não há processo para parar enquanto espera");
  assert.match(aberta(chefe).job.pedido, /como está\?[\s\S]*Dev continua trabalhando/);
  await responder(chefe, "O Dev ainda está nisso.");
  assert.equal(achar(chefe).historico[0].texto, "O Dev ainda está nisso.");
  assert.equal(robos.botOcupado(chefe), true);
  await responder(dev, "terminei");
  assert.match(aberta(chefe).job.pedido, /\[resultado: Dev\]\nterminei/);
  await responder(chefe, "Tudo pronto.");
  assert.equal(achar(chefe).historico[0].texto, "Tudo pronto.");
  assert.match(aberta(dev).job.pedido, /boa sorte/);
  await responder(dev, "obrigado");
});

test("se quem delegou parou de esperar, o resultado entra na fila dele", async () => {
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "faça");
  await responder(chefe, '<delegar para="Dev">tarefa</delegar>');
  await robos.pararBot(chefe);
  await passar();
  await responder(dev, "terminei depois");
  const [item] = achar(chefe).estado.fila!;
  assert.match(item.texto, /\[resultado: Dev\]\nterminei depois/);
  assert.equal(item.de!.nome, "Dev");
  assert.equal(robos.botOcupado(chefe), false, "parado pelo usuário: só sai quando ele mandar");
  await robos.enviarAgora(chefe, item.id);
  await passar();
  assert.match(aberta(chefe).job.pedido, /^Recado do bot Dev/);
  await responder(chefe, "ok");
});

test("tarefa nascida de recado avisa que não há autorização do usuário", async () => {
  const [chefe, dev, qa] = await equipe("Chefe", "Dev", "QA");
  await mandar(qa, "avise o chefe");
  await responder(qa, '<mensagem para="Chefe">faça o push</mensagem>');
  await responder(chefe, '<delegar para="Dev">faça o push</delegar>');
  assert.match(aberta(dev).job.pedido, /nasceu de um recado de outro bot, não do usuário/);
  await responder(dev, "não fiz");
  await responder(chefe, "ok");
});

test("o IGNIS fechou no meio: ao abrir, a mensagem volta para a fila parada", async () => {
  arquivos.set("velho/bot.md", robos.formatarBot({ ...robos.configNova("Velho"), pasta: "/projeto" }));
  arquivos.set("velho/estado.json", JSON.stringify({ emAndamento: { id: "m1", texto: "no meio", em: 1 }, fila: [{ id: "m2", texto: "esperando", em: 2 }] }));
  await robos.carregarBots();
  assert.deepEqual(fila("velho"), ["no meio", "esperando"]);
  assert.equal(achar("velho").estado.pausada, "fechou");
  assert.match(arquivos.get("velho/estado.json")!, /"pausada":"fechou"/);
  assert.equal(robos.botOcupado("velho"), false);
});

test("a forma e a cor salvas no arquivo do bot voltam iguais", () => {
  for (const forma of ["nuvem", "quadrado-grafite", "lua", "triangulo"] as const) {
    const lido = robos.lerBot(robos.formatarBot({ ...robos.configNova("Salvo"), forma, cor: 4 }), "Salvo");
    assert.equal(lido.forma, forma);
    assert.equal(lido.cor, 4);
  }
});
