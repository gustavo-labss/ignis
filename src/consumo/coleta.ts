// Pede ao Rust o consumo. A janela principal também pede sozinha: o Claude Code apaga as conversas
// antigas, e o total do dia precisa estar guardado antes, mesmo que ninguém abra a tela.
import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Consumo } from "./calculo";

const DE_HORA_EM_HORA = 3600_000;

export const lerConsumo = () => invoke<Consumo | null>("claude_consumo", { fuso: -new Date().getTimezoneOffset() });

export function useColetaDeConsumo() {
  useEffect(() => {
    // A tela mostra o erro quando é a pessoa que pede; em segundo plano, tenta de novo na próxima hora.
    const coletar = () => void lerConsumo().catch(() => {});
    coletar();
    const timer = window.setInterval(coletar, DE_HORA_EM_HORA);
    return () => window.clearInterval(timer);
  }, []);
}
