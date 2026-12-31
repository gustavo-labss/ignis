// As janelas do IGNIS carregam a mesma página; o nome da janela diz o que ela mostra. Toda tela do menu principal
// pode abrir na dela. A principal continua dona dos bots, do relógio, da conta e da pasta aberta.
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { TELAS_SOLTAS, ehTelaSolta, type TelaSolta } from "./telasSoltas";

export { TELAS_SOLTAS, ehTelaSolta, type TelaSolta };
export type NomeDaJanela = "main" | "terminais" | "bots" | `tela-${TelaSolta}`;

export const noTauri = "__TAURI_INTERNALS__" in window;
const ATUAL = noTauri ? (getCurrentWindow().label as NomeDaJanela) : "main";
export const janelaAtual = (): NomeDaJanela => ATUAL;
export const naJanelaPrincipal = ATUAL === "main";
/** A tela desta janela, se ela for só de uma. */
export const telaDaqui = (): TelaSolta | null => {
  const tela = ATUAL.replace(/^tela-/, "");
  return tela !== ATUAL && ehTelaSolta(tela) ? tela : null;
};

/**
 * Escuta o que mandam para todas as janelas ou para esta. Sem dizer o alvo, o Tauri entregaria também o que foi
 * endereçado a outra.
 */
export const ouvir = <T>(evento: string, f: (dado: T) => unknown) => listen<T>(evento, (e) => void f(e.payload), { target: ATUAL });

/** O mesmo, enquanto a tela existe e sempre com a função mais nova. */
export function useEvento<T>(evento: string, f: (dado: T) => unknown) {
  const ref = useRef(f);
  ref.current = f;
  useEffect(() => {
    const unlisten = ouvir<T>(evento, (dado) => ref.current(dado));
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [evento]);
}

/** Antes de esta janela fechar. Devolver `false` a mantém aberta; um erro não a prende. */
export function useAoFechar(f: () => Promise<unknown>) {
  const ref = useRef(f);
  ref.current = f;
  useEffect(() => {
    const unlisten = getCurrentWindow().onCloseRequested(async (e) => {
      if ((await ref.current().catch(() => {})) === false) e.preventDefault();
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);
}

/** Pasta aberta na principal, para uma janela separada acompanhar. */
export function usePastaAberta(onErro: (msg: string) => void): string | null {
  const [root, setRoot] = useState<string | null>(null);
  useEvento<string>("workspace-changed", setRoot);
  useEffect(() => {
    invoke<string | null>("current_workspace").then(setRoot).catch((e) => onErro(String(e)));
    // Só na abertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return root;
}

/** A janela separada está aberta? O app avisa quando ela abre e quando fecha. */
export function useJanelaAberta(evento: "term-window" | "bots-window"): boolean {
  const [aberta, setAberta] = useState(false);
  useEvento<boolean>(evento, setAberta);
  return aberta;
}

let soltas: ReadonlySet<TelaSolta> = new Set();
export const soltasAgora = () => [...soltas];
/** As telas que estão na janela delas agora. */
export function useTelasSoltas(): ReadonlySet<TelaSolta> {
  const [telas, setTelas] = useState(soltas);
  useEvento<{ tela: TelaSolta; aberta: boolean }>("tela-solta", ({ tela, aberta }) => {
    const novas = new Set(soltas);
    if (aberta) novas.add(tela);
    else novas.delete(tela);
    setTelas((soltas = novas));
  });
  return telas;
}

/** Abre a tela na janela dela, ou traz a janela para a frente, e entrega um recado. */
export const soltarTela = (tela: TelaSolta, recado?: unknown) => invoke<void>("janela_abrir", { tela, recado: recado ?? null });
/** Traz esta janela para a frente. */
export const mostrarEstaJanela = () => invoke<void>("janela_mostrar").catch(() => {});

/**
 * Os recados desta janela: os que esperavam ela nascer e os que chegarem depois. O app entrega cada um uma
 * vez só, então fechar e abrir a janela não repete o último. Devolve como parar de ouvir.
 */
export function ouvirRecados<T>(f: (recado: T) => unknown) {
  let vivo = true;
  const buscar = async () => {
    for (const r of await invoke<T[]>("janela_recados").catch(() => [])) if (vivo) await f(r);
  };
  const unlisten = ouvir("recado", buscar);
  // Só depois de estar ouvindo, para nenhum recado cair no intervalo.
  unlisten.then(buscar);
  return () => {
    vivo = false;
    unlisten.then((fn) => fn());
  };
}

/** O mesmo, enquanto a tela existe e sempre com a função mais nova. */
export function useRecados<T>(f: (recado: T) => unknown) {
  const ref = useRef(f);
  ref.current = f;
  useEffect(() => ouvirRecados<T>((r) => ref.current(r)), []);
}
