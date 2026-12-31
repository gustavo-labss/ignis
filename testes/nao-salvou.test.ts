// Trava Q1 da revisão do QA: o disco recusou o que foi escrito e o texto não pode se perder.
// A tela sai (trocar de anotação, abrir a daily) e o que não foi gravado fica guardado fora dela,
// um por arquivo: volta à tela, é tentado de novo ao fechar e, se ainda assim não der, quem fecha
// vê o motivo. O sucesso de um arquivo não apaga a falha de outro, e nada entra por cima de uma
// versão mais nova — nem da que veio da conta.
// O Rust é de mentira: nada toca no disco, na nuvem nem na conta de verdade.
import assert from "node:assert/strict";
import { test } from "node:test";
import { comApp, ESTADO } from "./appFalso.ts";

const DIA = "2026-01-05";
const SEM_ESPACO = "No space left on device (os error 28)";
const NO_DISCO = `# Daily ${DIA}\n\n## Ontem\n`;
const ESCRITO = `# Daily ${DIA}\n\n## Hoje\n\nfalei com o cliente\n`;

type Modulos = {
  s: typeof import("../src/sincronia");
  g: typeof import("../src/gravarTexto");
  p: typeof import("../src/pendencias");
};

/** O IGNIS com um disco que pode ficar cheio e uma conta que pode não existir. */
async function comDisco(opcoes: { conta?: boolean } = {}) {
  const disco = new Map<string, string>([[`daily/${DIA}.md`, NO_DISCO]]);
  const notas = new Map<string, string>();
  const estado = { cheio: true };
  const { carregar, fim } = await comApp((c, args) => {
    if (c === "conta_estado") return opcoes.conta === false ? { ...ESTADO, conta: null } : ESTADO;
    if (c === "sync_pendente") return false;
    if (c === "board_write") {
      if (estado.cheio) throw new Error(SEM_ESPACO);
      disco.set(String(args.name), String(args.content));
      return null;
    }
    if (c === "note_save") {
      if (estado.cheio && args.id === "a") throw new Error(SEM_ESPACO);
      notas.set(String(args.id), String(args.text));
      return null;
    }
    return null;
  });
  const mods: Modulos = {
    s: await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts"),
    g: await carregar<typeof import("../src/gravarTexto")>("/src/gravarTexto.ts"),
    p: await carregar<typeof import("../src/pendencias")>("/src/pendencias.ts"),
  };
  await mods.s.lerConta();
  return { ...mods, disco, notas, estado, fim };
}

test("(a) a daily que o disco recusou não sai junto com a tela e volta quando ela volta", async () => {
  const { s, g, p, disco, estado, fim } = await comDisco();
  try {
    const chave = g.arquivoDoDia(DIA);
    // A tela abriu e leu o dia do disco; depois a pessoa escreveu e o disco recusou.
    p.doDisco(chave, disco.get(chave) ?? "");
    const motivo = await g.gravarDia(DIA, ESCRITO);
    assert.match(String(motivo), /^Não consegui salvar a daily de .+:/, `${motivo}`);

    // A tela saiu: abrir uma anotação desmonta a daily e ela deixa de participar do fechamento.
    assert.equal(p.quantasFaltam(), 1, "o que não foi gravado tinha de ficar guardado fora da tela");

    // Voltando à daily, a leitura do disco traz de volta o que não foi salvo, não o que está no arquivo.
    assert.equal(p.doDisco(chave, disco.get(chave) ?? ""), ESCRITO, "o texto não voltou à tela");

    // Fechar agora: ele é tentado de novo e, com o disco ainda cheio, o motivo aparece.
    assert.equal(await s.antesDeFechar(), "disco", "fechar seguiu como se estivesse tudo salvo");
    assert.deepEqual(s.oQueNaoGravou(), [motivo], "a janela de fechar não tem o motivo deste arquivo");
    assert.equal(disco.get(chave), NO_DISCO, "o disco cheio não podia ter recebido nada");

    // Liberou espaço e mandou fechar de novo: o que ficou esperando vai agora.
    estado.cheio = false;
    assert.equal(await s.antesDeFechar(), "fechar");
    assert.equal(disco.get(chave), ESCRITO, "fechar não gravou o que estava esperando");
    assert.equal(p.quantasFaltam(), 0);
  } finally {
    await fim();
  }
});

test("(a) sem conta é igual: o texto fica guardado e fechar avisa", async () => {
  const { s, g, p, disco, estado, fim } = await comDisco({ conta: false });
  try {
    const chave = g.arquivoDoDia(DIA);
    p.doDisco(chave, disco.get(chave) ?? "");
    const motivo = await g.gravarDia(DIA, ESCRITO);

    assert.equal(await s.antesDeFechar(), "disco", "sem conta, fechar também não pode perder o texto");
    assert.deepEqual(s.oQueNaoGravou(), [motivo]);

    estado.cheio = false;
    assert.equal(await s.antesDeFechar(), "fechar");
    assert.equal(disco.get(chave), ESCRITO);
  } finally {
    await fim();
  }
});

test("(b) salvar a anotação B não apaga a falha da anotação A", async () => {
  const { s, g, p, notas, fim } = await comDisco();
  try {
    p.doDisco(g.arquivoDaNota("a"), "Ligar para o cliente");
    p.doDisco(g.arquivoDaNota("b"), "Comprar pão");

    const motivoA = await g.gravarNota("a", "Ligar para o cliente\nàs 15h");
    assert.match(String(motivoA), /^Não consegui salvar a anotação "Ligar para o cliente":/, `${motivoA}`);
    // Enquanto A espera, a pessoa escreve na B — e essa grava.
    assert.equal(await g.gravarNota("b", "Comprar pão\ne leite"), null);
    assert.equal(notas.get("b"), "Comprar pão\ne leite");

    assert.equal(p.quantasFaltam(), 1, "o sucesso da B não podia apagar a falha da A");
    assert.equal(p.oQueFaltou(g.arquivoDaNota("a"))?.texto, "Ligar para o cliente\nàs 15h");
    assert.equal(p.doDisco(g.arquivoDaNota("a"), "Ligar para o cliente"), "Ligar para o cliente\nàs 15h", "a A não voltou à tela");

    assert.equal(await s.antesDeFechar(), "disco");
    assert.deepEqual(s.oQueNaoGravou(), [motivoA], "a janela de fechar tem de dizer qual anotação ficou");
  } finally {
    await fim();
  }
});

test("(b) sem conta, a falha de uma anotação também segura o fechar", async () => {
  const { s, g, p, fim } = await comDisco({ conta: false });
  try {
    p.doDisco(g.arquivoDaNota("a"), "Ligar para o cliente");
    const motivoA = await g.gravarNota("a", "Ligar para o cliente\nàs 15h");
    assert.equal(await g.gravarNota("b", "Comprar pão"), null);

    assert.equal(p.quantasFaltam(), 1);
    assert.equal(await s.antesDeFechar(), "disco");
    assert.deepEqual(s.oQueNaoGravou(), [motivoA]);
  } finally {
    await fim();
  }
});

test("o que veio da conta é mais novo: a tentativa que esperava não entra por cima", async () => {
  const { s, g, p, disco, estado, fim } = await comDisco();
  try {
    const chave = g.arquivoDoDia(DIA);
    p.doDisco(chave, disco.get(chave) ?? "");
    await g.gravarDia(DIA, ESCRITO);
    assert.equal(p.quantasFaltam(), 1);

    // A sincronização gravou aqui o que o outro computador escreveu, e a tela releu.
    const daConta = `# Daily ${DIA}\n\n## Hoje\n\nversão do outro computador\n`;
    disco.set(chave, daConta);
    assert.equal(p.doDisco(chave, daConta), daConta, "a tela tinha de mostrar o que a conta trouxe");
    assert.equal(p.quantasFaltam(), 0, "o que esperava tinha de ser descartado");

    // Mesmo com o disco liberado, nada vai por cima do que veio da conta.
    estado.cheio = false;
    assert.equal(await s.antesDeFechar(), "fechar");
    assert.equal(disco.get(chave), daConta, "a tentativa antiga passou por cima da versão da conta");
  } finally {
    await fim();
  }
});
