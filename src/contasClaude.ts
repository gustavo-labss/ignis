// Contas do Claude: o que as telas sabem das assinaturas e as regras que não dependem de tela.
// As pastas, o login e o consumo de cada conta ficam em `src-tauri/src/contas`.
// Saber se a parada foi o limite do plano é com `src/limiteDoPlano.ts`, que é a regra de todo o app.
// Quem troca de conta é o usuário, com um clique: o IGNIS nunca troca sozinho para fugir do limite.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useSyncExternalStore } from "react";

/** O Rust avisa todas as janelas de uma vez, então aqui não há alvo: cada uma ouve o mesmo recado. */
const ouvir = <T,>(evento: string, f: (dado: T) => unknown) => listen<T>(evento, (e) => void f(e.payload));

/** A conta de sempre, a que está em `~/.claude`. Não pode ser removida. */
export const PRINCIPAL = "principal";

export type Conta = {
  id: string;
  /** Vazio enquanto o login não foi conferido. */
  email: string;
  /** "Max", "Pro", "Console"… Vazio enquanto não foi conferido. */
  plano: string;
  /** `null` enquanto o login ainda não foi conferido. */
  conectada: boolean | null;
};

export type Contas = {
  /** Conta usada nos próximos pedidos. */
  emUso: string;
  contas: Conta[];
  /** Conta fixada em cada bot. Sem entrada, o bot usa a que estiver em uso. */
  bots: Record<string, string>;
  /**
   * Nomes (nunca valores) do que está no `settings.json` de todas as contas e passaria na frente
   * da conta escolhida: `apiKeyHelper`, chave de API, outro provedor. Vazio é o normal.
   */
  avisos?: string[];
  /**
   * Recado de uma vez só sobre o que acabou de acontecer (um login que sobrou de uma tentativa
   * interrompida, um logout que a Anthropic não confirmou). Chega só a quem pediu a mudança e
   * nunca fica guardado: quem só acompanha as contas não tem o que fazer com ele.
   */
  recado?: string;
};

/** O que a tela mostra antes da primeira leitura: só a conta de sempre. */
export const SO_A_PRINCIPAL: Contas = { emUso: PRINCIPAL, contas: [{ id: PRINCIPAL, email: "", plano: "", conectada: null }], bots: {}, avisos: [] };

// ---------- Regras ----------

export const achar = (c: Contas, id: string): Conta | null => c.contas.find((x) => x.id === id) ?? null;

/** A conta em uso. Um id que não existe mais (conta removida) vale a principal. */
export const emUso = (c: Contas): Conta => achar(c, c.emUso) ?? achar(c, PRINCIPAL) ?? c.contas[0] ?? SO_A_PRINCIPAL.contas[0];

/** Como chamar a conta na tela. */
export const nomeDaConta = (conta: Conta | null): string => conta?.email || (conta?.id === PRINCIPAL ? "Conta principal" : "Conta sem login");

/** Só com mais de uma conta as escolhas de conta aparecem. */
export const varias = (c: Contas): boolean => c.contas.length > 1;

/** Conta fixada no bot; "" quando ele usa a que estiver em uso. Uma conta que sumiu não prende mais o bot. */
export const contaFixa = (c: Contas, bot: string): string => {
  const id = c.bots[bot] ?? "";
  return id && achar(c, id) ? id : "";
};

/** A conta com que o bot vai rodar: a fixada nele ou a que estiver em uso. */
export const contaDoBot = (c: Contas, bot: string): Conta => achar(c, contaFixa(c, bot)) ?? emUso(c);

/**
 * O que o botão "Continuar com" troca quando o plano da conta do bot acaba.
 * Num bot preso a uma conta, mudar a conta em uso não teria efeito nenhum sobre ele e ainda
 * levaria junto todos os outros bots sem conta fixa: muda só a conta dele.
 * Sem conta fixa, a conta do bot é a que estiver em uso, e é ela que muda.
 */
export const trocaDoContinuar = (c: Contas, bot: string): "bot" | "emUso" => (contaFixa(c, bot) ? "bot" : "emUso");

/** A dica do botão: o nome inteiro da conta e, quando a troca vale para mais gente, o aviso. */
export const dicaDoContinuar = (c: Contas, bot: string, outra: Conta): string =>
  trocaDoContinuar(c, bot) === "bot"
    ? `Continuar com ${nomeDaConta(outra)}`
    : `Continuar com ${nomeDaConta(outra)}. Os outros bots sem conta fixa também passam a usar esta.`;

/**
 * A próxima conta a oferecer quando o plano acabou: a seguinte da lista, dando a volta.
 * Conta sem login fica de fora, porque oferecer ela seria oferecer outra parada.
 * `conectada` em `null` ainda vale: o login não foi conferido nesta sessão, e não se sabe que está fora.
 * Sem nenhuma outra que sirva, não há o que oferecer.
 */
export const proximaConta = (c: Contas, atual: string): Conta | null => {
  const i = Math.max(
    c.contas.findIndex((x) => x.id === atual),
    0,
  );
  for (let n = 1; n <= c.contas.length; n++) {
    const conta = c.contas[(i + n) % c.contas.length];
    if (conta && conta.id !== atual && conta.conectada !== false) return conta;
  }
  return null;
};

// ---------- Estado, para todas as telas ----------

let atual: Contas = SO_A_PRINCIPAL;
const ouvintes = new Set<() => void>();
const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
};
const guardar = (c: Contas) => {
  const { recado: _recado, ...estado } = c;
  atual = estado;
  for (const f of [...ouvintes]) f();
  // O recado volta para quem pediu, e só para ele.
  return c;
};

export const contasAgora = (): Contas => atual;
export const useContas = (): Contas => useSyncExternalStore(assinar, contasAgora);

/** Lê o que está no disco. Com `conferir`, pergunta o login de todas as contas antes (demora alguns segundos). */
export const carregarContas = async (conferir = false): Promise<Contas> => guardar(await invoke<Contas>("contas_claude_listar", { conferir }));

/** Uma mudança feita em qualquer janela chega a todas. */
export const ouvirContas = () => ouvir<Contas>("contas-claude", guardar);

/**
 * Toda janela acompanha as contas desde o começo: a conta em uso é uma só, e trocar numa
 * janela muda as outras na hora. Fora do app (vitrine, teste) fica só a conta principal.
 */
export function acompanharContas(): () => void {
  let parar: (() => void) | null = null;
  let saiu = false;
  void ouvirContas().then(
    (f) => (saiu ? f() : (parar = f)),
    () => {},
  );
  void carregarContas().catch(() => {});
  return () => {
    saiu = true;
    parar?.();
    parar = null;
  };
}

export const usarConta = async (id: string): Promise<Contas> => guardar(await invoke<Contas>("contas_claude_usar", { id }));

/** Fixa a conta de um bot; `""` volta a usar a que estiver em uso. */
export const fixarContaDoBot = async (bot: string, conta: string): Promise<Contas> =>
  guardar(await invoke<Contas>("contas_claude_do_bot", { bot, conta: conta || null }));

export const removerConta = async (id: string): Promise<Contas> => guardar(await invoke<Contas>("contas_claude_remover", { id }));

/** Começa o login no navegador. `id` vazio cria uma conta nova. Responde com a conta quando ele termina. */
export const entrarNaConta = (id: string, email: string): Promise<Conta> =>
  invoke<Conta>("contas_claude_entrar", { id: id || null, email: email.trim() || null });

/** O código que o navegador mostrou, quando ele pede para colar. */
export const mandarCodigo = (codigo: string): Promise<void> => invoke("contas_claude_codigo", { codigo });

export const cancelarEntrada = (): Promise<void> => invoke("contas_claude_cancelar");

/** O endereço para abrir no navegador, avisado assim que o login começa. */
export const ouvirEndereco = (f: (endereco: string) => void) => ouvir<string>("contas-claude-endereco", f);

/**
 * Um endereço de e-mail serve para o campo opcional do login?
 * O endereço vai para a linha de comando do Claude Code, então a regra é a mesma do lado de lá
 * (`contas/mod.rs`): letras, números e `. _ + -` antes do arroba, sem começar por `-`.
 * Vazio também serve: o campo é opcional.
 */
export const emailValido = (email: string): boolean => {
  const e = email.trim();
  return e === "" || (e.length <= 254 && !e.startsWith("-") && /^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+$/.test(e));
};

// ---------- Consumo, por conta ----------

/** Último uso do plano gravado para a conta (vazio: a que estiver em uso). */
export const usoDaConta = (conta = ""): Promise<string> => invoke<string>("claude_usage", { conta: conta || null });

/** Histórico de amostras da conta (vazio: a que estiver em uso). */
export const historicoDaConta = (conta = ""): Promise<string> => invoke<string>("claude_usage_history", { conta: conta || null });

/** As opções do seletor de conta de um bot: a primeira deixa ele seguir a conta em uso. */
export const itensDeConta = (c: Contas): { id: string; nome: string }[] => [
  { id: "", nome: "A que estiver em uso" },
  ...c.contas.map((conta) => ({ id: conta.id, nome: nomeDaConta(conta) })),
];
