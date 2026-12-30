// Os quadros em uso: lê, grava, desfaz e roda as automações. As telas só mostram e pedem.
// Cada janela mexe e grava; quem roda, e guarda o que rodou, é sempre a principal.
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { esteComputador } from "../computador";
import { botOcupado, botsAgora, inativo, pararBot, rodarBot, vencido, type Config } from "../robos";
import { naJanelaPrincipal } from "../janelas";
import { canal, naPrincipal } from "../ponte";
import { juntando, participar } from "../sincronia";
import { rodarPronta } from "./prontasMaos";
import { quadroPronto, DAS_PRONTAS } from "./prontas";
import { primeiroBot, rodarFluxo, type Maos, type Resultado, type Resultados } from "./fluxo";
import { alcance, ehBloco, formatarQuadro, lerQuadro, novoQuadro, type Gatilho, type Pronta, type Quadro, type Saida } from "./modelo";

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
/** Do que uma etapa respondeu, quanto fica guardado depois de fechar. Nesta sessão fica tudo. */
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
  if (parte.rodando || parte.resultados || parte.avisos) espalhar(andamento());
};
type Andamento = Pick<Loja, "rodando" | "resultados" | "avisos">;
const andamento = (): Andamento => ({ rodando: loja.rodando, resultados: loja.resultados, avisos: loja.avisos });
let recebeu = false;
const espalhar = canal<Andamento>("quadros", (a) => {
  recebeu = true;
  mudar(a);
});
/** Uma janela que acabou de abrir pergunta como as coisas estão. */
const perguntarAndamento = naPrincipal("andamentoDosQuadros", async () => andamento());
if (!naJanelaPrincipal) void perguntarAndamento().then((a) => !recebeu && mudar(a)).catch(() => {});
export const useQuadros = () =>
  useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => loja,
  );
const achar = (id: string) => loja.quadros?.find((q) => q.id === id);
/** As automações que estão rodando agora, pelo nome. Fora do React, para o fechamento do app. */
export const quadrosRodando = () => Object.keys(loja.rodando).map((id) => ({ id, nome: achar(id)?.nome ?? "Automação" }));

// ---------- O que o resto do IGNIS faz por uma automação ----------

export type Vizinhos = {
  onStatus: (msg: string) => void;
  novaTarefa: (titulo: string, descricao: string) => boolean;
  /** Uma anotação foi criada: a tela delas precisa reler. */
  onAnotou: () => void;
};
let vizinhos: Vizinhos | null = null;
export const ligarVizinhos = (v: Vizinhos) => void (vizinhos = v);
const falar = canal<string>("quadros-fala", (msg) => vizinhos?.onStatus(msg));
const dizer = (msg: string) => {
  vizinhos?.onStatus(msg);
  falar(msg);
};

// ---------- Disco ----------

const ESPERA = 500;
/** Um arquivo preso por outro programa (antivírus, backup) costuma soltar logo. */
const TENTAR_DE_NOVO = 3000;
/** O maior quadro que a conta leva (MAX_BYTES em sincronia/dados.rs). */
const MAX_NA_CONTA = 900_000;
const pendentes = new Map<string, number>();
const gravando = new Set<Promise<unknown>>();
const grandes = new Set<string>();

function agendar(id: string, espera = ESPERA) {
  window.clearTimeout(pendentes.get(id));
  pendentes.set(id, window.setTimeout(() => {
    // Enquanto a sincronização grava, o disco é dela.
    const trava = juntando();
    if (trava) void trava.then(() => gravar(id));
    else gravar(id);
  }, espera));
}

function gravar(id: string) {
  window.clearTimeout(pendentes.get(id));
  pendentes.delete(id);
  const q = achar(id);
  if (!q) return;
  const text = formatarQuadro(q);
  if (text.length > MAX_NA_CONTA && !grandes.has(id)) {
    grandes.add(id);
    dizer(`${q.nome} ficou grande demais para ir para a conta. Continua salvo neste computador.`);
  }
  const p = invoke("quadro_save", { id, text }).catch((e) => {
    dizer(`Não consegui salvar o quadro: ${e}. Tento de novo em instantes.`);
    if (!pendentes.has(id)) agendar(id, TENTAR_DE_NOVO);
  });
  gravando.add(p);
  void p.finally(() => gravando.delete(p));
}
/** Grava já o que está esperando. */
export async function gravarQuadros() {
  [...pendentes.keys()].forEach(gravar);
  await Promise.all(gravando);
}

/**
 * O que mudou aqui enquanto a sincronização gravava. A tela mostra na hora; quando o quadro volta do disco,
 * com o que veio do outro computador, as mesmas mudanças são feitas de novo por cima.
 */
const aRefazer = new Map<string, ((q: Quadro) => Quadro)[]>();

export async function carregarQuadros() {
  const lista = await invoke<{ id: string; texto: string }[]>("quadros_list");
  const quebrados: string[] = [];
  const quadros: Quadro[] = [];
  const refazer = new Map(aRefazer);
  aRefazer.clear();
  for (const { id, texto } of lista) {
    const antes = achar(id);
    const mudancas = refazer.get(id);
    // O que está sendo mexido agora vale mais que o disco.
    if (antes && !mudancas && pendentes.has(id)) {
      quadros.push(antes);
      continue;
    }
    try {
      const lido = (mudancas ?? []).reduce((q, f) => f(q), lerQuadro(id, texto));
      if (antes && formatarQuadro({ ...antes, em: lido.em }) === formatarQuadro(lido)) quadros.push(antes);
      else {
        // Mudou por fora: desfazer agora apagaria o que veio do outro computador.
        historia.delete(id);
        quadros.push(lido);
      }
      if (mudancas) agendar(id);
    } catch {
      quebrados.push(id);
    }
  }
  // Excluído no outro computador enquanto era mexido aqui: fica o que mudou.
  for (const id of refazer.keys()) {
    const q = !lista.some((l) => l.id === id) && achar(id);
    if (!q) continue;
    quadros.push(q);
    agendar(id);
  }
  mudar({ quebrados, quadros: quadros.sort((a, b) => b.em - a.em) });
}

participar({ assunto: "quadros", gravar: gravarQuadros, reler: () => carregarQuadros() });

// ---------- Mudar, desfazer ----------

type Passado = { antes: Quadro[]; depois: Quadro[] };
const historia = new Map<string, Passado>();
const MAX_PASSOS = 100;

function trocar(q: Quadro) {
  mudar({ quadros: loja.quadros?.map((x) => (x.id === q.id ? q : x)) ?? null });
  agendar(q.id);
}

/** Guarda como o quadro está, para o próximo Desfazer voltar aqui. Um arraste inteiro é um passo só. */
export function marcar(id: string) {
  const q = achar(id);
  if (!q) return;
  const h = historia.get(id) ?? { antes: [], depois: [] };
  if (h.antes[h.antes.length - 1] === q) return;
  historia.set(id, { antes: [...h.antes, q].slice(-MAX_PASSOS), depois: [] });
}

/** Muda na hora. `f` pode ser chamada de novo sobre outra versão do quadro, então só mexe no que é dela. */
export function alterar(id: string, f: (q: Quadro) => Quadro, passo = true) {
  const q = achar(id);
  const novo = q && f(q);
  if (!q || !novo || novo === q) return;
  const trava = juntando();
  if (trava) {
    if (!aRefazer.size) void trava.then(() => aRefazer.clear());
    aRefazer.set(id, [...(aRefazer.get(id) ?? []), f]);
  }
  if (passo) marcar(id);
  trocar({ ...novo, em: Date.now() });
}

function voltar(id: string, de: "antes" | "depois", para: "antes" | "depois") {
  // Aqui volta o quadro inteiro: espera, para não passar por cima do que está chegando.
  const trava = juntando();
  if (trava) return void trava.then(() => voltar(id, de, para));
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

export async function criarQuadro(tipo: Quadro["tipo"], pronta?: Pronta): Promise<string> {
  await juntando();
  const base = pronta ? DAS_PRONTAS[pronta].nome : tipo === "automacao" ? "Nova automação" : "Novo desenho";
  const nomes = new Set(loja.quadros?.map((q) => q.nome));
  let nome = base;
  for (let n = 2; nomes.has(nome); n++) nome = `${base} ${n}`;
  const q = pronta ? quadroPronto(pronta, nome) : novoQuadro(tipo, nome);
  mudar({ quadros: [q, ...(loja.quadros ?? [])] });
  gravar(q.id);
  return q.id;
}

const semO = (id: string) => ({ quadros: loja.quadros?.filter((q) => q.id !== id) ?? null });
const tirar = naPrincipal("excluirQuadro", async (id: string) => {
  await gravarQuadros();
  pararFluxo(id);
  await invoke("quadro_trash", { id });
  const { [id]: _, ...resultados } = loja.resultados;
  gravarLocal(RESULTADOS, resultados);
  mudar({ resultados, ...semO(id) });
});
export async function excluirQuadro(id: string) {
  await gravarQuadros();
  await tirar(id);
  mudar(semO(id));
}
export async function restaurarQuadro(id: string) {
  await invoke("quadro_restore", { id });
  await carregarQuadros();
}

// ---------- Rodar ----------

const parados = new Set<string>();
/** Bots que cada automação está usando agora, para poder pará-los. */
const usando = new Map<string, string[]>();
const pausa = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
const PARADA = "Parada por você";
let proximoAviso = 1;
export const fecharAviso = naPrincipal("fecharAviso", async (id: number) => mudar({ avisos: loja.avisos.filter((a) => a.id !== id) }));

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
    for (let vez = 0; ; vez++) {
      if (parados.has(q.id)) throw PARADA;
      const bot = botsAgora().find((b) => b.id === id);
      if (!bot) throw new Error("Este bot não existe mais. Escolha outro.");
      if (inativo(bot)) throw new Error(`${bot.config.nome} está inativo. ${inativo(bot)}`);
      if (!botOcupado(id)) {
        usando.set(q.id, [...(usando.get(q.id) ?? []), id]);
        const e = await rodarBot(id, `automação ${q.nome}`, { pedido }).finally(() => {
          const meus = usando.get(q.id) ?? [];
          usando.set(q.id, meus.filter((_, i) => i !== meus.indexOf(id)));
        });
        if (e) return e;
      }
      // Ocupado com outra tarefa: espera a vez em vez de perder a execução.
      if (!vez) dizer(`${q.nome}: esperando ${bot.config.nome} ficar livre.`);
      await pausa(1000);
    }
  },
  entregar: (s, titulo, texto) => entregar(q, s, titulo, texto),
  pronta: rodarPronta,
});

const porRodando = (id: string, e: Execucao | null) => {
  const { [id]: _, ...resto } = loja.rodando;
  mudar({ rodando: e ? { ...resto, [id]: e } : resto });
};
const porResultado = (id: string, resultados: Resultados) => {
  const todos = { ...loja.resultados, [id]: resultados };
  const curtos = Object.entries(todos).map(([q, rs]) => [q, Object.fromEntries(Object.entries(rs).map(([b, r]) => [b, { ...r, texto: r.texto.slice(0, MAX_TEXTO) }]))]);
  gravarLocal(RESULTADOS, Object.fromEntries(curtos));
  mudar({ resultados: todos });
};

/** O que rodar: o caminho destes gatilhos ou só uma etapa. Sem nada, todos os gatilhos. */
export type Parte = { de?: string[]; so?: string };

async function executarAqui(id: string, { de, so }: Parte = {}): Promise<void> {
  const q = achar(id);
  if (!q || loja.rodando[id]) return;
  parados.delete(id);
  const desde = Date.now();
  if (!so) {
    // Os resultados de antes saem só do caminho que vai rodar.
    const saem = de ? alcance(q.ligacoes, de) : null;
    porResultado(id, Object.fromEntries(Object.entries(loja.resultados[id] ?? {}).filter(([b]) => saem && !saem.has(b))));
  }
  porRodando(id, { desde, blocos: [] });
  const aoMudar = (bloco: string, r: Resultado | "rodando") => {
    const agora = loja.rodando[id]?.blocos.filter((b) => b !== bloco) ?? [];
    if (r === "rodando") return porRodando(id, { desde, blocos: [...agora, bloco] });
    porResultado(id, { ...loja.resultados[id], [bloco]: r });
    porRodando(id, { desde, blocos: agora });
  };
  try {
    const { ok } = await rodarFluxo(q, maosDe(q), { de, so, resultados: loja.resultados[id], parado: () => parados.has(id), aoMudar });
    dizer(parados.has(id) ? `${q.nome}: parada por você.` : ok ? `${q.nome} terminou.` : `${q.nome} não terminou: veja a etapa em vermelho.`);
  } finally {
    porRodando(id, null);
  }
}

const executarNaPrincipal = naPrincipal("executarFluxo", async (id: string, parte?: Parte) => {
  // Quem pediu acabou de gravar: a principal lê antes, para rodar o quadro como ele está agora.
  await carregarQuadros();
  await executarAqui(id, parte);
});
export async function executarFluxo(id: string, parte?: Parte): Promise<void> {
  if (naJanelaPrincipal) return executarAqui(id, parte);
  await gravarQuadros();
  return executarNaPrincipal(id, parte);
}

export const pararFluxo = naPrincipal("pararFluxo", async (id: string) => {
  if (!loja.rodando[id]) return;
  parados.add(id);
  new Set(usando.get(id)).forEach((b) => void pararBot(b));
});

// ---------- Disparar sozinha ----------

/** Liga neste computador: com a mesma conta em dois, só um dispara. */
export async function ligarAutomacao(id: string, ligada: boolean) {
  const computador = ligada ? await esteComputador() : "";
  alterar(id, (q) => ({ ...q, ligada, computador }), false);
}

export const gatilhosDe = (q: Quadro) => q.itens.filter((i): i is Gatilho => ehBloco(i) && i.tipo === "gatilho" && i.quando !== "manual");
const comoBot = (g: Gatilho) => ({ gatilho: g.quando, hora: g.hora, cada: g.cada }) as Config;

type Marca = { ultimo?: number; head?: string };
/** Na memória também: sem espaço para gravar, um horário já atendido não pode voltar a disparar. */
let marcas: Record<string, Marca> | null = null;
const cabeca = async (pasta: string) => {
  const head = await invoke<string | null>("bot_head", { folder: pasta });
  return head && `${pasta}|${head}`;
};
/** Terminaram agora, e a marca do commit delas ainda está sendo lida. */
const fechando = new Set<string>();
let conferindo = false;
/** Uma volta do relógio: roda as automações ligadas aqui cujo horário venceu ou cuja pasta tem commit novo. */
export async function conferirAutomacoes(pastaAberta: string | null) {
  if (conferindo || !loja.quadros) return;
  conferindo = true;
  try {
    const computador = await esteComputador();
    const antes = marcas ?? lerLocal<Record<string, Marca>>(GATILHOS, {});
    const vivas: Record<string, Marca> = {};
    const disparar = new Map<string, { de: string[]; commits: { marca: Marca; pasta: string }[] }>();
    for (const q of loja.quadros) {
      if (!q.ligada || q.computador !== computador) continue;
      for (const g of gatilhosDe(q)) {
        // Mudar o horário é começar a contar de novo: um que já passou hoje não dispara na hora.
        const chave = [q.id, g.id, g.quando, g.hora, g.cada].join("|");
        const marca = (vivas[chave] = antes[chave] ?? { ultimo: Date.now() });
        // Rodando agora: o horário fica por atender e dispara na volta seguinte.
        if (loja.rodando[q.id] || fechando.has(q.id)) continue;
        const vez = disparar.get(q.id) ?? { de: [], commits: [] };
        if (g.quando === "commit") {
          const bot = botsAgora().find((b) => b.id === primeiroBot(q, g.id)?.bot);
          const pasta = bot?.config.pasta || pastaAberta;
          const agora = pasta && (await cabeca(pasta));
          if (!pasta || !agora || agora === marca.head) continue;
          const mesmaPasta = marca.head?.startsWith(`${pasta}|`);
          marca.head = agora;
          if (!mesmaPasta) continue;
          vez.commits.push({ marca, pasta });
        } else {
          const venceu = vencido(comoBot(g), marca, new Date());
          if (venceu === null) continue;
          marca.ultimo = venceu;
        }
        vez.de.push(g.id);
        disparar.set(q.id, vez);
      }
    }
    // Anotado antes de rodar: se o IGNIS fechar no meio, não repete sem fim.
    marcas = vivas;
    gravarLocal(GATILHOS, vivas);
    for (const [id, { de, commits }] of disparar) {
      fechando.add(id);
      void executarFluxo(id, { de }).then(async () => {
        // O commit que os próprios bots fizeram não conta: senão a automação se chamaria de novo, para sempre.
        for (const { marca, pasta } of commits) marca.head = (await cabeca(pasta)) || marca.head;
        if (commits.length && marcas) gravarLocal(GATILHOS, marcas);
      }).catch(() => {}).finally(() => fechando.delete(id));
    }
  } finally {
    conferindo = false;
  }
}
