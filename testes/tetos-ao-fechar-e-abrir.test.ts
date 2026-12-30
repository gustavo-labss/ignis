// O que o vigia já fez por um pedido não zera quando o IGNIS fecha: o teto de execuções soma a equipe inteira,
// antes e depois de fechar, e a tarefa que esperava a vez de um colega continua esperando. Cada `abrir()` é um
// IGNIS novo (módulos zerados) sobre o mesmo "disco" de mentira; fechar é abandonar o anterior.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import { createServer, type ViteDevServer } from "vite";
import { guardado } from "./ambiente.ts";

type Job = { id: string; pedido: string; sessao: string | null; sessaoNova: string | null };
type Aberta = { job: Job; responder: (texto: string) => void; falhar: (erro: string) => void };

let arquivos = new Map<string, string>();
let abertas = new Map<string, Aberta>();
let sinais: Record<string, { semAvanco: number | null; passo?: string } | undefined> = {};
/** Sobe a cada abertura: o que ficou pendente da anterior não responde mais. */
let geracao = 0;
/** O que a próxima execução que responder vai dizer que custou. */
let custoDaIda = 0;

(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
  metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
  transformCallback: () => 0,
  invoke: (comando: string, args: { job: Job; id: string; file: string; text: string; pastas: string[] }) => {
    if (comando === "bot_run") {
      const { job } = args;
      const desta = geracao;
      return new Promise((ok, erro) => {
        const fim = () => abertas.delete(job.id);
        abertas.set(job.id, {
          job,
          responder: (texto) => (fim(), desta === geracao && ok({ texto, sessao: job.sessao ?? job.sessaoNova, negados: [], custo: custoDaIda })),
          falhar: (e) => (fim(), desta === geracao && erro(e)),
        });
      });
    }
    if (comando === "bot_stop") abertas.get(args.id)?.falhar("Parado por você");
    if (comando === "bot_sinais") return Promise.resolve(structuredClone(sinais));
    if (comando === "bot_write") arquivos.set(`${args.id}/${args.file}`, args.text);
    if (comando === "bots_list") {
      const ids = [...arquivos.keys()].filter((k) => k.endsWith("/bot.md")).map((k) => k.split("/")[0]);
      const ler = (id: string, f: string) => arquivos.get(`${id}/${f}`) ?? "";
      return Promise.resolve(["/bots", ids.map((id) => ({ id, bot: ler(id, "bot.md"), memoria: "", historico: ler(id, "historico.json"), estado: ler(id, "estado.json") }))]);
    }
    if (comando === "pastas_existem") return Promise.resolve(args.pastas.map(() => true));
    if (comando === "conta_estado") return Promise.resolve({ computador: "PC", conta: null, nuvem: false, email: "" });
    return Promise.resolve();
  },
};

/** O relógio anda só quando o teste manda, e o mesmo tempo vale para os módulos de todas as aberturas. */
let adiante = 0;
const Relogio = Date;
globalThis.Date = class extends Relogio {
  constructor(...a: unknown[]) {
    if (a.length) super(...(a as [number]));
    else super(Relogio.now() + adiante);
  }
  static now() {
    return Relogio.now() + adiante;
  }
} as DateConstructor;

const servidores: ViteDevServer[] = [];
let robos: typeof import("../src/robos");
/** Um IGNIS novo sobre o mesmo disco. */
async function abrir() {
  geracao++;
  abertas = new Map();
  const vite = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "silent",
    cacheDir: `/tmp/ignis-tetos-${process.pid}-${geracao}`,
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  servidores.push(vite);
  robos = (await vite.ssrLoadModule("/src/robos.ts")) as typeof robos;
  await robos.carregarBots();
}
async function zerar() {
  arquivos = new Map();
  sinais = {};
  adiante = 0;
  custoDaIda = 0;
  guardado.clear();
  await abrir();
}
after(async () => {
  for (const v of servidores) await v.close();
});

const passar = (ms = 25) => new Promise((r) => setTimeout(r, ms));
const achar = (id: string) => robos.botsAgora().find((b) => b.id === id)!;
const aberta = (id: string) => {
  const a = abertas.get(id);
  assert.ok(a, `${achar(id).config.nome} devia estar rodando`);
  return a;
};
const responder = async (id: string, texto: string) => {
  aberta(id).responder(texto);
  await passar();
};
const falhar = async (id: string, erro: string) => {
  aberta(id).falhar(erro);
  await passar();
};
const mandar = async (id: string, texto: string) => {
  void robos.mandarMensagem(id, texto);
  await passar();
};
const criar = (nome: string, coordena = false) => robos.criarBot({ ...robos.configNova(nome), funcao: "faça a sua parte", pasta: "/projeto", navegador: false, coordena });
/** Uma volta do relógio, dois minutos depois da anterior: o vigia confere uma vez por minuto. */
const relogio = async () => {
  adiante += 2 * 60_000;
  await robos.conferirGatilhos("/projeto", () => {});
  await passar();
};
/** O bot está há muito tempo no mesmo passo, sem avançar. Em passos diferentes, para não virar desistência. */
const travado = (passo: string) => ({ semAvanco: 20 * 60_000, passo });
const PASSOS = ["editar arquivo", "rodar teste", "procurar texto"];

test("o teto de execuções soma o pedido inteiro, e fechar o IGNIS no meio não apaga a conta", async () => {
  await zerar();
  const chefe = await criar("Chefe", true);
  const ajudantes: string[] = [];
  for (let n = 1; n <= 11; n++) ajudantes.push(await criar(`Ajudante ${n}`));
  const nome = (id: string) => achar(id).config.nome;
  /** Cada ajudante trava três vezes: três execuções do vigia, todas do mesmo pedido. */
  const travarTresVezes = async (id: string) => {
    for (let k = 0; k < 3; k++) {
      sinais = { [id]: travado(PASSOS[k]) };
      await relogio();
      assert.equal(achar(id).estado.vigia?.retomadas, k + 1, `${nome(id)}: a conta do vigia é gravada a cada retomada`);
    }
    sinais = {};
  };

  await mandar(chefe, "tarefa grande");
  // Nove ajudantes travados três vezes cada: 27 execuções do vigia no mesmo pedido, antes de fechar.
  for (let g = 0; g < 3; g++) {
    const grupo = ajudantes.slice(g * 3, g * 3 + 3);
    await responder(chefe, grupo.map((d) => `<delegar para="${nome(d)}">parte de ${nome(d)}</delegar>`).join("\n"));
    for (const d of grupo) {
      await travarTresVezes(d);
      await falhar(d, "deu ruim no meio");
    }
  }
  const cadeia = achar(chefe).estado.emAndamento?.cadeia?.id;
  assert.ok(cadeia, "o pedido do usuário guarda a cadeia dele: é por ela que os tetos somam");
  const contadas = robos.botsAgora().filter((b) => b.estado.vigia?.cadeia === cadeia).reduce((n, b) => n + (b.estado.vigia?.retomadas ?? 0), 0);
  assert.equal(contadas, 27, "27 execuções gravadas no disco, uma a uma");

  // O IGNIS fecha aqui, com o Chefe no meio da tarefa, e abre de novo.
  await abrir();
  assert.equal(achar(chefe).estado.pausada, "fechou");
  await relogio();
  aberta(chefe);
  assert.equal(achar(chefe).estado.emAndamento?.cadeia?.id, cadeia, "o Chefe volta no mesmo pedido: é por ele que os tetos somam");

  // Décimo ajudante: as execuções seguem de 28 a 30, sem recomeçar do zero.
  await responder(chefe, `<delegar para="${nome(ajudantes[9])}">parte de ${nome(ajudantes[9])}</delegar>`);
  await travarTresVezes(ajudantes[9]);
  await falhar(ajudantes[9], "deu ruim no meio");

  // O décimo primeiro trava com 30 execuções já feitas: nele o teto fecha a conta.
  await responder(chefe, `<delegar para="${nome(ajudantes[10])}">parte de ${nome(ajudantes[10])}</delegar>`);
  const ultimo = ajudantes[10];
  sinais = { [ultimo]: travado(PASSOS[0]) };
  await relogio();
  assert.equal(robos.rodandoAgora()[ultimo]?.teto, "execucoes", "o teto que fecha é o de execuções, e a tela diz qual foi");
  assert.equal(robos.rodandoAgora()[ultimo]?.aviso, "teto");
  assert.equal(abertas.get(ultimo), undefined, "o agente foi parado");
  assert.equal(robos.botOcupado(ultimo), true, "e a tarefa fica esperando você");
  assert.equal(achar(ultimo).estado.vigia?.retomadas ?? 0, 0, "ninguém foi retomado depois do teto");

  // Nada volta a rodar sozinho enquanto você não mandar.
  const antes = abertas.size;
  sinais = { [ultimo]: travado(PASSOS[1]) };
  await relogio();
  await relogio();
  assert.equal(abertas.size, antes, "no teto nada mais é tentado sozinho");
  const recados = (achar(chefe).estado.fila ?? []).filter((i) => i.texto.includes("limite de 30 execuções"));
  assert.ok(recados.length >= 1, "e o coordenador fica sabendo por que a parte dele parou");
});

test("o teto de gasto conta o que os ajudantes já concluídos gastaram, e não zera ao fechar o IGNIS", async () => {
  await zerar();
  const chefe = await criar("Chefe", true);
  const ajudantes: string[] = [];
  for (let n = 1; n <= 4; n++) ajudantes.push(await criar(`Ajudante ${n}`));
  const nome = (id: string) => achar(id).config.nome;

  await mandar(chefe, "tarefa cara");
  await responder(chefe, ajudantes.slice(0, 3).map((d) => `<delegar para="${nome(d)}">parte de ${nome(d)}</delegar>`).join("\n"));
  // Três ajudantes gastam US$ 50 cada e terminam bem: a conta de cada um sai de cena, mas o pedido guarda o gasto.
  for (const d of ajudantes.slice(0, 3)) {
    custoDaIda = 50;
    await responder(d, "minha parte está feita");
    custoDaIda = 0;
    assert.equal(achar(d).estado.vigia, undefined, `${nome(d)}: terminou bem, a conta dele não fica pendurada no bot`);
  }
  const cadeia = achar(chefe).estado.emAndamento?.cadeia?.id;
  assert.ok(cadeia, "o pedido do usuário guarda a cadeia dele");

  // O IGNIS fecha com US$ 150 gastos pela equipe e abre de novo: a soma do pedido continua no disco.
  await abrir();
  await relogio();
  aberta(chefe);
  await responder(chefe, `<delegar para="${nome(ajudantes[3])}">parte de ${nome(ajudantes[3])}</delegar>`);

  // O quarto trava: antes de retomar, a soma da equipe já passou de US$ 10 e o teto fecha nele.
  const ultimo = ajudantes[3];
  sinais = { [ultimo]: travado(PASSOS[0]) };
  await relogio();
  assert.equal(robos.rodandoAgora()[ultimo]?.teto, "gasto", "o teto que fecha é o de gasto, somado do pedido inteiro");
  assert.equal(abertas.get(ultimo), undefined, "o agente foi parado");
  assert.equal(robos.botOcupado(ultimo), true, "e a tarefa fica esperando você");
  assert.equal(achar(ultimo).estado.vigia?.retomadas ?? 0, 0, "ninguém foi retomado depois do teto");
});

test("a conversa é gravada antes de a execução começar: quem volta depois de fechar entra na mesma", async () => {
  await zerar();
  const dev = await criar("Dev");
  await mandar(dev, "tarefa longa");
  const { sessaoNova } = aberta(dev).job;
  assert.ok(sessaoNova, "a execução nova leva a conversa que vai abrir");
  assert.equal(achar(dev).estado.emAndamento?.sessao, sessaoNova, "e ela está no disco antes da resposta chegar");

  // Fecha no meio e abre: a retomada continua naquela conversa, em vez de começar outra.
  await abrir();
  await relogio();
  assert.equal(aberta(dev).job.sessao, sessaoNova, "a retomada entra na conversa que já existia");
});

test("ao abrir, no máximo três ficam no ar de uma vez; o resto espera uma vaga, não a volta seguinte", async () => {
  await zerar();
  const bots: string[] = [];
  for (let n = 1; n <= 5; n++) bots.push(await criar(`Bot ${n}`));
  for (const b of bots) await mandar(b, "tarefa de cada um");
  assert.equal(abertas.size, 5, "os cinco estavam rodando quando o IGNIS fechou");

  await abrir();
  await relogio();
  assert.equal(abertas.size, 3, "na primeira volta voltam três, não os cinco");
  await relogio();
  await relogio();
  assert.equal(abertas.size, 3, "enquanto as três seguem no ar, nenhuma outra entra: o teto é de simultâneas");

  // Duas terminam: as duas que faltavam ocupam as vagas na volta seguinte.
  const noAr = [...abertas.keys()].slice(0, 2);
  for (const id of noAr) await responder(id, "feito");
  await relogio();
  assert.equal(abertas.size, 3, "as vagas abertas são ocupadas pelas que esperavam");
  assert.equal(
    new Set([...abertas.keys(), ...noAr]).size,
    5,
    "e no fim todos os cinco tiveram a vez deles",
  );
});

test("o teto de recados entre bots não volta ao zero a cada vez que o IGNIS reabre", async () => {
  await zerar();
  const nomes = ["Um", "Dois", "Tres"];
  const ids: string[] = [];
  for (const n of nomes) ids.push(await criar(n));
  const nome = (id: string) => nomes[ids.indexOf(id)];

  // Três bots mandando recado uns aos outros sem parar, com o IGNIS fechando a cada dez execuções.
  await mandar(ids[0], "comece a conversa da equipe");
  let execucoes = 0;
  let paradas = 0;
  while (execucoes < 400 && paradas < 6) {
    const id = [...abertas.keys()][0];
    if (!id) {
      paradas++;
      await relogio();
      continue;
    }
    paradas = 0;
    execucoes++;
    const outros = nomes.filter((x) => x !== nome(id));
    await responder(id, outros.map((o) => `<mensagem para="${o}">recado ${execucoes}</mensagem>`).join(" ") + " segue");
    if (execucoes % 10 === 0 && execucoes <= 100) {
      await abrir();
      await relogio();
    }
  }
  assert.ok(execucoes > 20, `a conversa passou do primeiro bloco de 20 recados (foram ${execucoes})`);
  assert.ok(execucoes <= 100, `e parou perto do teto de 80, em vez de recomeçar a cada abertura (foram ${execucoes})`);
});

test("a tarefa que esperava a vez de um colega sobrevive ao fechar, e o coordenador sabe que ela não começou", async () => {
  await zerar();
  const chefe = await criar("Chefe", true);
  const dev = await criar("Dev");

  // O Dev está ocupado com uma tarefa sua quando o Chefe passa outra para ele.
  await mandar(dev, "tarefa sua, longa");
  aberta(dev);
  await mandar(chefe, "peça uma parte ao Dev");
  await responder(chefe, '<delegar para="Dev">PARTE-DO-CHEFE</delegar>');
  const esperando = (achar(dev).estado.fila ?? []).filter((i) => i.naEspera);
  assert.equal(esperando.length, 1, "ela espera a vez na fila do Dev, não some no ar");

  // O Chefe já respondeu ao usuário e segue esperando: é esse aviso que fica guardado para a conversa dele.
  const aviso = achar(chefe).estado.emAndamento?.texto ?? "";
  assert.match(aviso, /ainda não tinha começado/, "o aviso conta que a tarefa passada não começou");
  assert.match(aviso, /Dev/);

  // Fecha e abre: a tarefa do Chefe continua na fila do Dev e sai quando chega a vez dela.
  await abrir();
  const naFila = achar(dev).estado.fila ?? [];
  assert.equal(naFila.filter((i) => i.texto.includes("PARTE-DO-CHEFE")).length, 1, "a tarefa passada continua lá depois de fechar");
  assert.equal(naFila.some((i) => i.naEspera), false, "e não espera mais um coordenador que não está rodando");
  await relogio();
  for (let volta = 0; volta < 3 && abertas.get(dev); volta++) {
    await responder(dev, "feito");
    await relogio();
  }
  const fez = achar(dev).historico.map((e) => e.pedido ?? "").join(" | ");
  assert.match(fez, /PARTE-DO-CHEFE/, "o Dev atendeu a tarefa que esperava a vez");
  assert.equal((achar(dev).estado.fila ?? []).length, 0, "e a fila dele fica vazia");
});
