// Primeiro de todos: copia as chaves `icarus.*` e `minicode.*` antes que os módulos abaixo leiam.
import "./migracao";
import "./letra.css";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { JanelaBots } from "./JanelaBots";
import { JanelaTerminais } from "./JanelaTerminais";
import { janelaAtual, type NomeDaJanela } from "./janelas";
import "./neo.css";
import "./Telas.css";
import "./rolagem.css";

const JANELAS: Record<NomeDaJanela, () => React.JSX.Element> = { main: App, terminais: JanelaTerminais, bots: JanelaBots };
const Janela = JANELAS[janelaAtual()] ?? App;

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <Janela />
  </React.StrictMode>,
);
