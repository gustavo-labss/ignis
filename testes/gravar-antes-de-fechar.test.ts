// Fechar o IGNIS não pode deixar para trás o que está escrito na tela: nem o que foi escrito durante o
// último envio, nem o que o disco recusou e já dá para gravar. O Rust é de mentira: nada toca no disco,
// na nuvem nem na conta de verdade.
import assert from "node:assert/strict";
import { test } from "node:test";
import { comApp, ESTADO, JUNTOU } from "./appFalso.ts";

const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SEM_ESPACO = "No space left on device (os error 28)";

test("o que se escreve durante o último envio chega ao disco antes de fechar", async () => {
  let disco = "";
  let tela = "";
  let envios = 0;
  const { carregar, fim } = await comApp((c) => {
    if (c === "conta_estado") return ESTADO;
    if (c === "sync_juntar") return JUNTOU;
    // Enquanto o envio corre, a pessoa escreve mais (nesta janela ou na separada).
    if (c === "sync_enviar") return dorme(5).then(() => void (tela = `texto ${++envios}`));
    // Sempre falta enviar: o fluxo vai até o limite de vezes.
    if (c === "sync_pendente") return true;
    return null;
  });
  try {
    const s = await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts");
    const fluxo = await carregar<typeof import("../src/fluxoDeEnvio")>("/src/fluxoDeEnvio.ts");
    await s.lerConta();
    // Uma tela que só grava quando lhe pedem, como o kanban e as anotações.
    s.participar({ assunto: "notas", gravar: () => void (disco = tela) });

    assert.deepEqual(await fluxo.enviarAteAcabar(() => true), { tela: "fechar" });
    assert.equal(envios, fluxo.VEZES, "o envio foi até o limite de vezes");
    assert.equal(disco, tela, "fechou com o último texto só na memória");
  } finally {
    await fim();
  }
});

test("kanban: o disco recusou o quadro e fechar avisa, com o motivo", async () => {
  const { carregar, fim } = await comApp((c) => (c === "conta_estado" ? ESTADO : c === "sync_pendente" ? false : null));
  try {
    const s = await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts");
    const { gravacaoDoQuadro } = await carregar<typeof import("../src/gravacaoDoQuadro")>("/src/gravacaoDoQuadro.ts");
    const { gravacaoDaTela } = await carregar<typeof import("../src/gravacaoDaTela")>("/src/gravacaoDaTela.ts");
    await s.lerConta();

    const barra: string[] = [];
    const quadro = gravacaoDoQuadro(() => Promise.reject(SEM_ESPACO), gravacaoDaTela((m) => barra.push(m)));
    s.participar({ assunto: "kanban", gravar: quadro.aoFechar, reler: async () => {} });
    await quadro.gravar([]);

    assert.deepEqual(barra, ["Não consegui salvar o kanban: não há espaço no disco."], "o recado foi para a barra");
    assert.equal(await s.antesDeFechar(), "disco", "fechar não segue como se o quadro estivesse salvo");
    assert.deepEqual(s.oQueNaoGravou(), [barra[0]], "a janela de fechar tem o motivo para mostrar");
  } finally {
    await fim();
  }
});

test("kanban: liberado o espaço, fechar grava de novo o cartão que faltou", async () => {
  const { carregar, fim } = await comApp((c) => (c === "conta_estado" ? ESTADO : c === "sync_pendente" ? false : null));
  try {
    const s = await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts");
    const { gravacaoDoQuadro } = await carregar<typeof import("../src/gravacaoDoQuadro")>("/src/gravacaoDoQuadro.ts");
    const { gravacaoDaTela } = await carregar<typeof import("../src/gravacaoDaTela")>("/src/gravacaoDaTela.ts");
    const { makeCard } = await carregar<typeof import("../src/board")>("/src/board.ts");
    await s.lerConta();

    let cheio = true;
    let disco: string[] = [];
    const quadro = gravacaoDoQuadro(
      (cards) => (cheio ? Promise.reject(SEM_ESPACO) : Promise.resolve(void (disco = cards.map((c) => c.title)))),
      gravacaoDaTela(() => {}),
    );
    s.participar({ assunto: "kanban", gravar: quadro.aoFechar, reler: async () => {} });

    await quadro.gravar([makeCard({ title: "comprar pão", project: "casa" })]);
    assert.deepEqual(disco, [], "o disco cheio recusou o cartão");

    // A pessoa libera espaço e manda fechar o IGNIS.
    cheio = false;
    assert.equal(await s.antesDeFechar(), "fechar");
    assert.deepEqual(disco, ["comprar pão"], "o cartão que faltava foi gravado antes de fechar");
  } finally {
    await fim();
  }
});
