import { useEffect, useState } from "react";
import { emitTo } from "@tauri-apps/api/event";
import { Bots } from "./Bots";
import { usePastaAberta } from "./janelas";
import { ouvirPedidosDeBot, type PedidoDeBot } from "./pedidoDeBot";
import { carregarBots } from "./robos";
import { TextoCortavel } from "./ui";
import "./App.css";

/** Pedido desta janela para a principal abrir um bot no terminal. */
export const EVENTO_BOT_NO_TERMINAL = "bot-no-terminal";

/** Janela só dos bots. Eles continuam rodando na principal. */
export function JanelaBots() {
  const [status, setStatus] = useState("");
  const [pedido, setPedido] = useState<PedidoDeBot | null>(null);
  const root = usePastaAberta(setStatus);
  useEffect(() => {
    carregarBots().catch((e) => setStatus(String(e)));
  }, []);
  // Que bot mostrar, a pedido da principal: o "Responder" de uma pendência e o bloco de bot de um quadro
  // chegam aqui. O pedido feito enquanto esta janela nascia espera por ela.
  useEffect(() => ouvirPedidosDeBot(setPedido), []);
  return (
    <div className="janela-terminais">
      <div className="pagina">
      <Bots
        root={root}
        pedido={pedido}
        onStatus={setStatus}
        onTerminal={(b) => {
          void emitTo("main", EVENTO_BOT_NO_TERMINAL, b);
          setStatus(`${b.config.nome} aberto no terminal do IGNIS.`);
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
