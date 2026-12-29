// O que o backend devolve e o que está escolhido na tela de Git.

export type Pr = {
  number: number;
  title: string;
  headRefName: string;
  baseRefName: string;
  isDraft: boolean;
  state: "OPEN" | "CLOSED" | "MERGED";
  url: string;
  author: { login: string } | null;
};

export type ArquivoDoPr = { path: string; additions?: number; deletions?: number };

/** Uma worktree como o backend (`git_worktrees`) devolve. */
export type Worktree = {
  path: string;
  name: string;
  branch: string | null;
  head: string;
  detached: boolean;
  bare: boolean;
  locked: boolean;
  prunable: boolean;
  is_current: boolean;
  env: string | null;
  terminals: string[];
};

/** Parte lenta de uma worktree, pedida só para a escolhida. */
export type DetalheDaWorktree = { path: string; changes: number; base: string | null; ahead: number | null };

/** Linhas de um arquivo numa branch, contra a principal (`git_branch_diffs`). */
export type ArquivoDaBranch = { branch: string; path: string; added: number; removed: number };

export type Selecao =
  | { tipo: "alteracoes" }
  | { tipo: "commit"; sha: string }
  | { tipo: "branch"; nome: string }
  | { tipo: "pr"; numero: number }
  | { tipo: "worktree"; caminho: string };

export type EstadoDoPr = "aberto" | "rascunho" | "mesclado" | "fechado";

export function estadoDoPr(pr: Pr): EstadoDoPr {
  if (pr.state === "MERGED") return "mesclado";
  if (pr.state === "CLOSED") return "fechado";
  return pr.isDraft ? "rascunho" : "aberto";
}

export const PR_ESTADO = {
  aberto: { texto: "Aberto", icone: "pr-aberto" },
  rascunho: { texto: "Rascunho", icone: "pr-rascunho" },
  mesclado: { texto: "Mesclado", icone: "pr-mesclado" },
  fechado: { texto: "Fechado", icone: "fechar" },
} as const;
