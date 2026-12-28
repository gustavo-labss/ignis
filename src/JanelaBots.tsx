import { useEffect, useState } from "react";
import { emitTo } from "@tauri-apps/api/event";
import { Bots } from "./Bots";
import { usePastaAberta } from "./janelas";
import { carregarBots } from "./robos";
import { TextoCortavel } from "./ui";
import "./App.css";

/** Pedido desta janela para a principal abrir um bot no terminal. */
export const EVENTO_BOT_NO_TERMINAL = "bot-no-terminal";

/** Janela só dos bots. Eles continuam rodando na principal. */
export function JanelaBots() {
  const [status, setStatus] = useState("");
  const root = usePastaAberta(setStatus);
  useEffect(() => {
    carregarBots().catch((e) => setStatus(String(e)));
  }, []);
  return (
    <div className="janela-terminais">
      <div className="pagina">
      <Bots
        root={root}
        onStatus={setStatus}
        onTerminal={(b) => {
          void emitTo("main", EVENTO_BOT_NO_TERMINAL, b);
          setStatus(`${b.config.nome} aberto no terminal do Icarus.`);
        }}
      />
      </div>
      <footer className="statusbar">
        <div className="statusbar-text">
          <TextoCortavel texto={status || root || ""} />
        </div>
      </footer>
    </div>
  );
}
