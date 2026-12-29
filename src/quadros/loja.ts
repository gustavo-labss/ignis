// Os quadros em uso: lê, grava, desfaz e roda as automações. As telas só mostram e pedem.
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { esteComputador } from "../computador";
import { botsAgora, inativo, pararBot, rodarBot, vencido, type Config } from "../robos";
import { juntando, participar } from "../sincronia";
import { rodarFluxo, type Maos, type Resultado, type Resultados } from "./fluxo";
import { ehBloco, formatarQuadro, lerQuadro, novoQuadro, type Gatilho, type Quadro, type Saida } from "./modelo";

export type Execucao = { desde: number; /** Etapas rodando agora. */ blocos: string[] };
export type Aviso = { id: number; quadro: string; titulo: string; texto: string };
type Loja = {
  /** null enquanto não foi lido. */
  quadros: Quadro[] | null;
  /** Arquivos que não deu para ler: ficam como estão no disco. */
  quebrados: string[];
  rodando: Record<string, Execucao>;
  resultados: Record<string, Resultados>;
  avisos: Aviso[];
};

const RESULTADOS = "ignis.quadros.resultados";
const GATILHOS = "ignis.quadros.gatilhos";
/** Do que uma etapa respondeu, quanto fica guardado para mostrar depois. */
const MAX_TEXTO = 6000;

const lerLocal = <T,>(chave: string, padrao: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(chave) ?? "null") as T) ?? padrao;
  } catch {
    return padrao;
  }
};
const gravarLocal = (chave: string, valor: unknown) => {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
  } catch {
    // Sem espaço no navegador: o resultado vale só nesta sessão.
  }
};

let loja: Loja = { quadros: null, quebrados: [], rodando: {}, resultados: lerLocal(RESULTADOS, {}), avisos: [] };
const ouvintes = new Set<() => void>();
const mudar = (parte: Partial<Loja>) => {
  loja = { ...loja, ...parte };
  ouvintes.forEach((f) => f());
};
export const useQuadros = () =>
  useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => loja,
  );
const achar = (id: string) => loja.quadros?.find((q) => q.id === id);

// ---------- O que o resto do IGNIS faz por uma automação ----------

export type Vizinhos = {
  onStatus: (msg: string) => void;
  novaTarefa: (titulo: string, descricao: string) => boolean;
  /** Uma anotação foi criada: a tela delas precisa reler. */
  onAnotou: () => void;
};
let vizinhos: Vizinhos | null = null;
export const ligarVizinhos = (v: Vizinhos) => void (vizinhos = v);
const dizer = (msg: string) => vizinhos?.onStatus(msg);

// ---------- Disco ----------

const ESPERA = 500;
const pendentes = new Map<string, number>();
const gravando = new Set<Promise<unknown>>();

function gravar(id: string) {
  window.clearTimeout(pendentes.get(id));
  pendentes.delete(id);
  const q = achar(id);
  if (!q) return;
  const p = invoke("quadro_save", { id, text: formatarQuadro(q) }).catch((e) => dizer(`Não consegui salvar o quadro: ${e}`));
  gravando.add(p);
  void p.finally(() => gravando.delete(p));
}
/** Grava já o que está esperando. */
export async function gravarQuadros() {
  [...pendentes.keys()].forEach(gravar);
  await Promise.all(gravando);
}

export async function carregarQuadros() {
  const lista = await invoke<{ id: string; texto: string }[]>("quadros_list");
  const quebrados: string[] = [];
  const quadros: Quadro[] = [];
  for (const { id, texto } of lista) {
    // O que está sendo mexido agora vale mais que o disco.
    const aqui = pendentes.has(id) && achar(id);
    if (aqui) {
      quadros.push(aqui);
      continue;
    }
    try {
      const lido = lerQuadro(id, texto);
      const antes = achar(id);
      if (antes && formatarQuadro(antes) === formatarQuadro(lido)) quadros.push(antes);
      else {
        // Mudou por fora: desfazer agora apagaria o que veio do outro computador.
        historia.delete(id);
        quadros.push(lido);
      }
    } catch {
      quebrados.push(id);
    }
  }
  mudar({ quebrados, quadros: quadros.sort((a, b) => b.em - a.em) });
}

participar({ gravar: gravarQuadros, reler: () => carregarQuadros() });

// ---------- Mudar, desfazer ----------

type Passado = { antes: Quadro[]; depois: Quadro[] };
const historia = new Map<string, Passado>();
const MAX_PASSOS = 100;

function trocar(q: Quadro) {
  mudar({ quadros: loja.quadros?.map((x) => (x.id === q.id ? q : x)) ?? null });
  window.clearTimeout(pendentes.get(q.id));
  pendentes.set(q.id, window.setTimeout(() => gravar(q.id), ESPERA));
}

/** Guarda como o quadro está, para o próximo Desfazer voltar aqui. Um arraste inteiro é um passo só. */
export function marcar(id: string) {
  const q = achar(id);
  if (!q) return;
  const h = historia.get(id) ?? { antes: [], depois: [] };
  if (h.antes[h.antes.length - 1] === q) return;
  historia.set(id, { antes: [...h.antes, q].slice(-MAX_PASSOS), depois: [] });
}

export function alterar(id: string, f: (q: Quadro) => Quadro, passo = true) {
  // Enquanto a sincronização grava, quem chega espera (são milissegundos).
  const espera = juntando();
  if (espera) return void espera.then(() => alterar(id, f, passo));
  const q = achar(id);
  const novo = q && f(q);
  if (!q || !novo || novo === q) return;
  if (passo) marcar(id);
  trocar({ ...novo, em: Date.now() });
}

function voltar(id: string, de: "antes" | "depois", para: "antes" | "depois") {
  const h = historia.get(id);
  const q = achar(id);
  if (!h || !q) return;
  let alvo = h[de].pop();
  // Um passo igual ao de agora (um clique que não moveu nada) não conta.
  while (alvo && alvo.itens === q.itens && alvo.ligacoes === q.ligacoes) alvo = h[de].pop();
  if (!alvo) return;
  h[para].push(q);
  trocar({ ...q, itens: alvo.itens, ligacoes: alvo.ligacoes, em: Date.now() });
}
export const desfazer = (id: string) => voltar(id, "antes", "depois");
export const refazer = (id: string) => voltar(id, "depois", "antes");

// ---------- Criar e excluir ----------

export async function criarQuadro(tipo: Quadro["tipo"]): Promise<string> {
  await juntando();
  const base = tipo === "automacao" ? "Nova automação" : "Novo desenho";
  const nomes = new Set(loja.quadros?.map((q) => q.nome));
  let nome = base;
  for (let n = 2; nomes.has(nome); n++) nome = `${base} ${n}`;
  const q = novoQuadro(tipo, nome);
  mudar({ quadros: [q, ...(loja.quadros ?? [])] });
  gravar(q.id);
  return q.id;
}

export async function excluirQuadro(id: string) {
  await gravarQuadros();
  pararFluxo(id);
  await invoke("quadro_trash", { id });
  const { [id]: _, ...resultados } = loja.resultados;
  gravarLocal(RESULTADOS, resultados);
  mudar({ resultados, quadros: loja.quadros?.filter((q) => q.id !== id) ?? null });
}
export async function restaurarQuadro(id: string) {
  await invoke("quadro_restore", { id });
  await carregarQuadros();
}

// ---------- Rodar ----------

const parados = new Set<string>();
/** Bots que cada automação está usando agora, para poder pará-los. */
const usando = new Map<string, Set<string>>();
let proximoAviso = 1;
export const fecharAviso = (id: number) => mudar({ avisos: loja.avisos.filter((a) => a.id !== id) });

async function entregar(q: Quadro, s: Saida, titulo: string, texto: string) {
  if (s.destino === "aviso") {
    mudar({ avisos: [...loja.avisos, { id: proximoAviso++, quadro: q.id, titulo, texto }].slice(-4) });
    return;
  }
  if (s.destino === "tarefa") {
    if (!vizinhos?.novaTarefa(titulo, texto)) throw new Error("O Kanban ainda não está pronto.");
    return;
  }
  await juntando();
  await invoke("note_save", { id: `${Date.now().toString(36)}q${Math.random().toString(36).slice(2, 6)}`, text: `${titulo}\n\n${texto}` });
  vizinhos?.onAnotou();
}

const maosDe = (q: Quadro): Maos => ({
  perguntar: async (id, pedido) => {
    const bot = botsAgora().find((b) => b.id === id);
    if (!bot) throw new Error("Este bot não existe mais. Escolha outro.");
    if (inativo(bot)) throw new Error(`${bot.config.nome} está inativo. ${inativo(bot)}`);
    const meus = usando.get(q.id) ?? new Set<string>();
    usando.set(q.id, meus.add(id));
    try {
      const e = await rodarBot(id, `automação ${q.nome}`, { pedido });
      if (!e) throw new Error(`${bot.config.nome} está ocupado com outra tarefa agora.`);
      return e;
    } finally {
      meus.delete(id);
    }
  },
  entregar: (s, titulo, texto) => entregar(q, s, titulo, texto),
});

const porRodando = (id: string, e: Execucao | null) => {
  const { [id]: _, ...resto } = loja.rodando;
  mudar({ rodando: e ? { ...resto, [id]: e } : resto });
};
const porResultado = (id: string, resultados: Resultados) => {
  const todos = { ...loja.resultados, [id]: resultados };
  gravarLocal(RESULTADOS, todos);
  mudar({ resultados: todos });
};

/** Roda a automação inteira ou, com `so`, uma etapa. */
export async function executarFluxo(id: string, so?: string): Promise<void> {
  const q = achar(id);
  if (!q || loja.rodando[id]) return;
  parados.delete(id);
  const desde = Date.now();
  if (!so) porResultado(id, {});
  porRodando(id, { desde, blocos: [] });
  const aoMudar = (bloco: string, r: Resultado | "rodando") => {
    const agora = loja.rodando[id]?.blocos.filter((b) => b !== bloco) ?? [];
    if (r === "rodando") return porRodando(id, { desde, blocos: [...agora, bloco] });
    porResultado(id, { ...loja.resultados[id], [bloco]: { ...r, texto: r.texto.slice(0, MAX_TEXTO) } });
    porRodando(id, { desde, blocos: agora });
  };
  try {
    const { ok } = await rodarFluxo(q, maosDe(q), { so, resultados: loja.resultados[id], parado: () => parados.has(id), aoMudar });
    dizer(parados.has(id) ? `${q.nome}: parada por você.` : ok ? `${q.nome} terminou.` : `${q.nome} não terminou: veja a etapa em vermelho.`);
  } finally {
    porRodando(id, null);
  }
}

export function pararFluxo(id: string) {
  if (!loja.rodando[id]) return;
  parados.add(id);
  usando.get(id)?.forEach((b) => void pararBot(b));
}

// ---------- Disparar sozinha ----------

/** Liga neste computador: com a mesma conta em dois, só um dispara. */
export async function ligarAutomacao(id: string, ligada: boolean) {
  const computador = ligada ? await esteComputador() : "";
  alterar(id, (q) => ({ ...q, ligada, computador }), false);
}

export const gatilhosDe = (q: Quadro) => q.itens.filter((i): i is Gatilho => ehBloco(i) && i.tipo === "gatilho" && i.quando !== "manual");
const comoBot = (g: Gatilho) => ({ gatilho: g.quando, hora: g.hora, cada: g.cada }) as Config;

type Marca = { ultimo?: number; head?: string };
let conferindo = false;
/** Uma volta do relógio: roda as automações ligadas aqui cujo horário venceu ou cuja pasta tem commit novo. */
export async function conferirAutomacoes(pastaAberta: string | null) {
  if (conferindo || !loja.quadros) return;
  conferindo = true;
  try {
    const computador = await esteComputador();
    const marcas = lerLocal<Record<string, Marca>>(GATILHOS, {});
    const vivas: Record<string, Marca> = {};
    const disparar: string[] = [];
    for (const q of loja.quadros) {
      if (!q.ligada || q.computador !== computador) continue;
      for (const g of gatilhosDe(q)) {
        // Mudar o horário é começar a contar de novo: um que já passou hoje não dispara na hora.
        const chave = [q.id, g.id, g.quando, g.hora, g.cada].join("|");
        const marca = (vivas[chave] = marcas[chave] ?? { ultimo: Date.now() });
        if (loja.rodando[q.id]) continue;
        if (g.quando === "commit") {
          const agente = q.itens.find((i) => i.tipo === "agente");
          const pasta = botsAgora().find((b) => b.id === (agente?.tipo === "agente" && agente.bot))?.config.pasta || pastaAberta;
          const head = pasta && (await invoke<string | null>("bot_head", { folder: pasta }));
          const agora = head && `${pasta}|${head}`;
          if (!agora || agora === marca.head) continue;
          if (marca.head?.startsWith(`${pasta}|`)) disparar.push(q.id);
          marca.head = agora;
        } else {
          const venceu = vencido(comoBot(g), marca, new Date());
          if (venceu === null) continue;
          marca.ultimo = venceu;
          disparar.push(q.id);
        }
      }
    }
    // Anotado antes de rodar: se o IGNIS fechar no meio, não repete sem fim.
    gravarLocal(GATILHOS, vivas);
    new Set(disparar).forEach((id) => void executarFluxo(id));
  } finally {
    conferindo = false;
  }
}
