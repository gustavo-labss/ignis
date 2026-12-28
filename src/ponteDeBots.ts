// Os bots rodam sempre na janela principal, que tem o relógio e a lista. A janela separada só mostra:
// recebe cada mudança da lista e pede as ações à principal.
import { emitTo, listen } from "@tauri-apps/api/event";
import { janelaAtual } from "./janelas";

const REMOTA = janelaAtual() === "bots";
const ESTADO = "bots-estado";
const PEDIDO = "bots-pedido";
const RESPOSTA = "bots-resposta";

type Pedido = { n: number; acao: string; args: unknown[] };
type Resposta = { n: number; valor?: unknown; erro?: string };

const acoes = new Map<string, (...args: never[]) => unknown>();
const esperando = new Map<number, { ok: (v: unknown) => void; erro: (e: unknown) => void }>();
let proximo = 1;

/** Uma ação que roda na principal, seja qual for a janela que a chama. */
export function naPrincipal<A extends unknown[], R>(nome: string, f: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  acoes.set(nome, f as (...args: never[]) => unknown);
  if (!REMOTA) return f;
  return (...args) =>
    new Promise<R>((ok, erro) => {
      const n = proximo++;
      esperando.set(n, { ok: ok as (v: unknown) => void, erro });
      emitTo("main", PEDIDO, { n, acao: nome, args } satisfies Pedido).catch((e) => {
        esperando.delete(n);
        erro(e);
      });
    });
}

/** Manda a lista para a janela separada. Sem ela aberta, ninguém ouve. */
export function espalhar(estado: unknown) {
  if (!REMOTA && "__TAURI_INTERNALS__" in window) emitTo("bots", ESTADO, estado).catch(() => {});
}

/** Liga a ponte: na principal, atende os pedidos; na separada, recebe a lista e as respostas. */
export function ligarPonte(receber: (estado: never) => void) {
  if (!("__TAURI_INTERNALS__" in window)) return;
  if (REMOTA) {
    void listen<never>(ESTADO, (e) => receber(e.payload));
    void listen<Resposta>(RESPOSTA, ({ payload: { n, valor, erro } }) => {
      const quem = esperando.get(n);
      esperando.delete(n);
      if (erro === undefined) quem?.ok(valor);
      else quem?.erro(erro);
    });
    return;
  }
  void listen<Pedido>(PEDIDO, async ({ payload: { n, acao, args } }) => {
    let r: Resposta;
    try {
      const f = acoes.get(acao);
      if (!f) throw `Ação desconhecida: ${acao}`;
      r = { n, valor: await f(...(args as never[])) };
    } catch (e) {
      r = { n, erro: String(e) };
    }
    emitTo("bots", RESPOSTA, r).catch(() => {});
  }, { target: "main" });
}
