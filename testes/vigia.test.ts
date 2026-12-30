// O que o vigia decide, com relógio de mentira: nada aqui roda bot nem gasta plano.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_CARTOES, avisosDoVigia, idDoAviso } from "../src/vigia/avisos.ts";
import { GASTO_ESTIMADO, LIMITE_DO_PLANO, pendencias } from "../src/vigia/pendencias.ts";
import { ANTIGA, NOME_DO_TETO, PADRAO, TETOS, conferir, falhou, type Sinal, type Tarefa } from "../src/vigia/regras.ts";

const MIN = 60_000;
const tarefa = (id: string, extra: Partial<Tarefa> = {}): Tarefa => ({ id, raiz: id, bot: id, texto: id, estado: "trabalhando", mudou: 0, retomadas: 0, gasto: 0, ...extra });
const parado = (min: number, extra: Partial<Sinal> = {}): Sinal => ({ semAvanco: min * MIN, ...extra });

test("travado aos 10 minutos é parado e retomado; antes disso, não", () => {
  assert.deepEqual(conferir([tarefa("a")], { a: parado(9) }, MIN).acoes, []);
  const r = conferir([tarefa("a")], { a: parado(10) }, MIN);
  assert.deepEqual(r.acoes, [{ tipo: "retomar", tarefa: "a", parar: true }]);
  assert.deepEqual([r.tarefas[0].estado, r.tarefas[0].retomadas], ["trabalhando", 1]);
});

test("comando longo trabalhando não alarma aos 10 minutos e vira uma só pergunta aos 30", () => {
  assert.deepEqual(conferir([tarefa("a")], { a: parado(0, { comando: 10 * MIN }) }, MIN).acoes, []);
  const r = conferir([tarefa("a")], { a: parado(0, { comando: 30 * MIN }) }, MIN);
  assert.deepEqual(r.acoes, [{ tipo: "perguntar", tarefa: "a", motivo: "comando" }]);
  assert.deepEqual(conferir(r.tarefas, { a: parado(0, { comando: 31 * MIN }) }, 2 * MIN).acoes, []);
});

test("sem saber se avançou, pergunta e não para nada", () => {
  assert.deepEqual(conferir([tarefa("a")], { a: { semAvanco: null } }, MIN).acoes, [{ tipo: "perguntar", tarefa: "a", motivo: "sem-sinal" }]);
});

test("quem espera a equipe, o usuário ou a vez não é travado: só o membro volta", () => {
  const chefe = tarefa("chefe", { estado: "equipe" });
  const outras = [tarefa("v", { estado: "voce" }), tarefa("f", { estado: "fila" })];
  const r = conferir([chefe, tarefa("membro", { raiz: "chefe", origem: "chefe" }), ...outras], { chefe: parado(60), membro: parado(11), v: parado(60), f: parado(60) }, MIN);
  assert.deepEqual(r.acoes, [{ tipo: "retomar", tarefa: "membro", parar: true }]);
});

test("o que o usuário parou não volta, nem o que saiu dela", () => {
  const pai = tarefa("pai", { estado: "interrompida", parada: true });
  const filha = tarefa("filha", { estado: "interrompida", origem: "pai", raiz: "pai" });
  assert.deepEqual(conferir([pai, filha], {}, MIN).acoes, []);
});

test("no máximo três retomadas ao mesmo tempo, e nenhuma com o Parar tudo", () => {
  const cinco = ["a", "b", "c", "d", "e"].map((id) => tarefa(id, { estado: "interrompida" }));
  assert.equal(conferir(cinco, {}, MIN).acoes.length, 3);
  assert.equal(conferir(cinco, {}, MIN, PADRAO, true).acoes.length, 0);
});

test("filha de uma tarefa que você parou não volta sozinha: o vigia pergunta", () => {
  const pai = tarefa("pai", { estado: "interrompida", parada: true });
  const filha = tarefa("filha", { origem: "pai", raiz: "pai" });
  const r = conferir([pai, filha], { filha: parado(11) }, MIN);
  assert.deepEqual(r.acoes, [{ tipo: "perguntar", tarefa: "filha", motivo: "parada" }]);
  assert.deepEqual([r.tarefas[1].retomadas, r.tarefas[1].falhas], [0, undefined], "não gasta tentativa nem conta falha");
  assert.deepEqual(conferir(r.tarefas, { filha: parado(12) }, 2 * MIN).acoes, [], "pergunta uma vez só");
  // A própria execução marcada vale igual, mesmo sem o pai na lista.
  const marcada = tarefa("sozinha", { parada: true });
  assert.deepEqual(conferir([marcada], { sozinha: parado(11) }, MIN).acoes, [{ tipo: "perguntar", tarefa: "sozinha", motivo: "parada" }]);
});

test("no teto a tarefa para, e o vigia diz qual teto foi", () => {
  const caso = (t: Tarefa, jaFeito?: Map<string, { execucoes: number; gasto: number }>) => {
    const r = conferir([t], { [t.id]: parado(11) }, MIN, PADRAO, false, jaFeito);
    assert.deepEqual(r.acoes, [{ tipo: "perguntar", tarefa: t.id, motivo: "teto" }], t.id);
    return r.tarefas[0].teto;
  };
  assert.equal(caso(tarefa("a", { retomadas: TETOS.retomadas })), "retomadas");
  assert.equal(caso(tarefa("b", { gasto: TETOS.gasto })), "gasto");
  assert.equal(caso(tarefa("c"), new Map([["c", { execucoes: TETOS.execucoes, gasto: 0 }]])), "execucoes");
});

test("o que a cadeia já gastou fora desta volta também conta no teto", () => {
  const t = tarefa("a", { raiz: "pedido", estado: "erro" });
  assert.deepEqual(conferir([t], {}, MIN).acoes, [{ tipo: "retomar", tarefa: "a", parar: false }]);
  const r = conferir([t], {}, MIN, PADRAO, false, new Map([["pedido", { execucoes: 0, gasto: TETOS.gasto }]]));
  assert.deepEqual(r.acoes, [{ tipo: "perguntar", tarefa: "a", motivo: "teto" }]);
  assert.equal(r.tarefas[0].teto, "gasto");
});

test("sem vaga agora, a travada espera a vez em vez de virar desistida sem tentativa", () => {
  const ids = ["a", "b", "c", "d", "e"];
  const sinais = Object.fromEntries(ids.map((id, i) => [id, parado(11 + i)]));
  let atual = ids.map((id) => tarefa(id));
  for (let volta = 1; volta <= 12; volta++) atual = conferir(atual, sinais, volta * MIN).tarefas;
  assert.deepEqual(atual.filter((t) => t.retomadas === 0).map((t) => t.id), [], "todas chegaram a ser tentadas");
  assert.ok(atual.every((t) => (t.falhas?.total ?? 0) <= t.retomadas), "falha só conta quando houve tentativa");
  const sem = atual.filter((t) => t.estado === "desistida" && (t.falhas?.iguais ?? 0) < 3);
  assert.deepEqual(sem.map((t) => t.id), [], "nenhuma é dada como desistida sem as tentativas dela");
});

test("quem o vigia já retomou ocupa a vaga também nas voltas seguintes", () => {
  const retomadas = ["x", "y", "z"].map((id) => tarefa(id, { peloVigia: true }));
  assert.deepEqual(conferir([...retomadas, tarefa("w", { estado: "interrompida" })], {}, MIN).acoes, []);
});

test("interrompida há mais de 24 horas só volta com o usuário confirmando", () => {
  const velha = tarefa("a", { estado: "interrompida" });
  assert.deepEqual(conferir([velha], {}, ANTIGA).acoes, [{ tipo: "perguntar", tarefa: "a", motivo: "antiga" }]);
  assert.equal(conferir([{ ...velha, confirmada: true }], {}, ANTIGA).acoes[0].tipo, "retomar");
});

test("na terceira falha igual só aquela é abandonada; desligado, vai até o teto", () => {
  let t = tarefa("a");
  for (let i = 1; i <= 3; i++) t = falhou(t, `erro ${i}`, i, true);
  assert.equal(t.estado, "desistida", "o número no texto não faz o erro ser outro");
  const r = conferir([t, tarefa("b", { estado: "erro" })], {}, MIN);
  assert.deepEqual(r.acoes.map((a) => [a.tipo, a.tarefa]), [["perguntar", "a"], ["retomar", "b"]]);
  let s = tarefa("c", { retomadas: 3 });
  for (let i = 1; i <= 4; i++) s = falhou(s, "erro", i, false);
  assert.deepEqual(conferir([s], {}, MIN, { ...PADRAO, desistir: false }).acoes, [{ tipo: "perguntar", tarefa: "c", motivo: "teto" }]);
});

test("com uma pergunta sua em aberto, a mesma tarefa não é encerrada nem perguntada de novo", () => {
  // No teto, a execução continua de pé esperando a sua resposta; o relógio segue correndo.
  const noTeto = conferir([tarefa("a", { retomadas: 3 })], { a: parado(20) }, MIN);
  assert.deepEqual(noTeto.acoes, [{ tipo: "perguntar", tarefa: "a", motivo: "teto" }]);
  const esperando = noTeto.tarefas[0];
  assert.equal(esperando.perguntou, "teto");

  for (const minuto of [2, 20, 60]) {
    const depois = conferir([esperando], { a: parado(20 + minuto) }, minuto * MIN);
    assert.deepEqual(depois.acoes, [], `${minuto} min depois, nada de novo é decidido por cima da pergunta`);
    assert.deepEqual([depois.tarefas[0].estado, depois.tarefas[0].perguntou], [esperando.estado, "teto"]);
    assert.deepEqual(depois.tarefas[0].falhas, esperando.falhas, "a espera pela sua resposta não soma falha nova");
  }
});

test("os tetos somam a equipe toda do mesmo pedido", () => {
  const caro = tarefa("a", { estado: "concluida", gasto: 10 });
  const membro = tarefa("b", { raiz: "a", origem: "a", estado: "erro" });
  assert.deepEqual(conferir([caro, membro], {}, MIN).acoes, [{ tipo: "perguntar", tarefa: "b", motivo: "teto" }]);
});

test("sem internet volta sozinha, mas cada tentativa conta e no teto ela para", () => {
  const SEM_REDE = "getaddrinfo ENOTFOUND api.anthropic.com";
  let rede = falhou(tarefa("a"), SEM_REDE, MIN, true);
  assert.deepEqual([rede.estado, rede.falhas!.iguais, rede.falhas!.total], ["interrompida", 0, 1]);
  assert.deepEqual(conferir([rede], {}, 2 * MIN).acoes, [{ tipo: "retomar", tarefa: "a", parar: false }]);
  for (let n = 2; n <= 6; n++) rede = falhou({ ...rede, falhas: rede.falhas }, SEM_REDE, n * MIN, true);
  assert.deepEqual([rede.estado, rede.falhas!.total], ["desistida", 6]);
  assert.deepEqual(conferir([rede], {}, 7 * MIN).acoes, [{ tipo: "perguntar", tarefa: "a", motivo: "desistida" }]);
});

test("no limite do plano, para e espera você", () => {
  const plano = falhou(tarefa("a"), "API Error: 429 You have hit your usage limit", MIN, true);
  assert.deepEqual([plano.estado, plano.falhas, plano.retomadas], ["voce", undefined, 0]);
  assert.deepEqual(conferir([plano], {}, 2 * MIN).acoes, [], "não insiste em laço nem troca de conta sozinho");
});

test("pendência é o que parou e precisa de alguém, não o que só espera a vez", () => {
  const item = (id: string, extra = {}) => ({ id, texto: id, em: 1, ...extra });
  const bot = (id: string, estado: object, inativo = false) => ({ id, nome: id, inativo, estado });
  const lista = pendencias([
    bot("anda", { fila: [item("a")] }),
    bot("parou", { pausada: "parado", fila: [item("b")] }),
    bot("retido", { fila: [item("c", { retida: true })] }),
    bot("fora", { fila: [item("d")] }, true),
  ]);
  assert.deepEqual(lista.map((p) => [p.item.id, p.rotulo, p.podeRetomar]), [["b", "Parada por você", true], ["c", "Recado retido pelo limite", true], ["d", "Agente inativo neste computador", false]]);
});

test("cada pendência diz pedido, feito, falta e responsável", () => {
  const bot = (id: string, estado: object, rodando?: object) => ({ id, nome: id, inativo: false, estado, rodando });
  const lista = pendencias([
    bot("errou", { pausada: "erro", fila: [{ id: "a", texto: "compilar", em: 1, interrompida: true, falhas: { erro: "build quebrou", iguais: 1, total: 1, em: 1 } }] }),
    bot("plano", { pausada: "plano", fila: [{ id: "b", texto: "revisar", em: 2, de: { id: "chefe", nome: "Chefe" } }] }),
    bot("travou", {}, { desde: 3, pedido: "compilar", retomadas: 1, passo: "Bash: npm run build" }),
    bot("longo", {}, { desde: 4, pedido: "rodar", aviso: "comando", passo: "Bash: npm test" }),
  ]);
  assert.deepEqual(lista.map((p) => [p.item.texto, p.rotulo, p.feito, p.falta]), [
    ["compilar", "Travada, retomando", "Último passo: Bash: npm run build.", "Terminar. Retomada 1 de 3."],
    ["rodar", "No mesmo comando há muito tempo", "Último passo: Bash: npm test.", "Sua decisão: está no mesmo comando há 1 min."],
    ["compilar", "Terminou com erro", "Parou em: build quebrou.", "Terminar. Clique em Retomar."],
    ["revisar", "Limite do plano", "Nada registrado ainda.", LIMITE_DO_PLANO],
  ]);
  assert.deepEqual(lista.map((p) => p.responsavel).slice(2), ["errou · pedido por você", "plano · pedido por Chefe"]);
  assert.deepEqual(pendencias([bot("anda", {}, { desde: 5, pedido: "x" })]), [], "execução normal não é pendência");
});

test("cada pendência que pede ação vira cartão com frase e botões; o que você fecha não volta", () => {
  const bot = (id: string, estado: object, rodando?: object) => ({ id, nome: id, inativo: false, estado, rodando });
  const agora = 100 * MIN;
  const lista = pendencias([
    bot("Dev", {}, { desde: 1, pedido: "compilar", travada: true, semAvanco: 10 * MIN }),
    bot("Rev", {}, { desde: 2, pedido: "revisar", retomadas: 1 }),
    bot("QA", {}, { desde: 3, pedido: "testar", aviso: "comando", comando: 30 * MIN }),
    bot("Doc", { pergunta: { texto: "posso apagar?", em: 4 } }),
    bot("Velho", { pausada: "fechou", fila: [{ id: "v", texto: "antigo", em: agora - ANTIGA }] }),
    bot("Novo", { pausada: "fechou", fila: [{ id: "n", texto: "recente", em: agora - MIN }] }),
    bot("Parado", { pausada: "parado", fila: [{ id: "p", texto: "parado", em: 5 }] }),
  ]);
  const avisos = avisosDoVigia(lista, agora);
  assert.deepEqual(avisos.map((a) => [a.titulo, a.texto, a.acoes]), [
    ["Dev", "Travou: 10 min sem avançar.", ["parar-e-retomar", "parar", "parar-tudo"]],
    ["Rev", "Travou. Retomei de onde parou.", ["parar", "parar-tudo"]],
    ["QA", "Está no mesmo comando há 30 min. Está certo?", ["esperar", "parar", "parar-e-retomar"]],
    ["Doc", "Precisa de você: posso apagar?", ["responder"]],
    // Dois cartões do mesmo bot ficariam iguais: o começo da tarefa diz qual é qual.
    ["Velho", "Interrompida: antigo", ["retomar", "descartar"]],
  ]);
  // Mais do que cabe na pilha: os outros viram "e mais N nas pendências".
  assert.equal(MAX_CARTOES, 3);
  assert.equal(avisos.length - MAX_CARTOES, 2);
  // Fechar um cartão tira só o cartão: a tarefa continua na lista de pendências.
  const fechados = new Set([idDoAviso(lista[0])]);
  assert.deepEqual(
    avisosDoVigia(lista, agora, fechados).map((a) => a.id),
    avisos.slice(1).map((a) => a.id),
  );
  assert.equal(pendencias([bot("Dev", {}, { desde: 1, pedido: "compilar", travada: true, semAvanco: 10 * MIN })]).length, 1);
});

test("teto, falhas iguais e sem sinal têm cartão; esperar a vez ou a sua decisão de parar, não", () => {
  const bot = (id: string, estado: object, rodando?: object) => ({ id, nome: id, inativo: false, estado, rodando });
  const lista = pendencias([
    bot("Plano", { pausada: "plano", fila: [{ id: "t", texto: "escrever", em: 1 }] }),
    bot("Cego", {}, { desde: 2, pedido: "subir", aviso: "sem-sinal" }),
    bot("Teimoso", { fila: [{ id: "f", texto: "tentar", em: 3, falhas: { erro: "quebrou", iguais: 3, total: 3, em: 3 } }] }),
  ]);
  assert.deepEqual(avisosDoVigia(lista, 10 * MIN).map((a) => [a.texto, a.acoes]), [
    ["Não consigo saber se ele avançou.", ["esperar", "parar", "parar-e-retomar"]],
    // No cartão cabe só o recado curto; o texto todo fica no "Falta" das pendências.
    ["Limite do plano: a fila parou.", ["enviar-agora"]],
    ["Parei de tentar: falhou 3 vezes do mesmo jeito.", ["ver"]],
  ]);
});

test("o cartão do teto diz qual foi, e o da filha parada não oferece retomar sozinho", () => {
  const bot = (id: string, estado: object, rodando?: object) => ({ id, nome: id, inativo: false, estado, rodando });
  const lista = pendencias([
    bot("Caro", {}, { desde: 1, pedido: "subir", aviso: "teto", teto: "gasto" }),
    bot("Filha", {}, { desde: 2, pedido: "testar", aviso: "parada" }),
  ]);
  assert.equal(lista[0].falta, `Sua decisão: cheguei ao limite ${NOME_DO_TETO.gasto}. ${GASTO_ESTIMADO}`, "o teto de gasto diz que o valor é estimativa");
  assert.deepEqual(avisosDoVigia(lista, 10 * MIN).map((a) => [a.titulo, a.texto, a.acoes]), [
    // Os mesmos nomes da lista de pendências: o cartão não chama de outra coisa o que faz o mesmo.
    ["Caro", `Cheguei ao limite ${NOME_DO_TETO.gasto}.`, ["parar-e-retomar", "parar"]],
    ["Filha", "Saiu de uma tarefa que você parou e travou. Não retomo sozinho.", ["parar", "retomar"]],
  ]);
  // Sem o vigia dizer qual, a retomada continua sendo o teto da execução de agora.
  const semTeto = pendencias([bot("Outro", {}, { desde: 1, pedido: "x", aviso: "teto" })]);
  assert.equal(semTeto[0].teto, NOME_DO_TETO.retomadas);
});

test("desligado ou sem tarefas, não faz nada", () => {
  assert.deepEqual(conferir([tarefa("a", { estado: "erro" })], {}, MIN, { ...PADRAO, ligado: false }).acoes, []);
  assert.deepEqual(conferir([], {}, MIN).acoes, []);
});
