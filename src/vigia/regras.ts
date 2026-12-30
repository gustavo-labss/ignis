// O vigia: o que fazer com cada tarefa passada aos bots. Sem tela, sem disco e sem chamar modelo: recebe as
// tarefas, o sinal de quem está rodando e a hora, e devolve as tarefas atualizadas e o que fazer.
import { ANTIGA, MAX_FALHAS_IGUAIS, ehSemRede, type Falhas } from "../fila.ts";
import { ehLimiteDoPlano } from "../limiteDoPlano.ts";
import { comFalha } from "../filaAutomatica.ts";

export type EstadoDaTarefa = "fila" | "trabalhando" | "equipe" | "voce" | "travada" | "concluida" | "erro" | "desistida" | "interrompida" | "descartada";

export type Tarefa = {
  id: string;
  /** O pedido original de onde ela saiu (o próprio id, se for ele): os tetos somam a equipe toda. */
  raiz: string;
  /** A tarefa que passou esta adiante. */
  origem?: string;
  bot: string;
  texto: string;
  estado: EstadoDaTarefa;
  /** Quando o estado mudou pela última vez. */
  mudou: number;
  /** Última coisa que o agente fez. */
  passo?: string;
  retomadas: number;
  falhas?: Falhas;
  /** Estimativa de custo das execuções dela, em dólar. */
  gasto: number;
  /** Retomada pelo vigia e ainda rodando: conta no limite de retomadas ao mesmo tempo. */
  peloVigia?: boolean;
  /** O usuário mandou parar: nem ela nem o que saiu dela volta. */
  parada?: boolean;
  /** Antiga que o usuário mandou retomar. */
  confirmada?: boolean;
  /** Já há uma pergunta aberta por este motivo. */
  perguntou?: Motivo;
};

/** O que o Rust sabe de quem está rodando. `semAvanco` null: não dá para saber se avançou. */
export type Sinal = { semAvanco: number | null; comando?: number; passo?: string };

/** `suspenso` é o "Parar tudo": nada volta a rodar sozinho até religar. */
export type Ajustes = { ligado: boolean; intervaloMin: number; travadoMin: number; desistir: boolean; suspenso?: boolean };
export const PADRAO: Ajustes = { ligado: true, intervaloMin: 1, travadoMin: 10, desistir: true };

export const TETOS = { retomadas: 3, execucoes: 30, gasto: 10 };
export const COMANDO_LONGO = 30 * 60_000;
export { ANTIGA };
export const AO_MESMO_TEMPO = 3;

export type Motivo = "comando" | "sem-sinal" | "teto" | "antiga" | "desistida";
export type Acao =
  /** `parar`: está travada e o processo precisa sair antes. */
  | { tipo: "retomar"; tarefa: string; parar: boolean }
  | { tipo: "perguntar"; tarefa: string; motivo: Motivo };

/** Ela ou alguma de onde saiu foi parada pelo usuário. */
export function parada(t: Tarefa, todas: Map<string, Tarefa>): boolean {
  const vistas = new Set<string>();
  for (let a: Tarefa | undefined = t; a && !vistas.has(a.id); a = a.origem ? todas.get(a.origem) : undefined) {
    if (a.parada) return true;
    vistas.add(a.id);
  }
  return false;
}

/** Uma tarefa terminou mal: soma a falha e diz se ainda vale tentar. */
export function falhou(t: Tarefa, erro: string, agora: number, desistir: boolean): Tarefa {
  // Sem rede, espera e tenta depois; no limite do plano, para e espera você: não conta falha nem retomada.
  if (ehLimiteDoPlano(erro)) return { ...t, estado: "voce", mudou: agora, peloVigia: false };
  if (ehSemRede(erro)) return { ...t, estado: "interrompida", mudou: agora, peloVigia: false };
  const { falhas } = comFalha({ id: t.id, texto: "", em: 0, falhas: t.falhas }, erro, agora);
  const chega = desistir && falhas!.iguais >= MAX_FALHAS_IGUAIS;
  return { ...t, falhas, estado: chega ? "desistida" : "erro", mudou: agora, peloVigia: false };
}

export function conferir(
  tarefas: Tarefa[],
  sinais: Record<string, Sinal | undefined>,
  agora: number,
  ajustes: Ajustes = PADRAO,
  suspenso = false,
): { tarefas: Tarefa[]; acoes: Acao[] } {
  if (!ajustes.ligado) return { tarefas, acoes: [] };
  const todas = new Map(tarefas.map((t) => [t.id, t]));
  const acoes: Acao[] = [];
  let rodando = tarefas.filter((t) => t.peloVigia && t.estado === "trabalhando").length;
  // Execuções do vigia e gasto, somados por pedido original.
  const contas = new Map<string, { execucoes: number; gasto: number }>();
  for (const t of tarefas) {
    const c = contas.get(t.raiz) ?? { execucoes: 0, gasto: 0 };
    contas.set(t.raiz, { execucoes: c.execucoes + t.retomadas, gasto: c.gasto + t.gasto });
  }

  const perguntar = (t: Tarefa, motivo: Motivo): Tarefa => {
    if (t.perguntou === motivo) return t;
    acoes.push({ tipo: "perguntar", tarefa: t.id, motivo });
    return { ...t, perguntou: motivo };
  };
  const retomar = (t: Tarefa, parar: boolean): Tarefa => {
    const c = contas.get(t.raiz)!;
    if (t.retomadas >= TETOS.retomadas || c.execucoes >= TETOS.execucoes || c.gasto >= TETOS.gasto) return perguntar(t, "teto");
    if (suspenso || rodando >= AO_MESMO_TEMPO) return t;
    rodando++;
    c.execucoes++;
    acoes.push({ tipo: "retomar", tarefa: t.id, parar });
    return { ...t, estado: "trabalhando", mudou: agora, retomadas: t.retomadas + 1, peloVigia: true, perguntou: undefined };
  };

  const novas = tarefas.map((t): Tarefa => {
    if (parada(t, todas)) return t;
    if (t.estado === "trabalhando") {
      const s = sinais[t.id];
      if (!s) return t;
      const com = s.passo ? { ...t, passo: s.passo } : t;
      // Com um comando aberto e sem como medir, só vira pergunta depois do tempo de travado.
      if (s.semAvanco === null) return s.comando != null && s.comando < ajustes.travadoMin * 60_000 ? com : perguntar(com, "sem-sinal");
      if ((s.comando ?? 0) >= COMANDO_LONGO) return perguntar(com, "comando");
      if (s.semAvanco < ajustes.travadoMin * 60_000) return com.perguntou ? { ...com, perguntou: undefined } : com;
      const travada = falhou(com, `travou em ${com.passo ?? "?"}`, agora, ajustes.desistir);
      if (travada.estado === "desistida") {
        // Para o processo e avisa; não começa de novo.
        return perguntar(travada, "desistida");
      }
      return retomar({ ...travada, estado: "travada" }, true);
    }
    if (t.estado === "erro" || t.estado === "interrompida" || t.estado === "travada") {
      if (agora - t.mudou >= ANTIGA && !t.confirmada) return perguntar(t, "antiga");
      return retomar(t, t.estado === "travada");
    }
    if (t.estado === "desistida") return perguntar(t, "desistida");
    return t;
  });
  return { tarefas: novas, acoes };
}
