// Fechar o IGNIS não pode deixar para trás o que está escrito na tela, nem o que foi escrito durante o
// último envio. O Rust é de mentira: nada toca no disco,
// na nuvem nem na conta de verdade.
import assert from "node:assert/strict";
import { test } from "node:test";
import { comApp, ESTADO, JUNTOU } from "./appFalso.ts";

const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
