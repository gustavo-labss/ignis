import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emitTo, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Bot } from "./robos";
import type { TermInfo } from "./Terminals";
import { usePastaAberta } from "./janelas";
import { buscarHistorico } from "./terminalBus";
import { TextoCortavel } from "./ui";
import { EVENTO_DEVOLVIDOS, useTerminais } from "./useTerminais";
import "./App.css";

/** O que a janela principal manda para esta. */
export type Recado = { tipo: "perguntar" } | { tipo: "receber"; terms: TermInfo[] } | { tipo: "bot"; bot: Bot };

/** Janela só de terminais, na mesma pasta da principal. */
export function JanelaTerminais() {
  const [status, setStatus] = useState("");
  const root = usePastaAberta(setStatus);
  // Sem terminais e sem pergunta aberta não há o que mostrar: a janela fecha e o menu volta na principal.
  const { terms, abrirBot, perguntar, receber, superficie, modal } = useTerminais({
    root,
    onStatus: setStatus,
    naJanela: true,
    onVazio: () => void getCurrentWindow().destroy(),
  });
  const termsRef = useRef(terms);
  termsRef.current = terms;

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
      <div className="pagina">{superficie}</div>
      <footer className="statusbar">
        <div className="statusbar-text">
          <TextoCortavel texto={status || root || ""} />
        </div>
      </footer>
      {modal}
    </div>
  );
}
