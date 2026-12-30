// F7 da revisão do QA: quem fechou o app com envio pendente precisa ver, ao reabrir com rede lenta, que o
// IGNIS está enviando o que ficou — e não um "Sincronizando…" que não explica a demora.
// O Rust é de mentira: nada toca no disco, na nuvem nem na conta de verdade.
import assert from "node:assert/strict";
import { test } from "node:test";
import { comApp, ESTADO } from "./appFalso.ts";
import { avisoDaBarra } from "../src/textosDoEnvio.ts";

const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("reabrir com envio pendente e rede lenta diz que o IGNIS está enviando o que ficou", async () => {
  const { carregar, fim } = await comApp((c) => {
    if (c === "conta_estado") return ESTADO;
    // Ficou coisa da última vez, e a busca na nuvem não volta: a rede está lenta.
    if (c === "sync_pendente") return true;
    if (c === "sync_buscar") return new Promise(() => {});
    return null;
  });
  let parar = () => {};
  try {
    const s = await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts");
    parar = s.sincronizarSozinho();
    while (s.sincronia().fase !== "sincronizando") await dorme(5);
    const e = s.sincronia();
    assert.equal(e.faltaEnviar, true, "o que ficou da última vez não contou como falta enviar");
    assert.equal(
      avisoDaBarra({ temConta: true, pergunta: false, fase: e.fase, mensagem: e.mensagem, faltaEnviar: e.faltaEnviar, fora: e.fora, avisos: e.avisos.length }),
      "Enviando o que ficou da última vez…",
    );
  } finally {
    parar();
    await fim();
  }
});
