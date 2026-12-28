import { invoke } from "@tauri-apps/api/core";

let nome: Promise<string> | null = null;
/** Nome deste computador, como aparece para os outros da mesma conta. */
export const esteComputador = () => (nome ??= invoke<{ computador: string }>("conta_estado").then((e) => e.computador));
