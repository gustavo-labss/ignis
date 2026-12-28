import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Bot } from "./robos";
import type { TermInfo } from "./Terminals";
import { buscarHistorico } from "./terminalBus";
import { TextoCortavel } from "./ui";
import { EVENTO_DEVOLVIDOS, useTerminais } from "./useTerminais";
import "./App.css";

/** As duas janelas carregam a mesma página; o nome da janela diz qual delas é esta. */
export function souJanelaDeTerminais(): boolean {
  return "__TAURI_INTERNALS__" in window && getCurrentWindow().label === "terminais";
}

/** O que a janela principal manda para esta. */
export type Recado = { tipo: "perguntar" } | { tipo: "receber"; terms: TermInfo[] } | { tipo: "bot"; bot: Bot };

/** Janela só de terminais, na mesma pasta da principal. */
export function JanelaTerminais() {
  const [root, setRoot] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  // Sem terminais e sem pergunta aberta não há o que mostrar: a janela fecha e o menu volta na principal.
  const { terms, abrirBot, perguntar, receber, superficie, modal } = useTerminais({
    root,
    onStatus: setStatus,
    naJanela: true,
    onVazio: () => void getCurrentWindow().destroy(),
  });
  const termsRef = useRef(terms);
  termsRef.current = terms;

  useEffect(() => {
    invoke<string | null>("current_workspace").then(setRoot).catch((e) => setStatus(String(e)));
    const unlisten = listen<string>("workspace-changed", (e) => setRoot(e.payload));
    return () => {
      unlisten.then((fn) => fn());
    };
  }, []);

  // Busca os recados da janela principal: ao nascer e a cada novo aviso.
  useEffect(() => {
    if (!root) return;
    const buscar = async () => {
      const recados = await invoke<Recado[]>("term_window_take").catch(() => []);
      for (const r of recados) {
        if (r.tipo === "perguntar") {
          perguntar();
          continue;
        }
        if (r.tipo === "bot") {
          await abrirBot(r.bot);
          continue;
        }
        // Sem o histórico o terminal continua funcionando, só que com a tela vazia.
        await Promise.all(r.terms.map((t) => buscarHistorico(t.id, t.ended).catch(() => {})));
        receber(r.terms);
      }
    };
    const unlisten = listen("term-pending", buscar);
    // Só depois de estar ouvindo, para nenhum recado cair no intervalo.
    unlisten.then(buscar);
    return () => {
      unlisten.then((fn) => fn());
    };
  }, [root, abrirBot, perguntar, receber]);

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
