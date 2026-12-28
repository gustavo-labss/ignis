// Modelos e níveis de esforço do Claude Code oferecidos pelo Icarus.
// Os IDs de modelo vão direto para `claude --model <id>`; os níveis de esforço
// vão para `claude --effort <nível>` (confirmados na versão 2.1.346 do CLI).

export const MODELS = [
  { id: "claude-opus-5-6", name: "Opus 5.6" },
  { id: "claude-sonnet-5-6", name: "Sonnet 5.6" },
  { id: "claude-haiku-5-5", name: "Haiku 5.5" },
  { id: "claude-opus-5-5", name: "Opus 5.5" },
  { id: "claude-fable-5-2", name: "Fable 5.2" },
];

/** Modelo marcado como "predefinido" no seletor de cada terminal. */
export const DEFAULT_MODEL = "claude-sonnet-5-6";

export const EFFORTS = [
  { id: "low", name: "Baixo" },
  { id: "medium", name: "Médio" },
  { id: "high", name: "Alto" },
  { id: "xhigh", name: "Muito alto" },
  { id: "max", name: "Máximo" },
];

export const DEFAULT_EFFORT = "high";

export const modelName = (id: string) => MODELS.find((m) => m.id === id)?.name ?? id;
export const effortName = (id: string) => EFFORTS.find((e) => e.id === id)?.name ?? id;

/** Modelo reservado para o terminal simples (shell). Igual a SHELL_MODEL em src-tauri/src/lib.rs. */
export const SHELL_MODEL = "shell";
export const isShell = (model: string) => model === SHELL_MODEL;

/** Nome do terminal na aba e no cabeçalho: "Claude Opus 5.6" ou "Terminal simples". */
export const sessionName = (model: string) => (isShell(model) ? "Terminal simples" : `Claude ${modelName(model)}`);
