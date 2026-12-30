// A confirmação de atualizar (CA-6): ela diz os terminais e, pelo nome, quem está trabalhando e vai
// parar. Como em fechar-conta.test.ts, quem carrega o módulo é o Vite, com o Rust de mentira.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { createServer } from "vite";
import "./ambiente.ts";

async function comAoFechar() {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
    transformCallback: () => 0,
    invoke: async () => null,
  };
  const vite = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  const mod = (await vite.ssrLoadModule("/src/aoFechar.ts")) as typeof import("../src/aoFechar");
  return { textoDeAtualizar: mod.textoDeAtualizar, fim: () => vite.close() };
}

test("a confirmação de atualizar nomeia os bots e as automações que vão parar", async () => {
  const { textoDeAtualizar, fim } = await comAoFechar();
  try {
    const terminais = "os terminais abertos são encerrados";

    // Sem ninguém trabalhando, continua a pergunta de sempre.
    const parado = textoDeAtualizar([]);
    assert.ok(parado.includes(terminais), parado);
    assert.ok(!parado.includes("interromp"), parado);

    // Um só: o nome e o que é.
    const um = textoDeAtualizar([{ id: "b1", nome: "Revisor", tipo: "bot" }]);
    assert.ok(um.includes(terminais), um);
    assert.ok(um.includes("Este para e fica registrado como interrompido: Revisor (bot)."), um);

    // Vários: bot e automação, cada um pelo nome que o usuário conhece.
    const varios = textoDeAtualizar([
      { id: "b1", nome: "Revisor", tipo: "bot" },
      { id: "q1", nome: "Fluxo da manhã", tipo: "quadro" },
    ]);
    assert.ok(varios.includes("Estes param e ficam registrados como interrompidos: Revisor (bot), Fluxo da manhã (automação)."), varios);
  } finally {
    await fim();
  }
});
