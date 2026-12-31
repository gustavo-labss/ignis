// O login no navegador é do app, não da seção: ele segue no Rust mesmo com "Contas do Claude"
// fechada. Por isso o andamento mora fora da tela — sair e voltar tem de encontrar o mesmo
// cartão, com o endereço que chegou enquanto ninguém olhava. E a tentativa que já foi cancelada
// não pode, ao terminar por baixo, apagar o cartão da que começou depois.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./ambiente.ts";
import {
  PRINCIPAL,
  acompanharContas,
  cancelarLogin,
  entradaAgora,
  entrarEAcompanhar,
  esquecerORecadoSolto,
  recadoSoltoAgora,
  type Conta,
  type Contas,
} from "../src/contasClaude.ts";

const NADA: Contas = { emUso: PRINCIPAL, contas: [{ id: PRINCIPAL, email: "eu@exemplo", plano: "Max", conectada: true }], bots: {} };

/** Quem está ouvindo cada evento do Rust, para o teste poder mandar um. */
const ouvintes = new Map<number, (e: { event: string; id: number; payload: unknown }) => void>();
const inscritos: { evento: string; handler: number }[] = [];
/** Os logins pedidos ao Rust que ainda não terminaram, na ordem. */
const entrando: { ok: (c: Conta) => void; falhar: (e: unknown) => void }[] = [];
let cancelamentos = 0;
let proximo = 1;

(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
  metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
  transformCallback: (cb: (e: { event: string; id: number; payload: unknown }) => void) => {
    const id = proximo++;
    ouvintes.set(id, cb);
    return id;
  },
  invoke: (comando: string, args: Record<string, unknown>) => {
    switch (comando) {
      case "plugin:event|listen":
        inscritos.push({ evento: String(args.event), handler: Number(args.handler) });
        return Promise.resolve(args.handler);
      case "plugin:event|unlisten":
        return Promise.resolve();
      case "contas_claude_listar":
        return Promise.resolve(NADA);
      case "contas_claude_entrar":
        return new Promise<Conta>((ok, falhar) => entrando.push({ ok, falhar }));
      case "contas_claude_cancelar":
        cancelamentos += 1;
        return Promise.resolve();
      default:
        return Promise.reject(new Error(`comando inesperado: ${comando}`));
    }
  },
};

/** Parar de ouvir passa por aqui antes de chegar ao Rust. */
(window as unknown as Record<string, unknown>).__TAURI_EVENT_PLUGIN_INTERNALS__ = {
  unregisterListener: (evento: string, id: number) => {
    const i = inscritos.findIndex((x) => x.evento === evento && x.handler === id);
    if (i >= 0) inscritos.splice(i, 1);
    ouvintes.delete(id);
    return Promise.resolve();
  },
};

/** Deixa passar o que já está resolvido, que é como as respostas do Rust chegam à tela. */
const passar = () => new Promise((r) => setTimeout(r, 0));

/** Manda um evento do Rust, como se ele tivesse acabado de acontecer. */
const avisar = (evento: string, payload: unknown) => {
  const achados = inscritos.filter((i) => i.evento === evento);
  assert.ok(achados.length > 0, `ninguém está ouvindo ${evento}`);
  for (const i of achados) ouvintes.get(i.handler)?.({ event: evento, id: i.handler, payload });
};

test("o login em andamento não se perde ao trocar de seção", async () => {
  // Quem acompanha o endereço é o app inteiro, desde que abre, e não a seção das contas.
  const parar = acompanharContas();
  await passar();
  assert.ok(
    inscritos.some((i) => i.evento === "contas-claude-endereco"),
    "o endereço do login é acompanhado fora da seção",
  );

  void entrarEAcompanhar("", "nova@exemplo");
  assert.equal(entradaAgora().conta, "", "o cartão do login aparece na conta nova");

  // A seção fecha (a pessoa foi ver os bots) e o endereço chega com ela fechada.
  avisar("contas-claude-endereco", "https://claude.ai/oauth/autorizar?x=1");
  await passar();

  // Voltando à seção, o cartão está onde estava, com o endereço pronto para abrir.
  assert.equal(entradaAgora().conta, "", "o login continua em andamento");
  assert.equal(entradaAgora().endereco, "https://claude.ai/oauth/autorizar?x=1", "o endereço que chegou ficou guardado");

  entrando.at(-1)!.ok({ id: "c2", email: "nova@exemplo", plano: "Pro", conectada: true });
  await passar();
  assert.equal(entradaAgora().conta, null, "o fim do login tira o cartão");
  assert.match(entradaAgora().recado, /^Pronto: nova@exemplo entrou\./);

  parar();
  await passar();
});

test("o login que foi cancelado não apaga o cartão do que começou depois", async () => {
  const antes = entrando.length;
  void entrarEAcompanhar("", "primeira@exemplo");
  assert.equal(entradaAgora().conta, "");

  await cancelarLogin();
  assert.equal(entradaAgora().conta, null, "cancelar tira o cartão na hora");
  assert.equal(cancelamentos, 1, "e o Rust encerra o que ficou aberto");

  // "Adicionar conta" logo em seguida, com a primeira ainda terminando por baixo.
  void entrarEAcompanhar("", "segunda@exemplo");
  assert.equal(entradaAgora().conta, "", "o segundo cartão está na tela");

  // Só agora o Rust responde à primeira tentativa, a que foi cancelada.
  entrando[antes]!.falhar("Cancelado por você.");
  await passar();

  assert.equal(entradaAgora().conta, "", "o cartão do segundo login continua na tela");
  assert.equal(entradaAgora().erro, "", "e nada do login cancelado aparece escrito");

  // O segundo termina normalmente.
  entrando.at(-1)!.ok({ id: "c3", email: "segunda@exemplo", plano: "Pro", conectada: true });
  await passar();
  assert.equal(entradaAgora().conta, null);
  assert.match(entradaAgora().recado, /^Pronto: segunda@exemplo entrou\./);
});

test("o endereço de um login antigo não entra num cartão que não existe", async () => {
  const parar = acompanharContas();
  await passar();
  avisar("contas-claude-endereco", "https://claude.ai/oauth/atrasado");
  await passar();
  assert.equal(entradaAgora().endereco, "", "sem login em andamento, o endereço é ignorado");
  parar();
  await passar();
});

// Cancelar não acaba na hora: o Rust ainda sai da conta no Claude Code, e até lá a vez do login
// continua tomada. A tela precisa dizer isso, senão clicar em "Adicionar conta" logo depois só
// traz "Já há um login em andamento".
test("cancelar deixa a tela encerrando até o login anterior acabar de verdade", async () => {
  const antes = entrando.length;
  void entrarEAcompanhar("", "presa@exemplo");
  assert.equal(entradaAgora().cancelando, false, "um login começando não é um login encerrando");

  await cancelarLogin();
  assert.equal(entradaAgora().conta, null, "o cartão sai na hora");
  assert.equal(entradaAgora().cancelando, true, "e a tela continua encerrando o login");

  // Só agora o Rust termina de sair da conta e devolve a vez do login.
  entrando[antes]!.falhar("Login cancelado.");
  await passar();
  assert.equal(entradaAgora().cancelando, false, "acabou de encerrar: dá para começar outro login");
  assert.equal(entradaAgora().erro, "", "e o cancelamento não deixa erro escrito na tela");
});

test("cancelar sem login em andamento não deixa a tela encerrando", async () => {
  await cancelarLogin();
  assert.equal(entradaAgora().cancelando, false);
});

test('"Entrar de novo" na conta em uso não manda escolher um botão que ela não tem', async () => {
  const parar = acompanharContas();
  await passar();

  // Entrar de novo na conta que o IGNIS já está usando: ela não tem "Usar" na linha.
  void entrarEAcompanhar(PRINCIPAL, "eu@exemplo");
  entrando.at(-1)!.ok({ id: PRINCIPAL, email: "eu@exemplo", plano: "Max", conectada: true });
  await passar();
  assert.equal(entradaAgora().recado, "Pronto: eu@exemplo entrou.");

  // Numa outra conta, o caminho para começar a usá-la continua escrito.
  void entrarEAcompanhar("", "outra@exemplo");
  entrando.at(-1)!.ok({ id: "c2", email: "outra@exemplo", plano: "Pro", conectada: true });
  await passar();
  assert.equal(entradaAgora().recado, 'Pronto: outra@exemplo entrou. Escolha "Usar" para o IGNIS passar a trabalhar com ela.');

  parar();
  await passar();
});

// Cancelar "Entrar de novo" depois de o navegador ter gravado outra conta: o Rust tira esse login
// e a conta fica "Desconectada". Quem cancelou não recebe resposta do comando — o aviso chega no
// mesmo recado que vai para todas as janelas, e fica guardado até a tela mostrar.
test("o login cancelado que deixou outra conta na pasta avisa na tela", async () => {
  const parar = acompanharContas();
  await passar();
  esquecerORecadoSolto();

  const antes = entrando.length;
  void entrarEAcompanhar("c2", "");
  await cancelarLogin();

  // O Rust tirou o login que sobrou, avisou todas as janelas e só então respondeu à tentativa.
  const aviso = "A conta b@exemplo estava com o login de x@exemplo no Claude Code. Tirei esse login: ela ficou desconectada, entre nela de novo.";
  avisar("contas-claude", { ...NADA, recado: aviso });
  entrando[antes]!.falhar(`Login cancelado. ${aviso}`);
  await passar();

  assert.equal(recadoSoltoAgora(), aviso, "o aviso do login tirado não chegou à tela");
  assert.equal(entradaAgora().erro, "", "o cancelamento em si não vira erro escrito");

  esquecerORecadoSolto();
  assert.equal(recadoSoltoAgora(), "", "o aviso não sai da tela quando a pessoa faz outra coisa");
  parar();
  await passar();
});

// "Entrar de novo" que termina noutra conta continua valendo: a linha é a mesma e os bots fixados
// nela passam a gastar na conta nova. O recado precisa dizer as duas.
test('"Entrar de novo" que termina noutra conta diz de quem a linha era', async () => {
  const parar = acompanharContas();
  await passar();

  void entrarEAcompanhar(PRINCIPAL, "");
  entrando.at(-1)!.ok({ id: PRINCIPAL, email: "outra@exemplo", plano: "Max", conectada: true });
  await passar();
  assert.equal(
    entradaAgora().recado,
    "Pronto: outra@exemplo entrou no lugar de eu@exemplo. Os bots fixados nessa conta passam a gastar em outra@exemplo.",
  );

  parar();
  await passar();
});
