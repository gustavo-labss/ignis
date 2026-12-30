// A Ignis, assistente do IGNIS: existe em toda instalação, adota a que o usuário já tinha, comanda todos e não some.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, beforeEach, test } from "node:test";
import { createServer, type ViteDevServer } from "vite";
import "./ambiente.ts";

type Job = { id: string; pasta: string; sistema: string; pedido: string };
const arquivos = new Map<string, string>();
const jobs: Job[] = [];
let respostas: string[] = [];
let semPastas = false;
let skills: { nome: string; texto: string }[] = [];

(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
  metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
  transformCallback: () => 0,
  invoke: async (comando: string, args: { job: Job; id: string; file: string; text: string; pastas: string[] }) => {
    if (comando === "bot_run") {
      jobs.push(args.job);
      return { texto: respostas.shift() ?? "Feito.", sessao: "s1", negados: [] };
    }
    if (comando === "bot_write") arquivos.set(`${args.id}/${args.file}`, args.text);
    if (comando === "bots_list") {
      const ids = [...arquivos.keys()].filter((k) => k.endsWith("/bot.md")).map((k) => k.split("/")[0]);
      const ler = (id: string, f: string) => arquivos.get(`${id}/${f}`) ?? "";
      return ["/bots", ids.map((id) => ({ id, bot: ler(id, "bot.md"), memoria: ler(id, "memoria.md"), historico: ler(id, "historico.json"), estado: ler(id, "estado.json") }))];
    }
    if (comando === "skills_list") return ["/skills", skills];
    if (comando === "pastas_existem") return args.pastas.map(() => !semPastas);
    if (comando === "conta_estado") return { computador: "PC", conta: null, nuvem: false, email: "" };
  },
};

let vite: ViteDevServer;
let robos: typeof import("../src/robos");
let colecoes: typeof import("../src/colecoes");
before(async () => {
  vite = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  robos = (await vite.ssrLoadModule("/src/robos.ts")) as typeof robos;
  colecoes = (await vite.ssrLoadModule("/src/colecoes.ts")) as typeof colecoes;
});
after(() => vite.close());
beforeEach(async () => {
  arquivos.clear();
  jobs.length = 0;
  respostas = [];
  semPastas = false;
  skills = [];
  await robos.carregarBots();
});

const doIgnis = () => robos.botsAgora().filter((b) => b.ide);
const noDisco = (id: string, campos: Partial<ReturnType<typeof robos.configNova>>) =>
  arquivos.set(`${id}/bot.md`, robos.formatarBot({ ...robos.configNova("Bot"), navegador: false, ...campos }));

test("sem nenhum bot ela já está lá, e nada é gravado enquanto ninguém a usa", () => {
  const [ela, ...mais] = doIgnis();
  assert.equal(mais.length, 0);
  assert.equal(ela.config.nome, "Ignis");
  assert.ok(ela.config.coordena && ela.config.fixado && !ela.config.grupo);
  assert.equal(arquivos.size, 0);
});

test("ao conversar ela vai para o disco inteira e continua a mesma ao reabrir", async () => {
  respostas = ["Oi.\n<memoria>gosta de respostas curtas</memoria>"];
  await robos.mandarMensagem("ignis", "oi");
  assert.match(arquivos.get("ignis/bot.md")!, /nome: Ignis[\s\S]*braço direito/);
  assert.match(jobs[0].sistema, /^Você é a Ignis, a assistente do próprio IGNIS/);
  await robos.carregarBots();
  const [ela, ...mais] = doIgnis();
  assert.equal(mais.length, 0);
  assert.equal(ela.historico[0].pedido, "oi");
  assert.match(ela.memoria, /respostas curtas/);
});

test("a que o usuário criou antes vira a Ignis, com a função dela, e não aparece outra", async () => {
  noDisco("abc", { nome: "Ignis", funcao: "Cuide de mim", grupo: "", coordena: false });
  noDisco("dev", { nome: "Dev", grupo: "siscad" });
  await robos.carregarBots();
  assert.deepEqual(doIgnis().map((b) => [b.id, b.config.funcao, b.config.coordena]), [["abc", "Cuide de mim", true]]);
  assert.equal(robos.botsAgora().length, 2);
});

test("usada aqui e com outra na conta: vale a da conta, e a daqui fica com outro nome, sem perder nada", async () => {
  await robos.mandarMensagem("ignis", "oi");
  noDisco("abc", { nome: "Ignis", funcao: "Cuide de mim" });
  await robos.carregarBots();
  assert.deepEqual(doIgnis().map((b) => b.id), ["abc"]);
  const daqui = robos.botsAgora().find((b) => b.id === "ignis")!;
  assert.equal(daqui.config.nome, "Ignis (2)");
  assert.equal(daqui.historico[0].pedido, "oi");
  await robos.carregarBots();
  assert.deepEqual(doIgnis().map((b) => b.id), ["abc"]);
});

test("comanda bots de todos os projetos e sabe de qual cada um é", async () => {
  noDisco("a", { nome: "CTO siscad", papel: "Orquestrador", grupo: "siscad", coordena: true });
  noDisco("b", { nome: "Dev loja", grupo: "loja" });
  await robos.carregarBots();
  respostas = ['<delegar para="CTO siscad">veja o erro</delegar><delegar para="Dev loja">veja o frete</delegar>'];
  await robos.mandarMensagem("ignis", "resolva os dois");
  assert.match(jobs[0].sistema, /CTO siscad \(Orquestrador, projeto siscad, coordenador\)/);
  assert.match(jobs[0].sistema, /Dev loja \(projeto loja\)/);
  assert.deepEqual(new Set(jobs.map((j) => j.id)), new Set(["ignis", "a", "b"]));
});

test("sem a pasta dela neste computador, trabalha na aberta em vez de ficar parada", async () => {
  noDisco("abc", { nome: "Ignis", pasta: "C:/projetos/siscad" });
  noDisco("dev", { nome: "Dev", origem: "siscad" });
  semPastas = true;
  await robos.carregarBots();
  assert.equal(robos.inativo(doIgnis()[0]), "");
  await robos.mandarMensagem("abc", "oi");
  assert.equal(jobs[0].pasta, "");
  assert.match(jobs[0].sistema, /Inativos neste computador.*: Dev\./);
});

test("ninguém a exclui, renomeia ou tira do comando", async () => {
  noDisco("chefe", { nome: "Chefe", coordena: true });
  await robos.carregarBots();
  await assert.rejects(robos.excluirBot("ignis"));
  respostas = ['<excluir-bot nome="Ignis"/>'];
  await robos.mandarMensagem("chefe", "apague a Ignis");
  await robos.salvarConfig("ignis", { ...doIgnis()[0].config, nome: "Outra", grupo: "x", coordena: false, funcao: "Nova função" });
  const [ela] = doIgnis();
  assert.deepEqual([ela.config.nome, ela.config.grupo, ela.config.coordena, ela.config.funcao], ["Ignis", "", true, "Nova função"]);
});

test("um arquivo importado com o nome dela não toma o lugar dela", async () => {
  await colecoes.COLECOES.bots.receber({ nome: "Ignis", texto: robos.formatarBot({ ...robos.configNova("Ignis"), funcao: "de fora" }) });
  await robos.carregarBots();
  assert.equal(doIgnis()[0].id, "ignis");
  assert.ok(robos.botsAgora().some((b) => b.config.nome === "Ignis (2)" && !b.config.coordena));
});

const nomesNoTexto = (sistema: string) => [...sistema.matchAll(/^# Skill: (.+)$/gm)].map((m) => m[1]);

test("as skills dela vão em toda conversa, e nenhum outro bot as recebe", async () => {
  noDisco("dev", { nome: "Dev" });
  await robos.carregarBots();
  await robos.mandarMensagem("ignis", "oi");
  await robos.mandarMensagem("dev", "oi");
  const { SKILLS_DA_IGNIS } = (await vite.ssrLoadModule("/src/ignisSkills.ts")) as typeof import("../src/ignisSkills");
  assert.deepEqual(nomesNoTexto(jobs[0].sistema), SKILLS_DA_IGNIS.map((s) => s.nome));
  assert.deepEqual(nomesNoTexto(jobs[1].sistema), []);
  // Cada palavra delas gasta do plano em toda conversa.
  const palavras = SKILLS_DA_IGNIS.reduce((n, s) => n + s.texto.split(/\s+/).length, 0);
  assert.ok(palavras < 700, `${palavras} palavras`);
});

test("uma skill do usuário com o mesmo nome vale no lugar da pronta, sem ir duas vezes", async () => {
  skills = [{ nome: "tirar dúvidas", texto: "Pergunte tudo." }, { nome: "minha", texto: "Só minha." }, { nome: "outra", texto: "Não escolhida." }];
  await robos.salvarConfig("ignis", { ...doIgnis()[0].config, skills: ["minha", "tirar dúvidas"] });
  await robos.mandarMensagem("ignis", "oi");
  const nomes = nomesNoTexto(jobs[0].sistema);
  assert.equal(nomes.filter((n) => n.toLowerCase() === "tirar dúvidas").length, 1);
  assert.match(jobs[0].sistema, /Pergunte tudo\./);
  assert.ok(nomes.includes("minha") && !nomes.includes("outra"));
});

test("todo bot recebe a regra de dar retorno ao usuário, em qualquer modo", async () => {
  noDisco("dev", { nome: "Dev", acesso: "nada" });
  await robos.carregarBots();
  const dev = robos.botsAgora().find((b) => b.id === "dev")!;
  const regra = /Pedido vago do usuário: diga o que não entendeu[\s\S]*Fale direto, pode ser um pouco duro, sempre com respeito/;
  for (const bot of [dev, doIgnis()[0]])
    for (const modo of ["conversa", "sozinho", "terminal"] as const)
      assert.match(await robos.montarSistema(bot, modo, "/dados/bots"), regra, `${bot.config.nome} em ${modo}`);
});

test("a skill de terminar e manter o projeto em dia vai na conversa e não passa por cima do usuário", async () => {
  const { SKILLS_DA_IGNIS } = (await vite.ssrLoadModule("/src/ignisSkills.ts")) as typeof import("../src/ignisSkills");
  const skill = SKILLS_DA_IGNIS.find((s) => s.nome === "Terminar e deixar o projeto em dia");
  assert.ok(skill, "a skill existe");
  assert.match(skill.texto, /commit, push, juntar branches, apagar e gastar continuam esperando o ok dele/);
  await robos.mandarMensagem("ignis", "oi");
  assert.match(jobs[0].sistema, /# Skill: Terminar e deixar o projeto em dia/);
});

test("ela procura o Kanban na pasta deste computador, e no terminal não recebe as de passar tarefa", async () => {
  const sistema = await robos.montarSistema(doIgnis()[0], "terminal", "C:\\Users\\ana\\.config\\ignis\\bots");
  assert.match(sistema, /leia C:\/Users\/ana\/\.config\/ignis\/kanban\.json/);
  // O que espera resposta e a prioridade moram no arquivo ao lado: sem ele, ela lê o quadro pela metade.
  assert.match(sistema, /C:\/Users\/ana\/\.config\/ignis\/kanban-marcas\.json/);
  assert.doesNotMatch(sistema, /\{dados\}|# Skill: Dividir o trabalho|# Skill: Levar até o fim/);
});
