// Regras do grafo, sem tela: lê a saída de `git_graph`, põe cada commit numa trilha (a principal na primeira),
// desenha os caminhos e responde o que a busca e o filtro de ambiente pedem. Sem imports, para os testes.

export type Etiqueta = {
  nome: string;
  tipo: "branch" | "tag";
  /** Branch que existe neste computador. */
  local: boolean;
  /** Branch que existe no servidor (origin). */
  remota: boolean;
  /** A branch em que você está. */
  atual: boolean;
};

export type Commit = {
  sha: string;
  pais: string[];
  autor: string;
  data: string;
  assunto: string;
  etiquetas: Etiqueta[];
  /** A linha "sem commit": quantos arquivos estão alterados. */
  semCommit?: number;
};

/** O "commit" que representa o que ainda não foi guardado. */
export const SEM_COMMIT = "sem-commit";

export const ehPrincipal = (nome: string) => nome === "main" || nome === "master";

/** Lê `git log --format=%H␟%P␟%D␟%an␟%aI␟%s` (campos separados por \x1f). O stash fica de fora. */
export function lerGrafo(raw: string): Commit[] {
  const stash = new Set<string>();
  const commits: Commit[] = [];
  for (const linha of raw.split("\n")) {
    const [sha = "", pais = "", enfeites = "", autor = "", data = "", ...resto] = linha.trim().split("\x1f");
    if (!sha) continue;
    const etiquetas = new Map<string, Etiqueta>();
    for (let d of enfeites.split(", ")) {
      d = d.trim();
      const atual = d.startsWith("HEAD -> ");
      if (atual) d = d.slice("HEAD -> ".length);
      if (!d) continue;
      if (d === "refs/stash") {
        stash.add(sha);
        continue;
      }
      if (d.startsWith("tag: ")) {
        const nome = d.slice("tag: ".length);
        etiquetas.set(`t:${nome}`, { nome, tipo: "tag", local: false, remota: false, atual: false });
        continue;
      }
      const remota = d.startsWith("origin/");
      const nome = remota ? d.slice("origin/".length) : d;
      if (remota && nome === "HEAD") continue;
      const e = etiquetas.get(nome) ?? { nome, tipo: "branch" as const, local: false, remota: false, atual: false };
      if (remota) e.remota = true;
      else e.local = true;
      // "HEAD" sozinho: nenhuma branch, parado neste commit.
      if (atual || d === "HEAD") e.atual = true;
      etiquetas.set(nome, e);
    }
    commits.push({
      sha,
      pais: pais.split(" ").filter(Boolean),
      autor,
      data,
      assunto: resto.join("\x1f"),
      etiquetas: [...etiquetas.values()].sort((a, b) => Number(b.atual) - Number(a.atual) || Number(a.tipo === "tag") - Number(b.tipo === "tag")),
    });
  }
  if (!stash.size) return commits;
  // O stash vem com commits de apoio (o preparado e os arquivos novos), que são os pais depois do primeiro.
  const fora = new Set(stash);
  for (const c of commits) if (stash.has(c.sha)) c.pais.slice(1).forEach((p) => fora.add(p));
  return commits.filter((c) => !fora.has(c.sha));
}

/** Com arquivos alterados, o que falta guardar aparece como uma linha acima do commit em que você está. */
export function comAlteracoes(commits: Commit[], quantos: number): Commit[] {
  const atual = quantos > 0 && commits.find((c) => c.etiquetas.some((e) => e.atual));
  if (!atual) return commits;
  const assunto = quantos === 1 ? "1 arquivo alterado, sem commit" : `${quantos} arquivos alterados, sem commit`;
  return [{ sha: SEM_COMMIT, pais: [atual.sha], autor: "", data: "", assunto, etiquetas: [], semCommit: quantos }, ...commits];
}

/** Tudo o que se alcança a partir das pontas, entre os commits carregados. */
export function alcance(commits: Commit[], pontas: string[]): Set<string> {
  const porSha = new Map(commits.map((c) => [c.sha, c]));
  const vistos = new Set<string>();
  const fila = [...pontas];
  while (fila.length) {
    const sha = fila.pop()!;
    const c = porSha.get(sha);
    if (!c || vistos.has(sha)) continue;
    vistos.add(sha);
    fila.push(...c.pais);
  }
  return vistos;
}

/** O commit em que está a branch: a cópia daqui ou, sem ela, a do servidor. */
export function pontaDe(commits: Commit[], nome: string): string | undefined {
  let doServidor: string | undefined;
  for (const c of commits) {
    const e = c.etiquetas.find((x) => x.tipo === "branch" && x.nome === nome);
    if (e?.local) return c.sha;
    if (e) doServidor ??= c.sha;
  }
  return doServidor;
}

/** Só o que faz parte das branches pedidas (o ambiente escolhido e a principal). */
export function filtrarBranches(commits: Commit[], nomes: string[]): Commit[] {
  const pontas = commits.filter((c) => c.etiquetas.some((e) => e.tipo === "branch" && nomes.includes(e.nome))).map((c) => c.sha);
  if (!pontas.length) return commits;
  const fica = alcance(commits, pontas);
  return commits.filter((c) => fica.has(c.sha));
}

export type No = { linha: number; coluna: number; cor: number; trilha: number };
export type Ligacao = {
  deLinha: number;
  deColuna: number;
  /** Coluna em que o caminho desce. */
  coluna: number;
  ateLinha: number;
  ateColuna: number;
  cor: number;
  trilha: number;
  semCommit: boolean;
};
export type Desenho = { nos: No[]; ligacoes: Ligacao[]; colunas: number; indice: Map<string, number> };

/** Distribui os commits (do mais novo ao mais antigo) em trilhas. A principal fica sempre na coluna 0. */
export function desenhar(commits: Commit[], pontaDaPrincipal?: string, cores = 8): Desenho {
  const indice = new Map(commits.map((c, i) => [c.sha, i]));
  type Trilha = { sha: string; cor: number; id: number; ligacoes: Ligacao[] };
  const trilhas: (Trilha | null)[] = [];
  const ligacoes: Ligacao[] = [];
  const nos: No[] = [];
  let proxima = 0;
  let vez = 0;
  let maior = 0;
  const abrir = (sha: string, coluna: number) => {
    let cor = 0;
    if (proxima) {
      const emUso = new Set(trilhas.map((t) => t?.cor));
      for (let k = 0; k < cores - 1; k++) {
        cor = 1 + (vez++ % (cores - 1));
        if (!emUso.has(cor)) break;
      }
    }
    maior = Math.max(maior, coluna);
    return (trilhas[coluna] = { sha, cor, id: proxima++, ligacoes: [] });
  };
  const livre = (de: number) => {
    let c = de;
    while (trilhas[c]) c++;
    return c;
  };
  const temPrincipal = !!pontaDaPrincipal && indice.has(pontaDaPrincipal);
  if (temPrincipal) abrir(pontaDaPrincipal!, 0);
  else proxima = 1;

  commits.forEach((c, linha) => {
    const esperando: number[] = [];
    trilhas.forEach((t, i) => t?.sha === c.sha && esperando.push(i));
    const coluna = esperando.length ? esperando[0] : livre(temPrincipal ? 1 : 0);
    const trilha = esperando.length ? trilhas[coluna]! : abrir(c.sha, coluna);
    for (const i of esperando) {
      for (const l of trilhas[i]!.ligacoes) {
        l.ateLinha = linha;
        l.ateColuna = coluna;
      }
    }
    nos.push({ linha, coluna, cor: trilha.cor, trilha: trilha.id });
    const ligar = (t: Trilha, por: number) => {
      const l: Ligacao = {
        deLinha: linha,
        deColuna: coluna,
        coluna: por,
        // Pai que não foi carregado: a linha segue até o fim.
        ateLinha: commits.length,
        ateColuna: por,
        cor: t.cor,
        trilha: t.id,
        semCommit: c.semCommit !== undefined,
      };
      ligacoes.push(l);
      t.ligacoes.push(l);
    };
    // Os outros pais entram antes de liberar as trilhas desta linha, para as curvas não se sobreporem.
    for (const pai of c.pais.slice(1)) {
      let i = trilhas.findIndex((t, k) => t?.sha === pai && k !== coluna);
      if (i < 0) {
        i = livre(coluna + 1);
        abrir(pai, i);
      }
      ligar(trilhas[i]!, i);
    }
    for (const i of esperando.slice(1)) trilhas[i] = null;
    if (c.pais.length) {
      trilha.sha = c.pais[0];
      trilha.ligacoes = [];
      ligar(trilha, coluna);
    } else trilhas[coluna] = null;
  });
  return { nos, ligacoes, colunas: maior + 1, indice };
}

/**
 * Caminho de uma ligação em SVG: sai de lado na linha do filho, desce pela trilha e entra de lado na linha do
 * pai, com os cantos arredondados. O pai fica sempre abaixo.
 */
export function caminho(x1: number, y1: number, xTrilha: number, x2: number, y2: number, raio: number): string {
  let d = `M ${x1} ${y1}`;
  if (xTrilha !== x1) {
    const lado = Math.sign(xTrilha - x1);
    const r = Math.min(raio, Math.abs(xTrilha - x1));
    d += ` H ${xTrilha - lado * r} Q ${xTrilha} ${y1} ${xTrilha} ${y1 + r}`;
  }
  if (xTrilha === x2) return `${d} V ${y2}`;
  const lado = Math.sign(x2 - xTrilha);
  const r = Math.min(raio, Math.abs(x2 - xTrilha));
  return `${d} V ${y2 - r} Q ${xTrilha} ${y2} ${xTrilha + lado * r} ${y2} H ${x2}`;
}

/** Linhas do grafo que a busca acha: assunto, autor, código, etiquetas e o número do PR da branch. */
export function achar(commits: Commit[], busca: string, prs: Record<string, number> = {}): number[] {
  const termo = busca.trim().toLowerCase();
  if (!termo) return [];
  const achados: number[] = [];
  commits.forEach((c, i) => {
    const texto = [c.assunto, c.autor, c.sha, ...c.etiquetas.flatMap((e) => [e.nome, prs[e.nome] ? `#${prs[e.nome]}` : ""])];
    if (texto.join("\n").toLowerCase().includes(termo)) achados.push(i);
  });
  return achados;
}

export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? "?") + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
}
