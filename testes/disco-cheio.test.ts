// Prova da revisão do CTO e do QA (F8): o disco recusou o que o usuário escreveu e ele vai fechar o IGNIS.
// Fechar sem avisar perde o texto. O Rust é de mentira: nada toca no disco, na nuvem nem na conta de verdade.
import assert from "node:assert/strict";
import { test } from "node:test";
import { comApp, ESTADO, JUNTOU } from "./appFalso.ts";

const SEM_ESPACO = "Não consegui salvar a anotação: não há espaço no disco.";

test("o que o disco recusou aparece antes de fechar, com o motivo", async () => {
  const { carregar, fim } = await comApp((c) => (c === "conta_estado" ? ESTADO : c === "sync_pendente" ? false : null));
  try {
    const s = await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts");
    const { gravacaoDaTela } = await carregar<typeof import("../src/gravacaoDaTela")>("/src/gravacaoDaTela.ts");
    await s.lerConta();

    const barra: string[] = [];
    const tela = gravacaoDaTela((m) => barra.push(m));
    // Como em Anotacoes.tsx, Daily.tsx e Kanban.tsx: a gravação falhou e o recado foi para a barra de baixo.
    s.participar({ assunto: "notas", gravar: tela.aoFechar(() => {}) });
    tela.naoGravou(SEM_ESPACO);
    assert.deepEqual(barra, [SEM_ESPACO], "o usuário viu o recado na barra");

    assert.equal(await s.antesDeFechar(), "disco", "fechar não segue como se estivesse tudo salvo");
    assert.deepEqual(s.oQueNaoGravou(), [SEM_ESPACO], "a janela de fechar tem o motivo para mostrar");
  } finally {
    await fim();
  }
});

test("gravou de novo: fechar volta a ser o de sempre", async () => {
  const { carregar, fim } = await comApp((c) => (c === "conta_estado" ? ESTADO : c === "sync_pendente" ? false : null));
  try {
    const s = await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts");
    const { gravacaoDaTela } = await carregar<typeof import("../src/gravacaoDaTela")>("/src/gravacaoDaTela.ts");
    await s.lerConta();

    const tela = gravacaoDaTela(() => {});
    s.participar({ assunto: "notas", gravar: tela.aoFechar(() => {}) });
    tela.naoGravou(SEM_ESPACO);
    tela.gravou();
    assert.equal(await s.antesDeFechar(), "fechar");
    assert.deepEqual(s.oQueNaoGravou(), []);
  } finally {
    await fim();
  }
});

test("uma tela que não grava não impede as outras de gravarem", async () => {
  const { carregar, fim } = await comApp((c) => (c === "conta_estado" ? ESTADO : c === "sync_pendente" ? false : null));
  try {
    const s = await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts");
    const { gravacaoDaTela } = await carregar<typeof import("../src/gravacaoDaTela")>("/src/gravacaoDaTela.ts");
    await s.lerConta();

    let kanban = false;
    const notas = gravacaoDaTela(() => {});
    s.participar({ assunto: "notas", gravar: notas.aoFechar(() => {}) });
    notas.naoGravou(SEM_ESPACO);
    s.participar({ assunto: "kanban", gravar: () => void (kanban = true) });

    assert.equal(await s.antesDeFechar(), "disco");
    assert.ok(kanban, "o quadro foi gravado mesmo com a anotação falhando");
  } finally {
    await fim();
  }
});

test("gravação que não termina não deixa a tela parada nem fecha o app calado", async () => {
  const { carregar, fim } = await comApp((c) => (c === "conta_estado" ? ESTADO : c === "sync_pendente" ? false : null));
  try {
    const s = await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts");
    await s.lerConta();

    // Um disco que não responde: sem prazo, o pedido de fechar ficaria pendurado e a tela, parada.
    s.participar({ assunto: "notas", gravar: () => new Promise(() => {}) });
    let janelas = 0;
    const plano = await s.planoDeFechar(() => janelas++, 10, 80);
    assert.equal(janelas, 1, "a janela apareceu sem esperar o fim da gravação");
    assert.equal(plano, "disco", "e o fechar não segue como se estivesse tudo salvo");
    assert.match(s.oQueNaoGravou()[0] ?? "", /demorando/, `${s.oQueNaoGravou()}`);
  } finally {
    await fim();
  }
});

test("com tudo rápido, nenhuma janela aparece à toa", async () => {
  const { carregar, fim } = await comApp((c) => (c === "conta_estado" ? ESTADO : c === "sync_pendente" ? false : null));
  try {
    const s = await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts");
    await s.lerConta();
    let janelas = 0;
    s.participar({ assunto: "notas", gravar: () => {} });
    assert.equal(await s.planoDeFechar(() => janelas++, 50), "fechar");
    assert.equal(janelas, 0);
  } finally {
    await fim();
  }
});

test("o envio ao fechar também para para mostrar o que não foi gravado", async () => {
  const disco = { pendente: true };
  const { carregar, fim } = await comApp((c) => {
    if (c === "conta_estado") return ESTADO;
    if (c === "sync_juntar") return JUNTOU;
    if (c === "sync_pendente") return disco.pendente;
    return null;
  });
  try {
    const s = await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts");
    const fluxo = await carregar<typeof import("../src/fluxoDeEnvio")>("/src/fluxoDeEnvio.ts");
    const { gravacaoDaTela } = await carregar<typeof import("../src/gravacaoDaTela")>("/src/gravacaoDaTela.ts");
    await s.lerConta();

    const tela = gravacaoDaTela(() => {});
    // Entre o começo do envio e o fim dele, a gravação da tela falha.
    s.participar({ assunto: "notas", gravar: tela.aoFechar(() => tela.naoGravou(SEM_ESPACO)) });
    assert.deepEqual(await fluxo.enviarAteAcabar(() => true), { tela: "disco", motivos: [SEM_ESPACO] });
  } finally {
    await fim();
  }
});
