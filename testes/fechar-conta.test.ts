// Fechar o IGNIS com uma conta: enquanto há pergunta nada vai para a nuvem, e nenhuma falha fecha calado.
// Como em parar-bot.test.ts, quem carrega o módulo é o Vite, com o Rust trocado por um de mentira.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { createServer } from "vite";
import "./ambiente.ts";

type Resposta = { chave: string; manter: boolean } | null;
const CONTA = { id: "u1", email: "pessoa@exemplo.com" };
const JUNTOU = { mudou: [], enviar: true, prefs: {}, avisos: [], tirar: null, fora: [] };
const PERGUNTA = { chave: "k1", total: 2, grupos: [{ tipo: "anotacao", nomes: ["Contas do mês", "Telefones úteis"] }] };

/** Carrega `src/sincronia.ts` com um Rust de mentira; `rust` responde a cada comando. */
async function comApp(rust: (comando: string, args: Record<string, unknown>) => unknown) {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
    transformCallback: () => 0,
    invoke: async (comando: string, args: Record<string, unknown>) => rust(comando, args ?? {}),
  };
  const vite = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  const sincronia = (await vite.ssrLoadModule("/src/sincronia.ts")) as typeof import("../src/sincronia");
  return { sincronia, fim: () => vite.close() };
}

test("com pergunta de pé nada é enviado, e fechar pede a resposta antes", async () => {
  const chamadas: string[] = [];
  let respondida: Resposta = null;
  let tirar: typeof PERGUNTA | null = PERGUNTA;
  let pendente = true;
  const { sincronia: s, fim } = await comApp((comando, args) => {
    chamadas.push(comando);
    if (comando === "conta_estado") return { nuvem: true, embutida: true, conta: CONTA, computador: "PC-DE-EXEMPLO" };
    if (comando === "sync_juntar") {
      respondida = args.resposta as Resposta;
      return { ...JUNTOU, tirar };
    }
    if (comando === "sync_pendente") return pendente;
    return null;
  });
  try {
    await s.lerConta();
    assert.equal(await s.sincronizar(), false, "com pergunta, a sincronização não termina sozinha");
    assert.equal(s.sincronia().pergunta?.chave, "k1");
    assert.ok(!chamadas.includes("sync_enviar"), "nada pode ir para a conta antes da resposta");
    assert.equal(await s.antesDeFechar(), "pergunta");

    tirar = null;
    assert.equal(await s.responderSaida(true), true);
    assert.deepEqual(respondida, { chave: "k1", manter: true }, "a decisão do usuário vai para o Rust");
    assert.ok(chamadas.includes("sync_enviar"), "respondida a pergunta, o envio acontece");
    assert.equal(s.sincronia().pergunta, null);

    pendente = false;
    assert.equal(await s.antesDeFechar(), "fechar");
  } finally {
    await fim();
  }
});

test("sem conseguir conferir o que falta, o app não fecha calado", async () => {
  const { sincronia: s, fim } = await comApp((comando) => {
    if (comando === "conta_estado") return { nuvem: true, embutida: true, conta: CONTA, computador: "PC-DE-EXEMPLO" };
    if (comando === "sync_pendente") throw "SEM_REDE";
    return null;
  });
  try {
    await s.lerConta();
    assert.equal(await s.antesDeFechar(), "enviar", "o usuário vê o motivo e escolhe");
  } finally {
    await fim();
  }
});

test("sem conta fecha direto, mas o que esperava para ser gravado vai antes", async () => {
  const { sincronia: s, fim } = await comApp((comando) => (comando === "conta_estado" ? { nuvem: true, embutida: true, conta: null, computador: "PC-DE-EXEMPLO" } : null));
  try {
    let gravou = false;
    s.participar({ gravar: () => (gravou = true) });
    await s.lerConta();
    assert.equal(await s.antesDeFechar(), "fechar");
    assert.equal(gravou, true);
  } finally {
    await fim();
  }
});
