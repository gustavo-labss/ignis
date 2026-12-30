// Quais grupos da lista de bots estão recolhidos. Fica guardado: fechar e abrir o app mantém cada um como estava.
import { useState } from "react";

const KEY = "ignis.bots.recolhidos";

/** Alterna um grupo: entra na lista se estava aberto, sai se estava recolhido. */
export const comGrupo = (fechados: readonly string[], grupo: string): string[] =>
  fechados.includes(grupo) ? fechados.filter((g) => g !== grupo) : [...fechados, grupo];

export function lerFechados(): string[] {
  try {
    const salvo: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(salvo) ? salvo.filter((g): g is string => typeof g === "string") : [];
  } catch {
    return [];
  }
}

export function guardarFechados(fechados: readonly string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(fechados));
  } catch {
    // Sem armazenamento, vale só até fechar.
  }
}

/** O estado dos grupos recolhidos, já gravado a cada clique. */
export function useGruposFechados() {
  const [fechados, setFechados] = useState(lerFechados);
  return {
    fechado: (grupo: string) => fechados.includes(grupo),
    alternar: (grupo: string) =>
      setFechados((atual) => {
        const novo = comGrupo(atual, grupo);
        guardarFechados(novo);
        return novo;
      }),
  };
}
