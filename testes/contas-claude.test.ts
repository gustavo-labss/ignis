// As regras das contas do Claude, sem tela e sem Rust: qual conta vale para quem.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./ambiente.ts";
import {
  PRINCIPAL,
  SO_A_PRINCIPAL,
  avisoDoQuePassaNaFrente,
  contaDoBot,
  contaFixa,
  dicaDoContinuar,
  emUso,
  emailValido,
  itensDeConta,
  nomeComSituacao,
  nomeDaConta,
  notaDaContaDoBot,
  proximaConta,
  trocaDoContinuar,
  varias,
  type Conta,
  type Contas,
} from "../src/contasClaude.ts";

const conta = (id: string, email = "", plano = ""): Conta => ({ id, email, plano, conectada: true });
const duas = (extra: Partial<Contas> = {}): Contas => ({
  emUso: PRINCIPAL,
  contas: [conta(PRINCIPAL, "primeira@exemplo.com", "Max"), conta("c2", "segunda@exemplo.com", "Pro")],
  bots: {},
  ...extra,
});

test("a conta em uso cai na principal quando o id não existe mais", () => {
  assert.equal(emUso(duas()).id, PRINCIPAL);
  assert.equal(emUso(duas({ emUso: "c2" })).id, "c2");
  assert.equal(emUso(duas({ emUso: "apagada" })).id, PRINCIPAL);
  // Sem nenhuma conta na lista, ainda há o que mostrar.
  assert.equal(emUso({ emUso: "x", contas: [], bots: {} }).id, PRINCIPAL);
  assert.equal(emUso(SO_A_PRINCIPAL).id, PRINCIPAL);
});

test("o bot usa a conta fixada nele, e volta à em uso quando ela some", () => {
  const c = duas({ emUso: "c2", bots: { b1: PRINCIPAL, b2: "apagada" } });
  assert.equal(contaFixa(c, "b1"), PRINCIPAL);
  assert.equal(contaDoBot(c, "b1").id, PRINCIPAL);
  // Fixada numa conta que foi removida: vale a que está em uso, e a tela não mostra mais a fixa.
  assert.equal(contaFixa(c, "b2"), "");
  assert.equal(contaDoBot(c, "b2").id, "c2");
  // Sem escolha nenhuma: a que estiver em uso.
  assert.equal(contaFixa(c, "b3"), "");
  assert.equal(contaDoBot(c, "b3").id, "c2");
});

test("as escolhas de conta só aparecem com mais de uma", () => {
  assert.equal(varias(SO_A_PRINCIPAL), false);
  assert.equal(varias(duas()), true);
});

test("o nome na tela é o email, e sem ele dá para saber qual é", () => {
  assert.equal(nomeDaConta(conta(PRINCIPAL, "eu@exemplo.com")), "eu@exemplo.com");
  assert.equal(nomeDaConta(conta(PRINCIPAL)), "Conta principal");
  assert.equal(nomeDaConta(conta("c2")), "Conta sem login");
  assert.equal(nomeDaConta(null), "Conta sem login");
});

test("a conta oferecida quando o plano acaba é a seguinte, dando a volta", () => {
  assert.equal(proximaConta(duas(), PRINCIPAL)?.id, "c2");
  assert.equal(proximaConta(duas(), "c2")?.id, PRINCIPAL);
  // Uma conta só: não há o que oferecer.
  assert.equal(proximaConta(SO_A_PRINCIPAL, PRINCIPAL), null);
  // Conta que já não existe: oferece a primeira seguinte.
  assert.equal(proximaConta(duas(), "apagada")?.id, "c2");
  // Sem conta nenhuma na lista: não dá erro, só não há o que oferecer.
  assert.equal(proximaConta({ emUso: PRINCIPAL, contas: [], bots: {} }, PRINCIPAL), null);
});

test("a conta oferecida nunca é uma que está sem login", () => {
  const fora = (id: string): Conta => ({ id, email: `${id}@exemplo.com`, plano: "Pro", conectada: false });
  const naoConferida = (id: string): Conta => ({ id, email: "", plano: "", conectada: null });
  const lista = (...contas: Conta[]): Contas => ({ emUso: PRINCIPAL, contas, bots: {} });
  // A seguinte está desconectada: pula ela e oferece a de depois.
  assert.equal(proximaConta(lista(conta(PRINCIPAL), fora("c2"), conta("c3")), PRINCIPAL)?.id, "c3");
  // Pulando a desconectada, a volta na lista chega na anterior.
  assert.equal(proximaConta(lista(conta(PRINCIPAL), conta("c2"), fora("c3")), "c2")?.id, PRINCIPAL);
  // Todas as outras estão fora: não há o que oferecer.
  assert.equal(proximaConta(lista(conta(PRINCIPAL), fora("c2"), fora("c3")), PRINCIPAL), null);
  // Login ainda não conferido nesta sessão: a conta vale, porque não se sabe que está fora.
  assert.equal(proximaConta(lista(conta(PRINCIPAL), naoConferida("c2")), PRINCIPAL)?.id, "c2");
  // Com a única outra fora, a conta que acabou não é oferecida de volta a si mesma.
  assert.equal(proximaConta(lista(fora(PRINCIPAL), conta("c2")), "c2"), null);
});

// A mesma regra do lado do Rust (`contas/mod.rs`), que é a pedida pela Segurança: o endereço
// vai para a linha de comando do Claude Code, então nada de sinal que o terminal leia como outra coisa.
test("o email do login é opcional, mas quando vem precisa ser um email", () => {
  for (const bom of ["", "  ", "pessoa@exemplo.com", "nome.sobrenome+teste@empresa.com.br", "pessoa@intranet"])
    assert.equal(emailValido(bom), true, bom);
  for (const ruim of [
    "pessoa",
    "pessoa@",
    "@exemplo.com",
    "a b@exemplo.com",
    "a&b@exemplo.com",
    "a%b@exemplo.com",
    "-pessoa@exemplo.com",
    "pessoa@exemplo+1.com",
    "a@b@c.com",
    "pessoa@exemplo.com;rm -rf /",
    `${"a".repeat(260)}@exemplo.com`,
  ])
    assert.equal(emailValido(ruim), false, ruim);
});

test("a conta sem login é chamada de desconectada onde ela é só uma opção", () => {
  const fora: Conta = { id: "c2", email: "segunda@exemplo.com", plano: "Pro", conectada: false };
  assert.equal(nomeComSituacao(fora), "segunda@exemplo.com (desconectada)");
  // Conectada, ou ainda não conferida, é só o nome: aviso à toa só assusta.
  assert.equal(nomeComSituacao(conta("c2", "segunda@exemplo.com")), "segunda@exemplo.com");
  assert.equal(nomeComSituacao({ ...fora, conectada: null }), "segunda@exemplo.com");
  // E no seletor do bot vale o mesmo: escolher ali é escolher onde o bot vai rodar.
  assert.deepEqual(itensDeConta({ ...duas(), contas: [conta(PRINCIPAL, "primeira@exemplo.com"), fora] })[2], {
    id: "c2",
    nome: "segunda@exemplo.com (desconectada)",
  });
});

test("o bot preso a uma conta sem login avisa onde a conta é escolhida", () => {
  const fora: Conta = { id: "c2", email: "segunda@exemplo.com", plano: "Pro", conectada: false };
  const c: Contas = { ...duas(), contas: [conta(PRINCIPAL, "primeira@exemplo.com"), fora], bots: { preso: "c2", outro: PRINCIPAL } };
  assert.match(notaDaContaDoBot(c, "preso"), /Esta conta está sem login\. Entre de novo em Configurações > Contas do Claude\.$/);
  assert.equal(notaDaContaDoBot(c, "outro"), "Ele sempre roda nesta conta, mesmo que você esteja usando outra.");
  // Sem conta fixa, quem manda é a conta em uso, e o aviso dela é o da tela de contas.
  assert.equal(notaDaContaDoBot(c, "solto"), "Ele roda na conta que estiver em uso no IGNIS.");
});

test("o aviso do que passa na frente só aparece na principal, e diz onde mexer", () => {
  const comChave = (extra: Partial<Contas>): Contas => ({ ...duas(), avisos: ["apiKeyHelper"], ...extra });
  // Numa conta criada aqui o IGNIS fixa tudo no --settings: nada do computador passa na frente.
  assert.deepEqual(avisoDoQuePassaNaFrente(comChave({ emUso: "c2" })), []);
  // Sem nada atrapalhando, nem na principal há o que avisar.
  assert.deepEqual(avisoDoQuePassaNaFrente(duas()), []);

  const doArquivo = avisoDoQuePassaNaFrente(comChave({}));
  assert.equal(doArquivo.length, 3);
  assert.match(doArquivo[0] ?? "", /^Atenção: a conta escolhida aqui não está sendo usada\./);
  assert.match(doArquivo[1] ?? "", /abra o arquivo ~\/\.claude\/settings\.json, apague apiKeyHelper e salve\./);
  assert.equal(doArquivo[2], "Se foi você que configurou assim de propósito, pode deixar como está.");

  // O que vem do ambiente não se resolve no arquivo: o caminho é outro, e precisa estar escrito.
  const doAmbiente = avisoDoQuePassaNaFrente(comChave({ avisos: [], avisosDoAmbiente: ["ANTHROPIC_API_KEY"] }));
  assert.match(doAmbiente[1] ?? "", /^ANTHROPIC_API_KEY vem do ambiente em que o IGNIS abriu/);
  assert.doesNotMatch(doAmbiente[1] ?? "", /settings\.json/);
  // Com os dois, as duas saídas aparecem.
  const osDois = avisoDoQuePassaNaFrente(comChave({ avisosDoAmbiente: ["ANTHROPIC_API_KEY"] }));
  assert.match(osDois[1] ?? "", /settings\.json.*ANTHROPIC_API_KEY vem do ambiente/s);
  // Mais de um nome do ambiente: o verbo vai para o plural.
  const varios = avisoDoQuePassaNaFrente(comChave({ avisos: [], avisosDoAmbiente: ["ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL"] }));
  assert.match(varios[1] ?? "", /^ANTHROPIC_API_KEY, ANTHROPIC_BASE_URL vêm do ambiente em que o IGNIS abriu/);
});

test("o seletor de conta do bot começa pela opção de seguir a conta em uso", () => {
  const itens = itensDeConta(duas());
  assert.deepEqual(itens, [
    { id: "", nome: "A que estiver em uso" },
    { id: PRINCIPAL, nome: "primeira@exemplo.com" },
    { id: "c2", nome: "segunda@exemplo.com" },
  ]);
  // Sem login conferido, ainda dá para saber qual conta é cada uma.
  assert.deepEqual(itensDeConta(SO_A_PRINCIPAL), [
    { id: "", nome: "A que estiver em uso" },
    { id: PRINCIPAL, nome: "Conta principal" },
  ]);
});

test('"Continuar com" troca a conta do bot preso e a conta em uso do bot solto', () => {
  const c = duas({ emUso: PRINCIPAL, bots: { preso: PRINCIPAL } });
  // Bot preso: trocar a conta em uso não teria efeito nele, e ainda levaria os outros junto.
  assert.equal(trocaDoContinuar(c, "preso"), "bot");
  // Bot sem conta fixa: a conta dele é a que estiver em uso.
  assert.equal(trocaDoContinuar(c, "solto"), "emUso");
  // Conta fixada que foi removida não prende mais o bot.
  assert.equal(trocaDoContinuar(duas({ bots: { b: "apagada" } }), "b"), "emUso");

  const outra = conta("c2", "segunda@exemplo.com");
  assert.equal(dicaDoContinuar(c, "preso", outra), "Continuar com segunda@exemplo.com");
  assert.equal(
    dicaDoContinuar(c, "solto", outra),
    "Continuar com segunda@exemplo.com. Os outros bots sem conta fixa também passam a usar esta.",
  );
});
