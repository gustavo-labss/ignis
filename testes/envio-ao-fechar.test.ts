// Prova da revisão do CTO e do QA: o que o usuário escreve enquanto o envio acontece também vai para a
// conta antes de o app fechar. O Rust é de mentira: nada toca na nuvem nem na conta de verdade.
import assert from "node:assert/strict";
import { test } from "node:test";
import { comApp, ESTADO, JUNTOU } from "./appFalso.ts";

/** Espera a condição, com hora para acabar: um teste que não anda falha dizendo o que faltou. */
async function esperar(pronto: () => boolean, oQue: string) {
  const ate = Date.now() + 2_000;
  while (!pronto()) {
    assert.ok(Date.now() < ate, `não aconteceu: ${oQue}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

/** Um computador de mentira: o que está no disco, o que já foi para a conta e um envio que demora. */
function fingir() {
  const estado = { disco: "a", noEnvio: "", naConta: "", juncoes: 0 };
  let soltar: (() => void) | null = null;
  const rust = (comando: string) => {
    if (comando === "conta_estado") return ESTADO;
    // A junção pega o disco como ele está agora; o envio leva isso, não o que vier depois.
    if (comando === "sync_juntar") {
      estado.juncoes++;
      estado.noEnvio = estado.disco;
      return JUNTOU;
    }
    if (comando === "sync_enviar") {
      const vai = estado.noEnvio;
      return new Promise((pronto) => (soltar = () => ((estado.naConta = vai), pronto(null))));
    }
    if (comando === "sync_pendente") return estado.disco !== estado.naConta;
    return null;
  };
  return { estado, rust, soltar: () => soltar?.() };
}

test("mudança feita durante o envio também vai para a conta antes de fechar", async () => {
  const { estado, rust, soltar } = fingir();
  const { carregar, fim } = await comApp(rust);
  try {
    const s = await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts");
    const fluxo = await carregar<typeof import("../src/fluxoDeEnvio")>("/src/fluxoDeEnvio.ts");
    await s.lerConta();

    const envio = fluxo.enviarAteAcabar(() => true);
    await esperar(() => estado.juncoes > 0, "o primeiro envio começou");
    // A última palavra é escrita com o envio já a caminho da nuvem.
    estado.disco = "a + a última palavra";
    soltar();
    // O primeiro envio terminou com a mudança de fora; o segundo a leva.
    await esperar(() => estado.juncoes > 1, "o envio recomeçou com a última mudança");
    soltar();

    assert.deepEqual(await envio, { tela: "fechar" });
    assert.equal(estado.naConta, "a + a última palavra", "a última mudança chegou à conta");
    assert.equal(await s.antesDeFechar(), "fechar", "não sobrou nada para enviar");
  } finally {
    await fim();
  }
});

test("o envio não insiste para sempre quando o usuário continua escrevendo", async () => {
  const { estado, rust, soltar } = fingir();
  const { carregar, fim } = await comApp(rust);
  try {
    const s = await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts");
    const fluxo = await carregar<typeof import("../src/fluxoDeEnvio")>("/src/fluxoDeEnvio.ts");
    await s.lerConta();
    const envio = fluxo.enviarAteAcabar(() => true);
    // Cada envio sai com algo novo já escrito atrás dele.
    for (let n = 1; n <= fluxo.VEZES; n++) {
      await esperar(() => estado.juncoes >= n, `o envio ${n} começou`);
      estado.disco = `palavra ${n}`;
      soltar();
    }
    assert.deepEqual(await envio, { tela: "fechar" }, "fecha mesmo assim, com o aviso do que ficou");
    assert.equal(estado.juncoes, fluxo.VEZES, "parou no limite de tentativas");
  } finally {
    await fim();
  }
});

test("tentativa abandonada não manda fechar o app por cima da janela de agora", async () => {
  const { estado, rust, soltar } = fingir();
  const { carregar, fim } = await comApp(rust);
  try {
    const s = await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts");
    const fluxo = await carregar<typeof import("../src/fluxoDeEnvio")>("/src/fluxoDeEnvio.ts");
    await s.lerConta();
    let vale = true;
    const envio = fluxo.enviarAteAcabar(() => vale);
    await esperar(() => estado.juncoes > 0, "o envio começou");
    // "Voltar ao IGNIS": daqui para a frente esta tentativa não decide mais nada.
    vale = false;
    soltar();
    assert.equal(await envio, null);
  } finally {
    await fim();
  }
});
