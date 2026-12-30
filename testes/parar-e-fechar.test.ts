// "Parar e fechar": o IGNIS só pode fechar depois que a interrupção entrou no histórico do bot.
// O Rust é de mentira, como em parar-bot.test.ts: nada aqui toca no disco, na nuvem nem na conta.
import assert from "node:assert/strict";
import { test } from "node:test";
import { comApp } from "./appFalso.ts";

type Job = { id: string };
type Resposta = { texto: string; sessao: string; negados: string[] };

test("fechar espera o registro da interrupção entrar no histórico", async () => {
  const rodando = new Map<string, { falhar: (e: string) => void }>();
  const escritas: string[] = [];
  const { carregar, fim } = await comApp((comando, args) => {
    const a = args as { job?: Job; id?: string; file?: string };
    if (comando === "bot_run") return new Promise((_ok, falhar) => rodando.set(a.job!.id, { falhar }));
    // O Rust devolve na hora, mas quem estava rodando só desiste um pouco depois.
    if (comando === "bot_stop") setTimeout(() => rodando.get(a.id!)?.falhar("Parado por você"), 150);
    if (comando === "bot_write") escritas.push(a.file!);
    return undefined;
  });
  try {
    const robos = await carregar<typeof import("../src/robos")>("/src/robos.ts");
    const aoFechar = await carregar<typeof import("../src/aoFechar")>("/src/aoFechar.ts");
    const id = await robos.criarBot({ ...robos.configNova("Dev"), pasta: "/projeto", coordena: false, navegador: false });
    const trabalho = robos.rodarBot(id, "manual", { pedido: "faça" });
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(robos.botOcupado(id), true, "o bot devia estar trabalhando");

    const itens = aoFechar.trabalhando();
    assert.deepEqual(itens.map((i) => i.nome), ["Dev"]);
    escritas.length = 0;
    await aoFechar.pararTudo(itens);

    assert.ok(escritas.includes("historico.json"), "o fechar devia esperar o registro da interrupção");
    assert.equal(robos.botOcupado(id), false, "o bot já parou");
    const exec = (await trabalho) as { ok: boolean; texto: string } | null;
    assert.equal(exec?.ok, false);
    assert.match(exec!.texto, /^Parado por você/);
    assert.equal(robos.botsAgora().find((b) => b.id === id)!.historico[0].texto, exec!.texto);
  } finally {
    await fim();
  }
});

test("fechar não fica preso num bot que não responde", async () => {
  const { carregar, fim } = await comApp((comando) => {
    // Nunca termina: nem o trabalho, nem o pedido de parar.
    if (comando === "bot_run") return new Promise(() => {});
    return undefined;
  });
  try {
    const robos = await carregar<typeof import("../src/robos")>("/src/robos.ts");
    const aoFechar = await carregar<typeof import("../src/aoFechar")>("/src/aoFechar.ts");
    const id = await robos.criarBot({ ...robos.configNova("Teimoso"), pasta: "/projeto", coordena: false, navegador: false });
    void robos.rodarBot(id, "manual", { pedido: "faça" });
    await new Promise((r) => setTimeout(r, 20));

    const antes = Date.now();
    await aoFechar.pararTudo(aoFechar.trabalhando());
    const levou = Date.now() - antes;
    assert.ok(levou < 6_000, `fechar esperou demais: ${levou} ms`);
    assert.equal(robos.botOcupado(id), true, "o bot segue no ar, mas o IGNIS fecha assim mesmo");
  } finally {
    await fim();
  }
});
