// As janelas do Icarus carregam a mesma página; o nome da janela diz o que ela mostra.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

export type NomeDaJanela = "main" | "terminais" | "bots";

export const janelaAtual = (): NomeDaJanela =>
  "__TAURI_INTERNALS__" in window ? (getCurrentWindow().label as NomeDaJanela) : "main";

/** Pasta aberta na principal, para uma janela separada acompanhar. */
export function usePastaAberta(onErro: (msg: string) => void): string | null {
  const [root, setRoot] = useState<string | null>(null);
  useEffect(() => {
    invoke<string | null>("current_workspace").then(setRoot).catch((e) => onErro(String(e)));
    const unlisten = listen<string>("workspace-changed", (e) => setRoot(e.payload));
    return () => {
      unlisten.then((fn) => fn());
    };
    // Só na abertura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return root;
}

/** A janela separada está aberta? O app avisa quando ela abre e quando fecha. */
export function useJanelaAberta(evento: "term-window" | "bots-window"): boolean {
  const [aberta, setAberta] = useState(false);
  useEffect(() => {
    const unlisten = listen<boolean>(evento, (e) => setAberta(e.payload));
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [evento]);
  return aberta;
}
