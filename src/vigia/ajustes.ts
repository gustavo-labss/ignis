// Os ajustes do vigia, deste computador. Lidos a cada volta: mudados em outra janela, já valem na próxima.
import { PADRAO, type Ajustes } from "./regras";

const CHAVE = "ignis.vigia";

export function lerAjustes(): Ajustes {
  try {
    return { ...PADRAO, ...JSON.parse(localStorage.getItem(CHAVE) ?? "{}") };
  } catch {
    return PADRAO;
  }
}

export function gravarAjustes(parte: Partial<Ajustes>): Ajustes {
  const novos = { ...lerAjustes(), ...parte };
  try {
    localStorage.setItem(CHAVE, JSON.stringify(novos));
  } catch {
    // Sem armazenamento, vale o padrão.
  }
  return novos;
}
