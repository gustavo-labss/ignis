// O que é um quadro: um desenho livre ou uma automação, e as contas que não dependem da tela.
// Um item novo (forma, bloco) é um tipo aqui, o desenho dele em Itens.tsx ou Blocos.tsx e, se rodar, uma regra em fluxo.ts.

/** Cores do lápis e das formas. O valor de cada uma vem do tema (neo.css). */
export const CORES = ["tinta", "laranja", "amarelo", "vermelho", "rosa", "azul", "ciano", "verde"] as const;
export type Cor = (typeof CORES)[number];
export const corCss = (c: Cor) => `var(--quadro-${c})`;

export const FORMAS = ["retangulo", "elipse", "losango"] as const;
export type FormaId = (typeof FORMAS)[number];

type Base = { id: string; x: number; y: number };
/** Lápis ou marca-texto. `pontos` é x, y, x, y… a partir de (x, y). */
export type Traco = Base & { tipo: "lapis" | "marca"; cor: Cor; pontos: number[] };
export type Forma = Base & { tipo: FormaId; cor: Cor; w: number; h: number; texto: string };
export type Seta = Base & { tipo: "seta"; cor: Cor; dx: number; dy: number };
export type Texto = Base & { tipo: "texto"; cor: Cor; texto: string };
export type Nota = Base & { tipo: "nota"; cor: Cor; w: number; h: number; texto: string };

export type Quando = "manual" | "todo-dia" | "dias-uteis" | "horas" | "commit";
export type Gatilho = Base & { tipo: "gatilho"; quando: Quando; hora: string; cada: number };
export type Agente = Base & { tipo: "agente"; bot: string; pedido: string };
export type Operador = "igual" | "diferente" | "contem" | "nao-contem";
export type Condicao = Base & { tipo: "condicao"; campo: string; operador: Operador; valor: string };
export type Destino = "aviso" | "anotacao" | "tarefa";
export type Saida = Base & { tipo: "saida"; destino: Destino; titulo: string; texto: string };

/** Automações que já vêm prontas: rodam no próprio IGNIS, sem bot. */
export const PRONTAS = ["resumo", "copia", "pendente", "chamado"] as const;
export type Pronta = (typeof PRONTAS)[number];
/** `pasta` é a das cópias, ou uma a mais para olhar no git; vazia usa o padrão. */
export type BlocoPronto = Base & { tipo: "pronta"; qual: Pronta; pasta: string };

export type Desenho = Traco | Forma | Seta | Texto | Nota;
export type Bloco = Gatilho | Agente | Condicao | Saida | BlocoPronto;
export type Item = Desenho | Bloco;

export type Porta = "" | "sim" | "nao";
/** Do bloco `de` (pela porta, numa condição) para o bloco `para`. */
export type Ligacao = { id: string; de: string; porta: Porta; para: string };

export type Quadro = {
  id: string;
  nome: string;
  tipo: "automacao" | "desenho";
  itens: Item[];
  ligacoes: Ligacao[];
  /** Automação com horário ou commit: só dispara ligada, e só no computador em que foi ligada. */
  ligada: boolean;
  computador: string;
  /** Última mudança, para a ordem da lista. */
  em: number;
};

export const novoId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const BLOCOS = ["gatilho", "agente", "condicao", "saida", "pronta"] as const;
export type TipoDeBloco = (typeof BLOCOS)[number];
export const ehBloco = (i: Item): i is Bloco => (BLOCOS as readonly string[]).includes(i.tipo);
export const ehForma = (i: Item): i is Forma => (FORMAS as readonly string[]).includes(i.tipo);
export const ehTraco = (i: Item): i is Traco => i.tipo === "lapis" || i.tipo === "marca";
/** Tem largura e altura que a pessoa muda. */
export const temTamanho = (i: Item): i is Forma | Nota => ehForma(i) || i.tipo === "nota";

export function novoBloco(tipo: TipoDeBloco, x: number, y: number): Bloco {
  const base = { id: novoId(), x, y };
  if (tipo === "gatilho") return { ...base, tipo, quando: "manual", hora: "09:00", cada: 4 };
  if (tipo === "agente") return { ...base, tipo, bot: "", pedido: "" };
  if (tipo === "condicao") return { ...base, tipo, campo: "", operador: "contem", valor: "" };
  if (tipo === "pronta") return { ...base, tipo, qual: "resumo", pasta: "" };
  return { ...base, tipo, destino: "aviso", titulo: "", texto: "{resultado}" };
}

export const LARGURA_BLOCO = 300;
/** Distância entre dois blocos arrumados em fila. */
export const PASSO_BLOCO = LARGURA_BLOCO + 110;

export function novoQuadro(tipo: Quadro["tipo"], nome: string): Quadro {
  const q: Quadro = { id: novoId(), nome, tipo, itens: [], ligacoes: [], ligada: false, computador: "", em: Date.now() };
  if (tipo === "desenho") return q;
  // Uma automação nasce com o começo pronto: quando, quem e para onde vai.
  const [g, a, s] = (["gatilho", "agente", "saida"] as const).map((t, i) => novoBloco(t, i * PASSO_BLOCO, 0));
  return { ...q, itens: [g, a, s], ligacoes: [ligar(g.id, "", a.id), ligar(a.id, "", s.id)] };
}
export const ligar = (de: string, porta: Porta, para: string): Ligacao => ({ id: novoId(), de, porta, para });

// ---------- Arquivo ----------

const texto = (v: unknown, padrao = "") => (typeof v === "string" ? v : padrao);
const numero = (v: unknown, padrao = 0) => (typeof v === "number" && Number.isFinite(v) ? v : padrao);
const um = <T extends string>(lista: readonly T[], v: unknown): T => (lista.includes(v as T) ? (v as T) : lista[0]);

function lerItem(v: unknown): Item | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const base = { id: texto(o.id) || novoId(), x: numero(o.x), y: numero(o.y) };
  const cor = um(CORES, o.cor);
  const tipo = texto(o.tipo);
  if (tipo === "lapis" || tipo === "marca") {
    const pontos = Array.isArray(o.pontos) ? o.pontos.map((p) => numero(p)) : [];
    return pontos.length >= 2 ? { ...base, tipo, cor, pontos: pontos.slice(0, pontos.length - (pontos.length % 2)) } : null;
  }
  const tamanho = { w: Math.max(20, numero(o.w, 160)), h: Math.max(20, numero(o.h, 100)) };
  if ((FORMAS as readonly string[]).includes(tipo)) return { ...base, tipo: tipo as FormaId, cor, ...tamanho, texto: texto(o.texto) };
  if (tipo === "nota") return { ...base, tipo, cor, ...tamanho, texto: texto(o.texto) };
  if (tipo === "seta") return { ...base, tipo, cor, dx: numero(o.dx, 80), dy: numero(o.dy) };
  if (tipo === "texto") return { ...base, tipo, cor, texto: texto(o.texto) };
  if (tipo === "gatilho") {
    const hora = texto(o.hora);
    return {
      ...base, tipo,
      quando: um(["manual", "todo-dia", "dias-uteis", "horas", "commit"] as const, o.quando),
      hora: /^([01]\d|2[0-3]):[0-5]\d$/.test(hora) ? hora : "09:00",
      cada: Math.min(24, Math.max(1, Math.round(numero(o.cada, 4)))),
    };
  }
  if (tipo === "agente") return { ...base, tipo, bot: texto(o.bot), pedido: texto(o.pedido) };
  if (tipo === "condicao") return { ...base, tipo, campo: texto(o.campo), operador: um(["contem", "nao-contem", "igual", "diferente"] as const, o.operador), valor: texto(o.valor) };
  if (tipo === "pronta") return { ...base, tipo, qual: um(PRONTAS, o.qual), pasta: texto(o.pasta) };
  if (tipo === "saida") return { ...base, tipo, destino: um(["aviso", "anotacao", "tarefa"] as const, o.destino), titulo: texto(o.titulo), texto: texto(o.texto) };
  return null;
}

/** Lê um quadro do disco. Falha se o arquivo não for um quadro, para nunca gravar por cima dele. */
export function lerQuadro(id: string, cru: string): Quadro {
  const o = JSON.parse(cru) as Record<string, unknown> | null;
  if (!o || !Array.isArray(o.itens)) throw new Error("formato inesperado");
  const itens = o.itens.map(lerItem).filter((i): i is Item => !!i);
  const blocos = new Set(itens.filter(ehBloco).map((i) => i.id));
  const ligacoes = (Array.isArray(o.ligacoes) ? o.ligacoes : [])
    .map((l: Record<string, unknown>) => ({ id: texto(l?.id) || novoId(), de: texto(l?.de), porta: um(["", "sim", "nao"] as const, l?.porta), para: texto(l?.para) }))
    .filter((l) => blocos.has(l.de) && blocos.has(l.para));
  return {
    id,
    nome: texto(o.nome).trim() || "Sem nome",
    tipo: o.tipo === "automacao" ? "automacao" : "desenho",
    itens,
    ligacoes,
    ligada: o.ligada === true,
    computador: texto(o.computador),
    em: numero(o.em),
  };
}

export const formatarQuadro = ({ id: _, ...q }: Quadro) => JSON.stringify({ versao: 1, ...q }) + "\n";

// ---------- Medidas ----------

export type Caixa = { x: number; y: number; w: number; h: number };
/** Tamanho dos itens que só a tela sabe medir (blocos e textos). */
export type Medidas = ReadonlyMap<string, { w: number; h: number }>;

export function caixaDe(i: Item, medidas: Medidas): Caixa {
  if (ehTraco(i)) {
    const xs = i.pontos.filter((_, n) => n % 2 === 0);
    const ys = i.pontos.filter((_, n) => n % 2 === 1);
    const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
    return { x: i.x + x0, y: i.y + y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 };
  }
  if (i.tipo === "seta") return { x: Math.min(i.x, i.x + i.dx), y: Math.min(i.y, i.y + i.dy), w: Math.abs(i.dx), h: Math.abs(i.dy) };
  if (temTamanho(i)) return { x: i.x, y: i.y, w: i.w, h: i.h };
  const m = medidas.get(i.id) ?? (ehBloco(i) ? { w: LARGURA_BLOCO, h: 200 } : { w: 120, h: 24 });
  return { x: i.x, y: i.y, ...m };
}

export function caixaDeTodos(itens: Item[], medidas: Medidas): Caixa | null {
  if (!itens.length) return null;
  const cs = itens.map((i) => caixaDe(i, medidas));
  const x = Math.min(...cs.map((c) => c.x));
  const y = Math.min(...cs.map((c) => c.y));
  return { x, y, w: Math.max(...cs.map((c) => c.x + c.w)) - x, h: Math.max(...cs.map((c) => c.y + c.h)) - y };
}

export const seTocam = (a: Caixa, b: Caixa) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;

export type Camera = { x: number; y: number; z: number };
export const ZOOM = { min: 0.1, max: 3 };
const noLimite = (z: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, z));

/** Aproxima ou afasta sem tirar do lugar o ponto (px, py) da tela. */
export function comZoom(c: Camera, z: number, px: number, py: number): Camera {
  const novo = noLimite(z);
  return { x: px - ((px - c.x) / c.z) * novo, y: py - ((py - c.y) / c.z) * novo, z: novo };
}

/**
 * Mostra a caixa inteira, no meio de uma tela de largura por altura, sem passar de 100%.
 * Com `minimo`, o que não couber legível começa pelo canto de cima, em vez de encolher até sumir.
 */
export function enquadrar(c: Caixa | null, largura: number, altura: number, minimo = 0, margem = 60): Camera {
  if (!c || !largura || !altura) return { x: largura / 2, y: altura / 2, z: 1 };
  const inteiro = Math.min(1, (largura - margem * 2) / Math.max(c.w, 1), (altura - margem * 2) / Math.max(c.h, 1));
  if (inteiro < minimo) {
    const meio = (tela: number, inicio: number, tamanho: number, folga: number) => (tamanho * minimo + folga * 2 <= tela ? (tela - tamanho * minimo) / 2 : folga) - inicio * minimo;
    return { x: meio(largura, c.x, c.w, margem / 2), y: meio(altura, c.y, c.h, margem), z: minimo };
  }
  const z = noLimite(Math.min(1, (largura - margem * 2) / Math.max(c.w, 1), (altura - margem * 2) / Math.max(c.h, 1)));
  return { x: largura / 2 - (c.x + c.w / 2) * z, y: altura / 2 - (c.y + c.h / 2) * z, z };
}

/** Tira do traço os pontos que quase não mudam a curva: o arquivo fica pequeno e o desenho, igual. */
export function simplificar(pontos: number[], tolerancia = 0.6): number[] {
  const n = pontos.length / 2;
  if (n < 3) return pontos.map((p) => Math.round(p * 10) / 10);
  const fica = new Uint8Array(n);
  fica[0] = fica[n - 1] = 1;
  const pilha: [number, number][] = [[0, n - 1]];
  while (pilha.length) {
    const [a, b] = pilha.pop()!;
    const [ax, ay, bx, by] = [pontos[a * 2], pontos[a * 2 + 1], pontos[b * 2], pontos[b * 2 + 1]];
    const comprimento = Math.hypot(bx - ax, by - ay) || 1;
    let [pior, longe] = [0, -1];
    for (let i = a + 1; i < b; i++) {
      const [px, py] = [pontos[i * 2], pontos[i * 2 + 1]];
      const d = ax === bx && ay === by ? Math.hypot(px - ax, py - ay) : Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / comprimento;
      if (d > pior) [pior, longe] = [d, i];
    }
    if (pior > tolerancia) {
      fica[longe] = 1;
      pilha.push([a, longe], [longe, b]);
    }
  }
  const saida: number[] = [];
  for (let i = 0; i < n; i++) if (fica[i]) saida.push(Math.round(pontos[i * 2] * 10) / 10, Math.round(pontos[i * 2 + 1] * 10) / 10);
  return saida;
}

/** O caminho SVG do traço, passando suave pelo meio de cada par de pontos. */
export function caminhoDoTraco(p: number[]): string {
  if (p.length < 4) return `M ${p[0]} ${p[1]} l 0.01 0`;
  let d = `M ${p[0]} ${p[1]}`;
  for (let i = 2; i < p.length - 2; i += 2) d += ` Q ${p[i]} ${p[i + 1]} ${(p[i] + p[i + 2]) / 2} ${(p[i + 1] + p[i + 3]) / 2}`;
  return `${d} L ${p[p.length - 2]} ${p[p.length - 1]}`;
}

// ---------- Mudanças ----------

/** Tira itens e as ligações que ficariam soltas. */
export function semItens(q: Quadro, ids: ReadonlySet<string>): Quadro {
  return { ...q, itens: q.itens.filter((i) => !ids.has(i.id)), ligacoes: q.ligacoes.filter((l) => !ids.has(l.id) && !ids.has(l.de) && !ids.has(l.para)) };
}

/** Um id novo para cada item que vai ser duplicado. Separado da cópia, que pode precisar ser refeita sobre outra versão. */
export const idsDaCopia = (ids: ReadonlySet<string>) => new Map([...ids].map((i) => [i, novoId()]));
/** Cópias dos itens, um pouco ao lado, com as ligações que havia entre eles. */
export function duplicar(q: Quadro, novo: ReadonlyMap<string, string>): Quadro {
  const itens = q.itens.filter((i) => novo.has(i.id)).map((i) => ({ ...i, id: novo.get(i.id)!, x: i.x + 24, y: i.y + 24 }));
  const ligacoes = q.ligacoes.filter((l) => novo.has(l.de) && novo.has(l.para)).map((l) => ({ ...l, id: novoId(), de: novo.get(l.de)!, para: novo.get(l.para)! }));
  return { ...q, itens: [...q.itens, ...itens], ligacoes: [...q.ligacoes, ...ligacoes] };
}

/** Tudo o que se alcança seguindo as linhas a partir destes blocos, com eles junto. */
export function alcance(ligacoes: Ligacao[], de: string[]): Set<string> {
  const vistos = new Set<string>();
  const fila = [...de];
  while (fila.length) {
    const i = fila.shift()!;
    if (vistos.has(i)) continue;
    vistos.add(i);
    fila.push(...ligacoes.filter((l) => l.de === i).map((l) => l.para));
  }
  return vistos;
}

/** Liga dois blocos, ou diz por que não dá. Não há volta: uma automação sempre termina. */
export function conectar(q: Quadro, de: string, porta: Porta, para: string): Quadro | string {
  const alvo = q.itens.find((i) => i.id === para);
  if (!alvo || !ehBloco(alvo) || de === para) return "";
  if (alvo.tipo === "gatilho") return "O gatilho é o começo: nada chega nele.";
  if (q.ligacoes.some((l) => l.de === de && l.porta === porta && l.para === para)) return "";
  if (alcance(q.ligacoes, [para]).has(de)) return "Essa ligação faria a automação rodar em círculo.";
  return { ...q, ligacoes: [...q.ligacoes, ligar(de, porta, para)] };
}

/** Põe os blocos em colunas, da esquerda para a direita, na ordem em que rodam. */
export function organizar(q: Quadro, medidas: Medidas): Quadro {
  const blocos = q.itens.filter(ehBloco);
  const nivel = new Map<string, number>(blocos.map((b) => [b.id, 0]));
  for (let volta = 0; volta < blocos.length; volta++) {
    for (const l of q.ligacoes) if (nivel.get(l.para)! <= nivel.get(l.de)!) nivel.set(l.para, nivel.get(l.de)! + 1);
  }
  const inicio = caixaDeTodos(blocos, medidas);
  if (!inicio) return q;
  const altura = new Map<number, number>();
  const lugar = new Map<string, { x: number; y: number }>();
  for (const b of [...blocos].sort((a, c) => a.y - c.y)) {
    const n = nivel.get(b.id)!;
    const y = altura.get(n) ?? 0;
    lugar.set(b.id, { x: inicio.x + n * PASSO_BLOCO, y: inicio.y + y });
    altura.set(n, y + caixaDe(b, medidas).h + 40);
  }
  return { ...q, itens: q.itens.map((i) => (lugar.has(i.id) ? { ...i, ...lugar.get(i.id)! } : i)) };
}
