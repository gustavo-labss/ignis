import React from "react";
import ReactDOM from "react-dom/client";
import { JanelaTerminais, souJanelaDeTerminais } from "./JanelaTerminais";
import App from "./App";
import "./neo.css";
import "./Telas.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {souJanelaDeTerminais() ? <JanelaTerminais /> : <App />}
  </React.StrictMode>,
);
