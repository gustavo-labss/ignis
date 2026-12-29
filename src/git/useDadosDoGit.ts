// Tudo o que a tela de Git lê do backend. Com a tela escondida, nada é lido.
import { useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useLeitura } from "../useLeitura";
import { lerGrafo } from "./historico";
import { juntarBranches, type Ambiente, type ArvoreDoAmbiente } from "./lista";
import { parseGitStatus } from "./status";
import type { Pr, Worktree } from "./tipos";

/** Commits lidos por vez e o máximo que o backend manda. */
const PASSO_COMMITS = 300;
const MAXIMO_COMMITS = 5000;
/** PRs lidos por vez. */
const PASSO_PRS = 30;
const MAXIMO_PRS = 300;

export function useDadosDoGit(root: string, version: number, ativo: boolean) {
  /** Cada "Atualizar" soma um e relê tudo. */
  const [recarga, setRecarga] = useState(0);
  const [limite, setLimite] = useState(PASSO_COMMITS);
  const [limitePrs, setLimitePrs] = useState(PASSO_PRS);
  const gatilho = `${version}|${recarga}`;

  const grafo = useLeitura<string>(`grafo|${root}`, () => invoke("git_graph", { limit: limite }), `${gatilho}|${limite}`, ativo);
  const status = useLeitura<string>(`status|${root}`, () => invoke("git_status"), gatilho, ativo);
  const envs = useLeitura<Ambiente[]>(`ambientes|${root}`, () => invoke("git_envs"), gatilho, ativo);
  const ambientes = useMemo(() => envs.dados ?? [], [envs.dados]);
  const ids = ambientes.map((a) => a.id).join();
  const arvores = useLeitura<(ArvoreDoAmbiente | null)[]>(
    `arvores|${root}|${ids}`,
    () => Promise.all(ambientes.map((a) => invoke<ArvoreDoAmbiente>("git_env_tree", { env: a.id }).catch(() => null))),
    gatilho,
    ativo && !!ids,
  );
  // Os PRs usam a rede: só ao abrir o repositório, pedir mais ou clicar em Atualizar.
  const prs = useLeitura<string>(`prs|${root}`, () => invoke("pr_list", { limit: limitePrs }), `${limitePrs}|${recarga}`, ativo);
  const worktrees = useLeitura<Worktree[]>(`worktrees|${root}`, () => invoke("git_worktrees"), gatilho, ativo);

  const commits = useMemo(() => lerGrafo(String(grafo.dados ?? "")), [grafo.dados]);
  const situacao = useMemo(() => (status.dados === undefined ? null : parseGitStatus(String(status.dados))), [status.dados]);
  const branches = useMemo(
    () => juntarBranches(ambientes, arvores.dados ?? [], commits, situacao?.atual ?? null),
    [ambientes, arvores.dados, commits, situacao?.atual],
  );
  const listaDePrs = useMemo(() => (prs.dados ? (JSON.parse(prs.dados) as Pr[]) : []), [prs.dados]);
  // Veio menos do que foi pedido: o histórico acabou.
  const lidos = grafo.dados ? String(grafo.dados).split("\n").filter(Boolean).length : 0;

  return {
    erro: grafo.erro,
    carregando: grafo.dados === undefined,
    lendo: grafo.lendo,
    commits,
    situacao,
    ambientes,
    branches,
    prs: listaDePrs,
    erroDosPrs: prs.erro,
    lendoPrs: prs.lendo,
    lidosPrs: prs.dados !== undefined,
    temMaisPrs: listaDePrs.length >= limitePrs && limitePrs < MAXIMO_PRS,
    maisPrs: () => setLimitePrs((n) => Math.min(MAXIMO_PRS, n + PASSO_PRS)),
    worktrees: worktrees.dados ?? [],
    erroDasWorktrees: worktrees.erro,
    relerWorktrees: worktrees.reler,
    temMais: lidos >= limite && limite < MAXIMO_COMMITS,
    mais: () => setLimite((n) => Math.min(MAXIMO_COMMITS, n + PASSO_COMMITS)),
    recarga,
    atualizar: () => setRecarga((n) => n + 1),
  };
}

export type DadosDoGit = ReturnType<typeof useDadosDoGit>;
