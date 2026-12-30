// As regras das contas do Claude, sem tela e sem Rust: qual conta vale para quem.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./ambiente.ts";
import {
  PRINCIPAL,
  SO_A_PRINCIPAL,
  contaDoBot,
  contaFixa,
  dicaDoContinuar,
  emUso,
  emailValido,
  itensDeConta,
  nomeDaConta,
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
