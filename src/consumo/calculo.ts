// Contas da tela de consumo: preço por modelo, somas e recortes. Sem tela; testado em testes/consumo.test.ts.
// Os tokens vêm prontos do Rust (src-tauri/src/consumo.rs), já somados por dia.

export type Tokens = { entrada: number; saida: number; cache5m: number; cache1h: number; leitura: number };
export type Linha = Tokens & { modelo: string; agente: string; habilidade: string; rapido?: boolean; longo?: boolean; respostas: number };
export type Consumo = { dias: Record<string, Linha[]>; primeira: number; ultima: number; computadores: number; avisos: string[] };

export const CAMPOS = ["entrada", "saida", "cache5m", "cache1h", "leitura"] as const;
export type Campo = (typeof CAMPOS)[number];

/** Data em que os preços abaixo foram conferidos na página de preços da Anthropic. */
export const PRECOS_DE = "30/12/2026";

type Preco = Record<Campo, number>;
/** Entrada, saída e leitura de cache em US$ por milhão. Gravar no cache custa 1,25× (5 min) ou 2× (1 h) a entrada. */
const preco = (entrada: number, saida: number, leitura: number): Preco => ({ entrada, saida, cache5m: entrada * 1.25, cache1h: entrada * 2, leitura });

const PRECOS: Record<string, Preco> = {
  "claude-fable-5-2": preco(8, 40, 0.2),
  "claude-mythos-5-2": preco(8, 40, 0.2),
  "claude-fable-5-1": preco(10, 50, 0.25),
  "claude-mythos-5-1": preco(10, 50, 0.25),
  "claude-fable-5": preco(10, 50, 1),
  "claude-mythos-5": preco(10, 50, 1),
  "claude-opus-5-6": preco(4, 20, 0.2),
  "claude-opus-5-5": preco(4, 20, 0.2),
  "claude-opus-5": preco(5, 25, 0.5),
  "claude-opus-4-8": preco(5, 25, 0.5),
  "claude-opus-4-7": preco(5, 25, 0.5),
  "claude-opus-4-6": preco(5, 25, 0.5),
  "claude-opus-4-5": preco(5, 25, 0.5),
  "claude-opus-4-1": preco(15, 75, 1.5),
  "claude-opus-4": preco(15, 75, 1.5),
  "claude-sonnet-5-6": preco(2, 10, 0.1),
  "claude-sonnet-5-5": preco(2, 10, 0.1),
  "claude-sonnet-5": preco(2, 10, 0.2),
  "claude-sonnet-4-6": preco(3, 15, 0.3),
  "claude-sonnet-4-5": preco(3, 15, 0.3),
  "claude-sonnet-4": preco(3, 15, 0.3),
  "claude-haiku-5-5": preco(0.1, 0.5, 0.01),
  "claude-haiku-4-5": preco(1, 5, 0.1),
};

/** O preço do modelo, ou `null` se não está na tabela. Aceita o nome com a data no fim. */
export const precoDe = (modelo: string): Preco | null => PRECOS[modelo.replace(/-\d{8}$/, "")] ?? null;

/** Modo rápido custa o dobro; pedido acima de 100 mil tokens no Haiku 5.5 custa 5×. */
const fator = (l: Linha) => (l.rapido ? 2 : 1) * (l.longo && l.modelo.startsWith("claude-haiku-5-5") ? 5 : 1);

/** Custo estimado de um tipo de token numa linha, em US$; `null` sem preço. */
export function custoDe(l: Linha, campo: Campo): number | null {
  const p = precoDe(l.modelo);
  return p && (l[campo] * p[campo] * fator(l)) / 1_000_000;
}

export type Soma = {
  respostas: number;
  tokens: number;
  /** Só do que tem preço. */
  custo: number;
  /** Tokens de modelos fora da tabela: não entram no custo. */
  semPreco: number;
};

export function somar(linhas: readonly Linha[]): Soma {
  const s: Soma = { respostas: 0, tokens: 0, custo: 0, semPreco: 0 };
  for (const l of linhas) {
    const tokens = CAMPOS.reduce((t, c) => t + l[c], 0);
    s.respostas += l.respostas;
    s.tokens += tokens;
    if (precoDe(l.modelo)) s.custo += CAMPOS.reduce((t, c) => t + (custoDe(l, c) ?? 0), 0);
    else s.semPreco += tokens;
  }
  return s;
}

export type Periodo = "7" | "30" | "tudo";

/** "AAAA-MM-DD" no horário local. */
export const diaLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Os dias do período, do mais antigo ao mais novo, inclusive os sem consumo. */
export function diasDoPeriodo(dias: Consumo["dias"], periodo: Periodo, hoje: Date): string[] {
  const fim = diaLocal(hoje);
  const primeiro = Object.keys(dias).sort()[0];
  const volta = periodo === "tudo" ? null : Number(periodo) - 1;
  const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate(), 12);
  if (volta !== null) d.setDate(d.getDate() - volta);
  const inicio = volta !== null ? diaLocal(d) : (primeiro ?? fim);
  const [a, m, n] = inicio.split("-").map(Number);
  const out: string[] = [];
  for (const x = new Date(a, m - 1, n, 12); diaLocal(x) <= fim; x.setDate(x.getDate() + 1)) out.push(diaLocal(x));
  return out;
}

export type Recorte = "modelo" | "agente" | "dia" | "habilidade";
export type Parte = Soma & { nome: string };

/** Divide o consumo dos dias pelo recorte, do mais caro para o mais barato; por dia, do mais novo ao mais antigo. */
export function distribuir(dias: Consumo["dias"], escolhidos: readonly string[], recorte: Recorte): Parte[] {
  const grupos = new Map<string, Linha[]>();
  for (const dia of escolhidos) {
    for (const l of dias[dia] ?? []) {
      const nome =
        recorte === "dia" ? dia
        : recorte === "modelo" ? l.modelo
        : recorte === "agente" ? l.agente || "Conversa principal"
        : l.habilidade || "Sem habilidade";
      grupos.set(nome, [...(grupos.get(nome) ?? []), l]);
    }
  }
  const partes = [...grupos].map(([nome, linhas]) => ({ nome, ...somar(linhas) }));
  return partes.sort((a, b) => (recorte === "dia" ? b.nome.localeCompare(a.nome) : b.custo - a.custo || b.tokens - a.tokens));
}

const US = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", currencyDisplay: "code" });
/** "US$ 12,34"; valores miúdos não viram zero. */
export const dinheiro = (v: number) => (v > 0 && v < 0.01 ? "menos de US$ 0,01" : US.format(v).replace("USD", "US$"));
const NUM = new Intl.NumberFormat("pt-BR");
const CURTO = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
export const numero = (v: number) => NUM.format(v);
export const curto = (v: number) => CURTO.format(v);
/** "30/12/2026" a partir de "2026-12-30". */
export const dataBr = (dia: string) => dia.split("-").reverse().join("/");
