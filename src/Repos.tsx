import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { contarAsJanelas, useDadosDeFora } from "./entreJanelas";
import { useEvento } from "./janelas";

export type Repo = { path: string; name: string; worktree: boolean };

const chave = (root: string) => `ignis.repo:${root}`;

/** O repositório escolhido por último nesta pasta. */
export const repoEscolhido = (root: string) => localStorage.getItem(chave(root));

/** Acha os repositórios da pasta aberta e já deixa um em uso: o último escolhido nela ou o primeiro. */
export async function prepararRepos(root: string): Promise<{ repos: Repo[]; repo: string | null }> {
  try {
    const repos = await invoke<Repo[]>("git_repos");
    const salvo = repoEscolhido(root);
    const repo = (repos.find((r) => r.path === salvo) ?? repos[0])?.path ?? null;
    if (repo) await invoke("git_select_repo", { path: repo });
    return { repos, repo };
  } catch {
    // Sem Git a pasta abre do mesmo jeito.
    return { repos: [], repo: null };
  }
}

/** Os repositórios da pasta aberta, para uma janela separada. A escolha é uma só: mudar numa muda nas outras. */
export function useRepositorios(root: string) {
  const [achados, setAchados] = useState<{ repos: Repo[]; repo: string | null }>({ repos: [], repo: null });
  const setRepo = (repo: string) => setAchados((a) => ({ ...a, repo }));
  const preparar = (pasta: string) => void prepararRepos(pasta).then(setAchados);
  useEffect(() => preparar(root), [root]);
  // A mesma pasta, recarregada na principal.
  useEvento<string>("workspace-changed", preparar);
  useDadosDeFora((assunto) => {
    const repo = repoEscolhido(root);
    if (assunto === "repo" && repo) setRepo(repo);
  });
  return { ...achados, setRepo };
}

type Props = {
  root: string;
  repos: Repo[];
  valor: string;
  onMudar: (path: string) => void;
  onStatus: (msg: string) => void;
};

/** Escolha do repositório que o painel do Git, o Grafo e os PRs mostram. */
export function RepoSelect({ root, repos, valor, onMudar, onStatus }: Props) {
  const mudar = async (path: string) => {
    try {
      await invoke("git_select_repo", { path });
      localStorage.setItem(chave(root), path);
      onMudar(path);
      contarAsJanelas("repo");
    } catch (e) {
      onStatus(String(e));
    }
  };
  const opcoes = (worktree: boolean) =>
    repos
      .filter((r) => r.worktree === worktree)
      .map((r) => (
        <option key={r.path} value={r.path}>
          {r.name}
        </option>
      ));
  return (
    <label className="repo-select">
      <span className="ui-rotulo">Repositório</span>
      <select className="seletor" value={valor} onChange={(e) => mudar(e.target.value)}>
        {opcoes(false)}
        {repos.some((r) => r.worktree) && <optgroup label="Worktrees">{opcoes(true)}</optgroup>}
      </select>
    </label>
  );
}
