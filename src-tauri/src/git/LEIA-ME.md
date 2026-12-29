# Git da tela nova: dados para a interface

Três comandos, todos só de leitura, no repositório escolhido na tela. Erro vem como texto.

```ts
invoke<Resumo>("git_resumo")
invoke<Refs>("git_refs")
invoke<Historico>("git_historico", { pular: 0, limite: 300, filtro: null }) // todos opcionais
```

```ts
type Resumo = {
  repo: string;             // conferir antes de qualquer ação
  branch: string | null;    // null: fora de branch
  head: string | null;      // null: nenhum commit ainda
  upstream: string | null;
  gone: boolean;            // a branch do servidor sumiu
  ahead: number; behind: number;
  toPush: number;           // contador do Push, com ou sem upstream
  remotes: string[];        // vazio: não há para onde enviar
  main: string | null;      // principal: "origin/main"
  operation: "merge" | "rebase" | "cherry-pick" | "revert" | null;
  total: number;            // arquivos alterados; `files` para em 2000
  files: {
    path: string;           // a partir da raiz do repositório, com "/"
    oldPath: string | null; // renomeado ou copiado
    st: "M" | "A" | "D" | "R" | "C" | "U";
    staged: boolean; unstaged: boolean; untracked: boolean; conflict: boolean;
    add: number | null; del: number | null; // null: binário ou grande demais
  }[];
};

type Refs = {
  repo: string;
  main: string | null;
  branches: {               // da mexida por último para a mais antiga
    ref: string;            // "refs/remotes/origin/x": identifica a branch
    name: string;           // "x" ou "origin/x"
    short: string;          // "x"
    remote: string | null;  // "origin"; null nas locais
    sha: string; current: boolean;
    upstream: string | null; gone: boolean;
    ahead: number; behind: number;                    // contra o upstream
    aheadMain: number | null; behindMain: number | null;
    state: "principal" | "aberta" | "juntada" | "semCommits" | null;
    date: string; author: string; subject: string;
    worktree: string | null; // pasta onde está aberta
  }[];
  tags: { name: string; sha: string; date: string }[];             // até 1000
  stashes: { sha: string; index: number; message: string; date: string }[];
};

type Historico = {
  repo: string;
  commits: {
    sha: string; parents: string[]; author: string;
    date: string; message: string;          // message é só a primeira linha
    refs: { name: string; type: "branch" | "remote" | "tag"; head: boolean }[];
  }[];
  hasMore: boolean;                          // pedir o resto com `pular`
};
```

- `filtro` é uma lista de `Refs.branches[].ref` (até 100). Sem ele, vêm branches, remotas, tags e HEAD; stash não entra.
- A linha "alterações sem commit" do grafo sai de `git_resumo` (`total` e `head`); não vem no histórico.
- Uma branch local e a remota de mesmo nome vêm como duas etiquetas; a tela junta se quiser.
- `git_log`, `git_graph` e os outros comandos antigos continuam como estavam.
- Ainda não há: arquivos de um commit, branch ou stash, nem diff (próxima etapa).
