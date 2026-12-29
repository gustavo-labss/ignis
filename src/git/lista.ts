// A lista da tela de Git: junta as branches de cada ambiente (contas feitas pelo Git, no Rust) com as que
// aparecem no grafo. Sem imports, para os testes.

export type Ambiente = { id: string; label: string; name: string };

/** Uma branch filha como `git_env_tree` devolve. */
export type Filha = {
  name: string;
  date: string;
  author: string;
  subject: string;
  ahead: number;
  state: "aberta" | "juntada" | "igual";
  local: boolean;
  remote: boolean;
  pr: number | null;
};
export type ArvoreDoAmbiente = { total: number; children: Filha[] };

type CommitComEtiquetas = {
  autor: string;
  data: string;
  assunto: string;
  etiquetas: { nome: string; tipo: string; local: boolean; remota: boolean; atual: boolean }[];
};

export type BranchDaLista = {
  nome: string;
  atual: boolean;
  local: boolean;
  remota: boolean;
  /** Ambiente dela (id); null quando não dá para saber. */
  ambiente: string | null;
  /** Nome da branch do ambiente com que foi comparada. */
  base: string | null;
  /** "ambiente" é a própria dev, release ou main. */
  situacao: "ambiente" | "aberta" | "juntada" | "igual" | null;
  aFrente: number;
  pr: number | null;
  assunto: string;
  autor: string;
  data: string;
};

export function juntarBranches(
  ambientes: Ambiente[],
  arvores: (ArvoreDoAmbiente | null)[],
  commits: CommitComEtiquetas[],
  atual: string | null,
): BranchDaLista[] {
  const todas = new Map<string, BranchDaLista>();
  const nova = (nome: string): BranchDaLista => ({
    nome,
    atual: nome === atual,
    local: false,
    remota: false,
    ambiente: null,
    base: null,
    situacao: null,
    aFrente: 0,
    pr: null,
    assunto: "",
    autor: "",
    data: "",
  });
  ambientes.forEach((a, i) => {
    for (const f of arvores[i]?.children ?? []) {
      if (todas.has(f.name)) continue;
      todas.set(f.name, {
        ...nova(f.name),
        local: f.local,
        remota: f.remote,
        ambiente: a.id,
        base: a.name,
        situacao: f.state,
        aFrente: f.ahead,
        pr: f.pr,
        assunto: f.subject,
        autor: f.author,
        data: f.date,
      });
    }
  });
  // As dos ambientes e o que o Git não classificou vêm das etiquetas do grafo.
  for (const c of commits) {
    for (const e of c.etiquetas) {
      if (e.tipo !== "branch" || e.nome === "HEAD") continue;
      const b = todas.get(e.nome) ?? { ...nova(e.nome), assunto: c.assunto, autor: c.autor, data: c.data };
      b.local ||= e.local;
      b.remota ||= e.remota;
      todas.set(e.nome, b);
    }
  }
  for (const a of ambientes) {
    const b = todas.get(a.name) ?? nova(a.name);
    todas.set(a.name, { ...b, ambiente: a.id, base: null, situacao: "ambiente" });
  }
  // A atual primeiro, depois a principal, os outros ambientes, o que está em andamento e o resto.
  const ordem = (b: BranchDaLista) => (b.atual ? 0 : b.ambiente === "main" && b.situacao === "ambiente" ? 1 : b.situacao === "ambiente" ? 2 : b.situacao === "aberta" ? 3 : 4);
  return [...todas.values()].sort((a, b) => ordem(a) - ordem(b) || b.data.localeCompare(a.data) || a.nome.localeCompare(b.nome));
}

export function situacaoEmTexto(b: BranchDaLista): string {
  if (b.situacao === "ambiente") return b.ambiente === "main" ? "Branch principal" : "Branch de ambiente";
  if (b.situacao === "juntada") return `Já está na ${b.base}`;
  if (b.situacao === "igual") return "Sem commits próprios";
  if (b.situacao === "aberta") return `${b.aFrente} ${b.aFrente === 1 ? "commit" : "commits"} fora da ${b.base}`;
  return "Não sei dizer";
}
