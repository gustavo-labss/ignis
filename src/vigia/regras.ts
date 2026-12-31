// O vigia: o que fazer com cada tarefa passada aos bots. Sem tela, sem disco e sem chamar modelo: recebe as
// tarefas, o sinal de quem está rodando e a hora, e devolve as tarefas atualizadas e o que fazer.
import { ANTIGA, MAX_FALHAS, MAX_FALHAS_IGUAIS, ehSemRede, type Falhas } from "../fila.ts";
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
  /** O teto que ela já atingiu, quando atingiu algum. */
  teto?: Teto;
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
export type Teto = keyof typeof TETOS;
/**
 * Como cada teto aparece para quem lê, já dizendo até onde ele vale. O de retomadas é de cada tarefa; os de
 * execuções e de gasto somam a equipe toda do mesmo pedido. O gasto é estimativa: vem do que cada execução
 * informa ao terminar, então execução parada no meio entra como zero, e só é conferido na hora de retomar.
 */
export const NOME_DO_TETO: Record<Teto, string> = {
  retomadas: `de ${TETOS.retomadas} retomadas nesta tarefa`,
  execucoes: `de ${TETOS.execucoes} execuções neste pedido`,
  gasto: `de US$ ${TETOS.gasto} estimados neste pedido`,
};
export const COMANDO_LONGO = 30 * 60_000;
export { ANTIGA };
export const AO_MESMO_TEMPO = 3;

export type Motivo = "comando" | "sem-sinal" | "teto" | "antiga" | "desistida" | "parada";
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
  // No limite do plano, para e espera você: não conta tentativa nem retomada.
  if (ehLimiteDoPlano(erro)) return { ...t, estado: "voce", mudou: agora, peloVigia: false };
  const { falhas } = comFalha({ id: t.id, texto: "", em: 0, falhas: t.falhas }, erro, agora);
  // Sem rede ela espera e tenta depois, mas a tentativa conta: o total tem teto também para isso.
  const chega = desistir && (falhas!.iguais >= MAX_FALHAS_IGUAIS || falhas!.total >= MAX_FALHAS);
  const estado = chega ? "desistida" : ehSemRede(erro) ? "interrompida" : "erro";
  return { ...t, falhas, estado, mudou: agora, peloVigia: false };
}

/** O que cada pedido original já gastou em execuções do vigia e em dólar fora das tarefas desta volta. */
export type JaFeito = ReadonlyMap<string, { execucoes: number; gasto: number }>;

export function conferir(
  tarefas: Tarefa[],
  sinais: Record<string, Sinal | undefined>,
  agora: number,
  ajustes: Ajustes = PADRAO,
  suspenso = false,
  jaFeito: JaFeito = new Map(),
): { tarefas: Tarefa[]; acoes: Acao[] } {
  if (!ajustes.ligado) return { tarefas, acoes: [] };
  const todas = new Map(tarefas.map((t) => [t.id, t]));
  const acoes: Acao[] = [];
  let rodando = tarefas.filter((t) => t.peloVigia && t.estado === "trabalhando").length;
  // Execuções do vigia e gasto, somados por pedido original, com o que ele já gastou antes desta volta.
  const contas = new Map<string, { execucoes: number; gasto: number }>();
  for (const t of tarefas) {
    const antes = jaFeito.get(t.raiz);
    const c = contas.get(t.raiz) ?? { execucoes: antes?.execucoes ?? 0, gasto: antes?.gasto ?? 0 };
    contas.set(t.raiz, { execucoes: c.execucoes + t.retomadas, gasto: c.gasto + t.gasto });
  }

  const perguntar = (t: Tarefa, motivo: Motivo): Tarefa => {
    if (t.perguntou === motivo) return t;
    acoes.push({ tipo: "perguntar", tarefa: t.id, motivo });
    return { ...t, perguntou: motivo };
  };
  /** Há vaga para mais uma retomada agora? Sem vaga, a tarefa espera a vez em vez de contar falha. */
  const temVaga = () => !suspenso && rodando < AO_MESMO_TEMPO;
  const retomar = (t: Tarefa, parar: boolean): Tarefa => {
    // Saiu de uma que o usuário parou: não volta sozinha, pergunta.
    if (parada(t, todas)) return perguntar(t, "parada");
    const c = contas.get(t.raiz)!;
    const teto: Teto | undefined =
      t.retomadas >= TETOS.retomadas ? "retomadas" : c.execucoes >= TETOS.execucoes ? "execucoes" : c.gasto >= TETOS.gasto ? "gasto" : undefined;
    if (teto) return perguntar({ ...t, teto }, "teto");
    if (!temVaga()) return t;
    rodando++;
    c.execucoes++;
    acoes.push({ tipo: "retomar", tarefa: t.id, parar });
    return { ...t, estado: "trabalhando", mudou: agora, retomadas: t.retomadas + 1, peloVigia: true, perguntou: undefined };
  };

  const novas = tarefas.map((t): Tarefa => {
    // Parada pelo usuário e já fora do ar: fica como está. A que ainda roda passa pelo vigia, que pergunta.
    if (parada(t, todas) && t.estado !== "trabalhando") return t;
    if (t.estado === "trabalhando") {
      const s = sinais[t.id];
      if (!s) return t;
      const com = s.passo ? { ...t, passo: s.passo } : t;
      // Com um comando aberto e sem como medir, só vira pergunta depois do tempo de travado.
      if (s.semAvanco === null) return s.comando != null && s.comando < ajustes.travadoMin * 60_000 ? com : perguntar(com, "sem-sinal");
      if ((s.comando ?? 0) >= COMANDO_LONGO) return perguntar(com, "comando");
      if (s.semAvanco < ajustes.travadoMin * 60_000) return com.perguntou ? { ...com, perguntou: undefined } : com;
      // Já perguntei por esta e espero a sua resposta: não conto falha nem encerro enquanto ela não vem.
      if (com.perguntou === "teto" || com.perguntou === "desistida" || com.perguntou === "parada") return com;
      // Saiu de uma que o usuário parou: não volta sozinha, pergunta.
      if (parada(t, todas)) return perguntar(com, "parada");
      // Sem vaga agora (Parar tudo, ou três retomadas ao mesmo tempo): ela espera a vez, sem contar falha.
      if (!temVaga()) return { ...com, estado: "travada" };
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
