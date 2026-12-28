import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { TextoCortavel } from "./ui";
import { EVENTO_DEVOLVIDOS, useTerminais } from "./useTerminais";
import "./App.css";

/** As duas janelas carregam a mesma página; o nome da janela diz qual delas é esta. */
export function souJanelaDeTerminais(): boolean {
  return "__TAURI_INTERNALS__" in window && getCurrentWindow().label === "terminais";
}

type Pedido = { model: string; effort: string };

/** Janela só de terminais, na mesma pasta da principal. */
export function JanelaTerminais() {
  const [root, setRoot] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const { terms, openTerminal, superficie, modal } = useTerminais({ root, onStatus: setStatus, naJanela: true });
  const termsRef = useRef(terms);
  termsRef.current = terms;

  useEffect(() => {
    invoke<string | null>("current_workspace").then(setRoot).catch((e) => setStatus(String(e)));
    const unlisten = listen<string>("workspace-changed", (e) => setRoot(e.payload));
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  // Busca os terminais pedidos na janela principal: ao nascer e a cada novo aviso.
  useEffect(() => {
    if (!root) return;
    const buscar = async () => {
      const pedidos = await invoke<Pedido[]>("term_window_take").catch(() => []);
      for (const p of pedidos) await openTerminal(p.model, p.effort, true);
    };
    const unlisten = listen("term-pending", buscar);
    // Só depois de estar ouvindo, para nenhum pedido cair no intervalo.
    unlisten.then(buscar);
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [root, openTerminal]);

  // Fechar esta janela não encerra os terminais: eles seguem na principal.
  useEffect(() => {
    const unlisten = getCurrentWindow().onCloseRequested(async () => {
      if (termsRef.current.length) await emitTo("main", EVENTO_DEVOLVIDOS, termsRef.current);
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  return (
    <div className="janela-terminais">
      {superficie}
      <footer className="statusbar">
        <div className="statusbar-text">
          <TextoCortavel texto={status || root || ""} />
        </div>
      </footer>
      {modal}
    </div>
  );
}
