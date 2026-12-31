// Primeiro de todos: copia as chaves `icarus.*` e `minicode.*` antes que os módulos abaixo leiam.
import "./migracao";
import "./letra.css";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { JanelaBots } from "./JanelaBots";
import { JanelaDeTela } from "./JanelaDeTela";
import { JanelaTerminais } from "./JanelaTerminais";
import { acompanharContas } from "./contasClaude";
import { janelaAtual, telaDaqui } from "./janelas";
import { TelaDeErro } from "./TelaDeErro";
import "./neo.css";
import "./Telas.css";
import "./rolagem.css";

// Qual conta do Claude está em uso vale para a janela inteira, então ela é lida antes da primeira tela.
acompanharContas();

const JANELAS: Partial<Record<string, () => React.JSX.Element>> = { main: App, terminais: JanelaTerminais, bots: JanelaBots };
const Janela = telaDaqui() ? JanelaDeTela : (JANELAS[janelaAtual()] ?? App);

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <TelaDeErro>
      <Janela />
    </TelaDeErro>
  </React.StrictMode>,
);
