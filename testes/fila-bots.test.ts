// A fila com os bots rodando: enviar agora, parar, erro, recados entre bots, limite, equipe e IGNIS fechando.
// Quem carrega o módulo é o Vite, com o Rust trocado por um de mentira que só responde quando o teste manda.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, afterEach, before, mock, test } from "node:test";
import { createServer, type ViteDevServer } from "vite";
import { avisoDaFila } from "../src/fila.ts";
import "./ambiente.ts";

type Job = { id: string; pedido: string; sistema: string; sessao: string | null; sessaoNova: string | null };
type Aberta = { job: Job; responder: (texto: string) => void; falhar: (e: string) => void };

const abertas = new Map<string, Aberta>();
const jobs: Job[] = [];
const paradas: string[] = [];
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
          responder: (texto) => (fim(), ok({ texto, sessao: job.sessao ?? job.sessaoNova, negados: [] })),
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

/** Nenhum teste deixa execução no ar para o seguinte: as três ao mesmo tempo da fila valem para o app inteiro. */
afterEach(async () => {
  for (let volta = 0; volta < 8 && abertas.size; volta++) for (const id of [...abertas.keys()]) await responder(id, "fim");
});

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

test("conversa que sumiu: a nova leva o que já foi pedido e entregue, sem virar ok do usuário", async () => {
  const [dev] = await equipe("Dev");
  await mandar(dev, "assunto antigo");
  await responder(dev, "resolvido");
  await robos.novaConversa(dev);
  await mandar(dev, "tarefa original");
  await responder(dev, "fiz a parte um");
  await mandar(dev, "continue");
  assert.ok(aberta(dev).job.sessao);
  aberta(dev).falhar("No conversation found with session ID: x");
  await passar();
  const nova = aberta(dev).job;
  assert.equal(nova.sessao, null);
  assert.doesNotMatch(nova.pedido, /assunto antigo|resolvido/, "a conversa anterior à dela não vai");
  assert.match(nova.pedido, /^continue[\s\S]*conversa anterior não existe mais[\s\S]*não é um ok[\s\S]*Pedido: tarefa original\nVocê entregou: fiz a parte um$/);
  await responder(dev, "ok");
});

test("tarefa para um membro inativo neste computador volta ao coordenador", async () => {
  const [chefe] = await equipe("Chefe");
  const grupo = achar(chefe).config.grupo;
  const longe = await robos.criarBot({ ...robos.configNova("Longe"), grupo, pasta: "", origem: "github.com/exemplo/projeto", navegador: false });
  await mandar(chefe, "faça");
  await responder(chefe, 'Passei.<delegar para="Longe">compile</delegar>');
  assert.equal(abertas.has(longe), false, "o inativo não roda");
  assert.match(aberta(chefe).job.pedido, /inativo neste computador/);
  await responder(chefe, "Então faço eu.");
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
/** Fecha o que ficou no ar: o teto de três ao mesmo tempo é do app inteiro, e o teste seguinte usa as vagas. */
const limpar = async (id: string) => {
  for (const i of [...(achar(id).estado.fila ?? [])]) await robos.tirarMensagem(id, i.id);
};

test("com erro a mensagem volta, é repetida sozinha e para na terceira falha igual", async () => {
  const [dev] = await equipe("Dev");
  await mandar(dev, "primeira");
  await mandar(dev, "segunda");
  const sessao = aberta(dev).job.sessaoNova;
  await falhar(dev, "sem rede");
  assert.equal(achar(dev).estado.pausada, "erro");
  assert.deepEqual(fila(dev), ["primeira", "segunda"]);
  await relogio();
  assert.equal(robos.botOcupado(dev), false, "não insiste na hora");
  await relogio(61_000);
  assert.match(aberta(dev).job.pedido, /^primeira[\s\S]*foi interrompido/);
  assert.equal(aberta(dev).job.sessao, sessao, "continua a mesma conversa");
  await falhar(dev, "sem rede");
  await relogio(6 * 60_000);
  await falhar(dev, "sem rede");
  await relogio(3_600_000);
  assert.equal(robos.botOcupado(dev), false, "três falhas iguais: chega");
  assert.deepEqual(fila(dev), ["primeira", "segunda"]);
  await limpar(dev);
});

test("tentar de novo não deixa duas cópias da mensagem", async () => {
  const [dev] = await equipe("Dev");
  await mandar(dev, "faça");
  await falhar(dev, "sem rede");
  await mandar(dev, "faça");
  assert.equal(aberta(dev).job.pedido, "faça");
  assert.deepEqual(fila(dev), []);
  await responder(dev, "ok");
});

test("o que falhou não entra sozinho enquanto o coordenador espera a equipe", async () => {
  for (const vezes of [1, 3]) {
    const [chefe, dev] = await equipe("Chefe", "Dev");
    await mandar(chefe, "apague o rascunho");
    await falhar(chefe, "sem rede");
    const item = achar(chefe).estado.fila![0];
    item.falhas = { ...item.falhas!, iguais: vezes, total: vezes };
    await mandar(chefe, "outra coisa");
    await responder(chefe, 'Passei.<delegar para="Dev">tarefa</delegar>');
    assert.ok(!abertas.has(chefe), "a que falhou rodou na espera");
    assert.deepEqual(fila(chefe), ["apague o rascunho"]);
    await limpar(chefe);
    await responder(dev, "feito");
    await responder(chefe, "Pronto.");
  }
});

test("o IGNIS encerrou o bot ao fechar: a mensagem volta e é retomada", async () => {
  const [dev] = await equipe("Dev");
  await mandar(dev, "no meio");
  await falhar(dev, "Parado por você");
  assert.equal(achar(dev).estado.pausada, "fechou");
  assert.deepEqual(fila(dev), ["no meio"]);
  await relogio();
  assert.match(aberta(dev).job.pedido, /^no meio[\s\S]*foi interrompido/);
  await responder(dev, "ok");
});

test("sem avançar por 10 minutos, o bot é parado e retomado na mesma conversa; na terceira vez, chega", async () => {
  const [dev] = await equipe("Dev");
  await mandar(dev, "compile");
  const sessao = aberta(dev).job.sessaoNova;
  await relogio();
  sinais = { [dev]: { semAvanco: 9 * 60_000, passo: "Bash: npm run build" } };
  await relogio(61_000);
  assert.equal(aberta(dev).job.pedido, "compile", "nove minutos ainda não é travado");
  sinais = { [dev]: { semAvanco: 11 * 60_000, passo: "Bash: npm run build" } };
  for (const volta of [2, 3]) {
    await relogio(volta * 61_000);
    assert.match(aberta(dev).job.pedido, /sem avançar[\s\S]*não é um ok/);
    assert.equal(aberta(dev).job.sessao, sessao, "continua a mesma conversa");
  }
  await relogio(4 * 61_000);
  assert.equal(robos.botOcupado(dev), false);
  assert.match(achar(dev).historico[0].texto, /travou 3 vezes/);
  assert.equal(achar(dev).historico[0].passos!.filter((p) => p.quem === "Vigia").length, 2);
  assert.deepEqual(fila(dev), ["compile"]);
  sinais = {};
  await relogio(3_600_000);
  assert.equal(robos.botOcupado(dev), false, "a fila não insiste no que o vigia largou");
  await limpar(dev);
});

test("ao travar, o gerente é avisado, e o aviso não vale como ok do usuário", async () => {
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "faça");
  await responder(chefe, 'Passei.<delegar para="Dev">compile</delegar>');
  await relogio();
  sinais = { [dev]: { semAvanco: 11 * 60_000, passo: "Bash: npm run build" } };
  await relogio(61_000);
  assert.match(aberta(dev).job.pedido, /sem avançar/);
  assert.match(fila(chefe).join("\n"), /Aviso do IGNIS sobre a tarefa que você passou a Dev: travou em Bash: npm run build/);
  assert.equal(achar(chefe).estado.fila![0].de!.nome, "IGNIS", "vai como recado, não como palavra sua");
  sinais = {};
  await responder(dev, "compilado");
  await responder(chefe, "Pronto.");
  await limpar(chefe);
});

test("no limite do plano a fila para e avisa; não insiste nem troca de conta sozinha", async () => {
  const limite = (await vite.ssrLoadModule("/src/limiteDoPlano.ts")) as typeof import("../src/limiteDoPlano");
  const [dev] = await equipe("Dev");
  await mandar(dev, "faça");
  await falhar(dev, "API Error: 429 You have hit your usage limit");
  assert.equal(achar(dev).estado.pausada, "plano");
  assert.match(avisoDaFila(achar(dev).estado), /Quando o plano voltar/);
  assert.equal(achar(dev).estado.fila![0].falhas!.iguais, 0, "o limite do plano não é falha do bot");
  await relogio(3_600_000);
  assert.equal(robos.botOcupado(dev), false, "não tenta de novo em laço");
  // O que a troca de conta (C23) chama depois de entrar com outra conta.
  assert.deepEqual(await limite.retomarFilasDoLimiteDoPlano(), [dev]);
  assert.equal(achar(dev).estado.pausada, undefined);
  assert.equal(achar(dev).estado.fila![0].falhas, undefined);
  await relogio();
  assert.match(aberta(dev).job.pedido, /^faça/);
  await responder(dev, "ok");
});

test("em círculo, o limite se solta três vezes e o 81º recado espera o usuário", async () => {
  const [a, b] = await equipe("A", "B");
  await mandar(a, "comece");
  let rodadas = 0;
  for (; rodadas < 120; rodadas++) {
    if (!robos.botOcupado(a) && !robos.botOcupado(b)) await relogio();
    const vez = robos.botOcupado(a) ? a : b;
    if (!robos.botOcupado(vez)) break;
    if (rodadas) assert.match(aberta(vez).job.pedido, /^Recado do bot [AB]\. Não é o usuário/);
    await responder(vez, `<mensagem para="${vez === a ? "B" : "A"}">de novo</mensagem>`);
  }
  assert.equal(rodadas, 81);
  const [sobra, ...outras] = [...(achar(a).estado.fila ?? []), ...(achar(b).estado.fila ?? [])];
  assert.deepEqual([sobra.retida, sobra.cadeia!.n, outras.length], [true, 81, 0]);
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

const textos = (id: string) => achar(id).historico.map((e) => e.texto);

test("o coordenador responde ao delegar, atende o usuário na espera e conta quando a equipe termina", async () => {
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "faça");
  await responder(chefe, 'Passei ao Dev.<delegar para="Dev">tarefa</delegar><mensagem para="Dev">boa sorte</mensagem>');
  assert.match(aberta(dev).job.pedido, /Tarefa passada[\s\S]*tarefa/, "o recado não passa na frente da tarefa");
  assert.equal(achar(chefe).historico[0].texto, "Passei ao Dev.", "a resposta não espera a equipe");
  assert.equal(achar(chefe).historico[0].pedido, "faça");

  const antes = paradas.length;
  await mandar(chefe, "como está?");
  assert.equal(paradas.length, antes, "não há processo para parar enquanto espera");
  assert.deepEqual(fila(chefe), [], "não ficou na fila");
  assert.match(aberta(chefe).job.pedido, /^como está\?[\s\S]*Dev continua trabalhando/);
  assert.ok(aberta(chefe).job.sessao, "é a mesma conversa");
  await responder(chefe, "O Dev ainda está nisso.");
  assert.deepEqual(textos(chefe), ["O Dev ainda está nisso.", "Passei ao Dev."], "sem troca vazia no meio");
  assert.equal(robos.botOcupado(chefe), true);

  await responder(dev, "terminei");
  assert.match(aberta(chefe).job.pedido, /\[resultado: Dev\]\nterminei/);
  await responder(chefe, "Tudo pronto.");
  assert.equal(achar(chefe).historico[0].texto, "Tudo pronto.");
  assert.equal(achar(chefe).historico[0].passos?.[0].quem, "Dev");
  assert.equal(robos.botOcupado(chefe), false);
  assert.match(aberta(dev).job.pedido, /boa sorte/);
  await responder(dev, "obrigado");
});

test("sem texto do coordenador, o IGNIS diz a quem foi pedido", async () => {
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "faça");
  await responder(chefe, '<delegar para="Dev">tarefa</delegar>');
  assert.deepEqual(textos(chefe), ["Pedi a Dev. Aviso quando terminar."]);
  await responder(dev, "ok");
  await responder(chefe, "pronto");
});

test("o que se resolve na hora não vira duas respostas", async () => {
  const [chefe] = await equipe("Chefe", "Dev");
  await mandar(chefe, "faça");
  await responder(chefe, '<delegar para="Ninguém">tarefa</delegar>');
  assert.match(aberta(chefe).job.pedido, /\[problema: Ninguém\]/);
  await responder(chefe, "não achei");
  assert.deepEqual(textos(chefe), ["não achei"]);
});

test("cada entrega chega quando termina, e a tarefa para um bot ocupado espera a vez", async () => {
  const [chefe, dev, qa] = await equipe("Chefe", "Dev", "QA");
  await mandar(chefe, "um");
  await responder(chefe, 'Dev no um.<delegar para="Dev">tarefa um</delegar>');
  await mandar(chefe, "dois");
  await responder(chefe, 'QA no dois.<delegar para="QA">tarefa dois</delegar>');
  await mandar(chefe, "três");
  await responder(chefe, 'Dev no três, depois.<delegar para="Dev">tarefa três</delegar>');
  assert.match(aberta(dev).job.pedido, /tarefa um/);
  await responder(qa, "dois feito");
  assert.match(aberta(chefe).job.pedido, /\[resultado: QA\]\ndois feito[\s\S]*Dev continua trabalhando/, "não espera o Dev");
  await responder(chefe, "O dois está pronto.");
  assert.equal(textos(chefe)[0], "O dois está pronto.");
  await responder(dev, "um feito");
  assert.match(aberta(dev).job.pedido, /tarefa três/, "chegou a vez");
  await responder(chefe, "O um também.");
  await responder(dev, "três feito");
  await responder(chefe, "Tudo pronto.");
  assert.equal(textos(chefe)[0], "Tudo pronto.");
  assert.equal(robos.botOcupado(chefe), false);
});

test("entrega que termina enquanto o coordenador redige não apaga a resposta", async () => {
  const [chefe, dev, qa] = await equipe("Chefe", "Dev", "QA");
  await mandar(chefe, "um");
  await responder(chefe, 'Dev no um.<delegar para="Dev">tarefa um</delegar>');
  await mandar(chefe, "dois");
  await responder(chefe, 'QA no dois.<delegar para="QA">tarefa dois</delegar>');
  await responder(qa, "dois feito");
  await responder(dev, "um feito"); // o chefe ainda está redigindo sobre o QA
  await responder(chefe, "Sobre o QA.");
  assert.match(aberta(chefe).job.pedido, /\[resultado: Dev\]\num feito/);
  await responder(chefe, "Sobre o Dev.");
  assert.deepEqual(textos(chefe), ["Sobre o Dev.", "Sobre o QA.", "QA no dois.", "Dev no um."]);
  assert.deepEqual(achar(chefe).historico.map((e) => e.passos?.[0].quem), ["Dev", "QA", undefined, undefined]);
  assert.equal(robos.botOcupado(chefe), false);
});

test("o relato de uma entrega é gravado mesmo se o pedido seguinte se resolve na hora", async () => {
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "faça");
  await responder(chefe, 'Passei.<delegar para="Dev">tarefa</delegar>');
  await responder(dev, "feito");
  await responder(chefe, 'O Dev terminou.<delegar para="Ninguém">revise</delegar>');
  await responder(chefe, "Não há quem revise.");
  assert.deepEqual(textos(chefe), ["Não há quem revise.", "O Dev terminou.", "Passei."]);
});

test("parar o coordenador cancela a tarefa que ainda esperava a vez", async () => {
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(dev, "minha tarefa");
  await mandar(chefe, "faça");
  await responder(chefe, '<delegar para="Dev">tarefa do chefe</delegar>');
  await robos.pararBot(chefe);
  await passar();
  await responder(dev, "feita");
  assert.equal(robos.botOcupado(dev), false);
  assert.match(fila(chefe)[0], /Não começou/);
});

test("as idas e voltas com a equipe continuam tendo limite", async () => {
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "faça");
  let vezes = 0;
  while (robos.botOcupado(chefe) && vezes < 12) {
    await responder(chefe, 'De novo.<delegar para="Dev">tarefa</delegar>');
    if (!abertas.has(dev)) break;
    vezes++;
    await responder(dev, "feito");
  }
  assert.equal(vezes, 6);
  assert.equal(robos.botOcupado(chefe), false);
});

test("resultado de tarefa nascida de recado não ganha a autorização de uma mensagem do usuário na espera", async () => {
  const [chefe, dev, qa] = await equipe("Chefe", "Dev", "QA");
  await mandar(qa, "avise o chefe");
  await responder(qa, '<mensagem para="Chefe">faça o push</mensagem>');
  await responder(chefe, '<delegar para="Dev">prepare</delegar>');
  await mandar(chefe, "oi");
  await responder(chefe, "olá");
  await responder(dev, "preparado");
  await responder(chefe, '<delegar para="Dev">faça o push</delegar>');
  assert.match(aberta(dev).job.pedido, /nasceu de um recado de outro bot, não do usuário/);
  await responder(dev, "não fiz");
  await responder(chefe, "ok");
});

test("quem delega por automação só responde no fim", async () => {
  const [chefe, dev] = await equipe("Chefe", "Dev");
  const fim = robos.rodarBot(chefe, "automação X", { pedido: "faça" });
  await passar();
  await responder(chefe, 'Passei.<delegar para="Dev">tarefa</delegar>');
  assert.deepEqual(textos(chefe), []);
  await responder(dev, "feito");
  await responder(chefe, "resultado final");
  assert.equal((await fim)?.texto, "resultado final");
  assert.deepEqual(textos(chefe), ["resultado final"]);
});

test("o IGNIS fechou com a equipe trabalhando: ao abrir, a conversa conta", async () => {
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "faça");
  await responder(chefe, 'Passei.<delegar para="Dev">tarefa</delegar>');
  const { aoAbrir } = (await vite.ssrLoadModule("/src/fila.ts")) as typeof import("../src/fila");
  const guardado = JSON.parse(arquivos.get(`${chefe}/estado.json`)!);
  assert.ok(guardado.sessao, "a conversa não recomeça do zero");
  const aberto = aoAbrir(guardado as import("../src/fila").EstadoDaFila);
  assert.match(aberto.fila![0].texto, /fechou antes de Dev terminar/);
  assert.equal(aberto.pausada, "fechou");
  // O Rust encerra a equipe sem ninguém pedir: o chefe não chama o agente de novo.
  const antes = jobs.length;
  aberta(dev).falhar("Parado por você");
  await passar();
  assert.equal(jobs.length, antes);
  assert.equal(robos.botOcupado(chefe), false);
  assert.match(achar(chefe).estado.emAndamento!.texto, /fechou antes de Dev terminar/, "o aviso continua guardado para a próxima abertura");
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

test("delegação cortada pelo fechamento é retomada ao abrir e o resultado chega a quem pediu", async () => {
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "faça");
  await responder(chefe, 'Passei.<delegar para="Dev">compile tudo</delegar>');
  aberta(dev).falhar("Parado por você"); // o Rust encerra ao fechar
  await passar();
  assert.equal(achar(dev).estado.emAndamento!.devolverA, chefe);
  // Abrir de novo: um módulo novo, sem nada na memória.
  vite.moduleGraph.invalidateAll();
  robos = (await vite.ssrLoadModule("/src/robos.ts")) as typeof robos;
  await robos.carregarBots();
  await relogio();
  assert.match(aberta(dev).job.pedido, /^Recado do bot Chefe\. Não é o usuário[\s\S]*compile tudo[\s\S]*foi interrompido/);
  await responder(dev, "compilado");
  await responder(chefe, "Vou esperar."); // o aviso de que o IGNIS fechou
  assert.match(aberta(chefe).job.pedido, /compilado/);
  await responder(chefe, "Pronto.");
  assert.equal(achar(dev).estado.emAndamento, undefined);
});

test("o que o usuário parou não fica guardado para voltar, nem o que foi passado à equipe", async () => {
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "faça");
  await responder(chefe, 'Passei.<delegar para="Dev">tarefa</delegar>');
  await robos.pararBot(chefe);
  await passar();
  assert.equal(achar(dev).estado.emAndamento, undefined);
  await responder(dev, "feito");
  await limpar(chefe);
});

test("Parar tudo para o que voltou sozinho, e nada mais retoma até religar", async () => {
  const [dev] = await equipe("Dev");
  await mandar(dev, "no meio");
  await falhar(dev, "Parado por você"); // o IGNIS fechando
  await relogio();
  aberta(dev); // retomada
  localStorage.setItem("ignis.vigia", JSON.stringify({ suspenso: true }));
  await robos.pararRetomados();
  await passar();
  assert.equal(robos.botOcupado(dev), false);
  assert.equal(achar(dev).estado.pausada, "parado");
  await mandar(dev, "outro");
  await falhar(dev, "sem conexão");
  await relogio(3_600_000);
  assert.equal(robos.botOcupado(dev), false, "suspenso: nada volta sozinho");
  localStorage.removeItem("ignis.vigia");
  await relogio(3_600_000);
  assert.match(aberta(dev).job.pedido, /^outro/);
  await responder(dev, "ok");
  await limpar(dev);
});

test("a pergunta do agente vira pendência, e só uma mensagem sua a responde", async () => {
  const [dev, outro] = await equipe("Dev", "Outro");
  await mandar(dev, "arrume");
  assert.match(aberta(dev).job.sistema, /<pergunta>/);
  await responder(dev, "Arrumei. <pergunta>Posso fazer o push?</pergunta>");
  assert.equal(achar(dev).estado.pergunta!.texto, "Posso fazer o push?");
  assert.equal(achar(dev).historico[0].texto, "Arrumei. Posso fazer o push?");
  await mandar(outro, "avise o Dev");
  await responder(outro, '<mensagem para="Dev">pode sim</mensagem>');
  assert.ok(achar(dev).estado.pergunta, "recado de bot não responde");
  await responder(dev, "Ok, anotado.");
  assert.ok(achar(dev).estado.pergunta);
  await mandar(dev, "pode");
  assert.equal(achar(dev).estado.pergunta, undefined);
  await responder(dev, "feito");
});

test("comando longo vira aviso, sem parar nada; o usuário manda parar e retomar", async () => {
  const [dev] = await equipe("Dev");
  await mandar(dev, "compile");
  await relogio(); // primeira volta
  sinais = { [dev]: { semAvanco: 0, comando: 31 * 60_000 } };
  await relogio(61_000);
  assert.equal(robos.botOcupado(dev), true);
  assert.equal(aberta(dev).job.pedido, "compile");
  sinais = {};
  await robos.retomarTravado(dev);
  await passar();
  assert.match(aberta(dev).job.pedido, /sem avançar/);
  await responder(dev, "ok");
});

test("o IGNIS fechou no meio: ao abrir, a mensagem volta para a fila parada", async () => {
  arquivos.set("velho/bot.md", robos.formatarBot({ ...robos.configNova("Velho"), pasta: "/projeto" }));
  arquivos.set("velho/estado.json", JSON.stringify({ emAndamento: { id: "m1", texto: "no meio", em: Date.now() }, fila: [{ id: "m2", texto: "esperando", em: 2 }] }));
  await robos.carregarBots();
  assert.deepEqual(fila("velho"), ["no meio", "esperando"]);
  assert.equal(achar("velho").estado.pausada, "fechou");
  assert.match(arquivos.get("velho/estado.json")!, /"pausada":"fechou"/);
  assert.equal(robos.botOcupado("velho"), false);
  await relogio();
  assert.match(aberta("velho").job.pedido, /^no meio[\s\S]*foi interrompido/);
  await responder("velho", "ok");
  await responder("velho", "ok");
});

test("a forma e a cor salvas no arquivo do bot voltam iguais", () => {
  for (const forma of ["nuvem", "quadrado-grafite", "lua", "triangulo"] as const) {
    const lido = robos.lerBot(robos.formatarBot({ ...robos.configNova("Salvo"), forma, cor: 4 }), "Salvo");
    assert.equal(lido.forma, forma);
    assert.equal(lido.cor, 4);
  }
});

test("a continuação da resposta do coordenador não gasta uma vaga no histórico", async () => {
  const [chefe, dev] = await equipe("Chefe", "Dev");
  await mandar(chefe, "faça");
  await responder(chefe, 'Já passei ao Dev.<delegar para="Dev">tarefa</delegar>');
  await responder(dev, "feito");
  await responder(chefe, "pronto");
  const historico = JSON.parse(arquivos.get(`${chefe}/historico.json`)!) as { gatilho: string }[];
  assert.deepEqual(historico.map((e) => e.gatilho), ["continuação", "manual"], "desde a 0.12.0 a resposta do coordenador grava duas trocas");
  const { cortarHistorico } = (await vite.ssrLoadModule("/src/historico.ts")) as typeof import("../src/historico");
  assert.deepEqual(cortarHistorico(historico, 1), historico, "a continuação conta junto com o pedido que a originou");
  const antigo = [...historico, { gatilho: "manual" }];
  assert.deepEqual(cortarHistorico(antigo, 1), historico, "quem sai é o pedido anterior, inteiro");
});
