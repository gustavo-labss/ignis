/** Telas que abrem na janela delas (as mesmas de TELAS, em src-tauri/src/janelas.rs). Terminais e Bots têm comando próprio. */
export const TELAS_SOLTAS = ["editor", "graph", "kanban", "notas", "quadros"] as const;
export type TelaSolta = (typeof TELAS_SOLTAS)[number];
export const ehTelaSolta = (id: string): id is TelaSolta => (TELAS_SOLTAS as readonly string[]).includes(id);
