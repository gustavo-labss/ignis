// O que roda (bots e automações) roda sempre na janela principal, que tem o relógio. As outras só mostram:
// recebem cada mudança e pedem as ações à principal.
import { emit, emitTo } from "@tauri-apps/api/event";
import { janelaAtual, naJanelaPrincipal, noTauri, ouvir } from "./janelas";

const PEDIDO = "ponte-pedido";
const RESPOSTA = "ponte-resposta";
type Pedido = { n: number; de: string; acao: string; args: unknown[] };
type Resposta = { n: number; valor?: unknown; erro?: string };

const acoes = new Map<string, (...args: never[]) => unknown>();
const esperando = new Map<number, { ok: (v: unknown) => void; erro: (e: unknown) => void }>();
let proximo = 1;

const pedir = (acao: string, args: unknown[]) =>
  new Promise<unknown>((ok, erro) => {
    const n = proximo++;
    esperando.set(n, { ok, erro });
    emitTo("main", PEDIDO, { n, de: janelaAtual(), acao, args } satisfies Pedido).catch((e) => {
      esperando.delete(n);
      erro(e);
    });
  });

/** Uma ação que roda na principal, seja qual for a janela que a chama. */
export function naPrincipal<A extends unknown[], R>(nome: string, f: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  acoes.set(nome, f as (...args: never[]) => unknown);
  return naJanelaPrincipal ? f : (...args) => pedir(nome, args) as Promise<R>;
}

/** O que ainda está saindo daqui. */
const saindo = new Set<Promise<void>>();

/**
 * Um estado que é da principal. Devolve como mandá-lo; nas outras janelas, `receber` ganha a versão mais nova.
 * O Tauri pode entregar fora de ordem dois envios seguidos, e a janela ficaria com o estado velho. Por isso vai um
 * de cada vez, e o que ficou para trás enquanto isso é pulado.
 */
export function canal<T>(nome: string, receber: (estado: T) => void): (estado: T) => void {
  const evento = `ponte-${nome}`;
  if (!noTauri) return () => {};
  if (!naJanelaPrincipal) {
    void ouvir<T>(evento, receber);
    return () => {};
  }
  let ultimo: { estado: T } | null = null;
  let enviando = false;
  const enviar = async () => {
    enviando = true;
    while (ultimo) {
      const { estado } = ultimo;
      ultimo = null;
      await emit(evento, estado).catch(() => {});
    }
    enviando = false;
  };
  return (estado) => {
    ultimo = { estado };
    if (enviando) return;
    const p = enviar();
    saindo.add(p);
    void p.finally(() => saindo.delete(p));
  };
}

if (noTauri && naJanelaPrincipal) {
  void ouvir<Pedido>(PEDIDO, async ({ n, de, acao, args }) => {
    let r: Resposta;
    try {
      const f = acoes.get(acao);
      if (!f) throw `Ação desconhecida: ${acao}`;
      r = { n, valor: await f(...(args as never[])) };
    } catch (e) {
      r = { n, erro: String(e) };
    }
    // Quem pediu recebe antes o que a ação mudou.
    await Promise.all(saindo);
    emitTo(de, RESPOSTA, r).catch(() => {});
  });
} else if (noTauri) {
  void ouvir<Resposta>(RESPOSTA, ({ n, valor, erro }) => {
    const quem = esperando.get(n);
    esperando.delete(n);
    if (erro === undefined) quem?.ok(valor);
    else quem?.erro(erro);
  });
}
