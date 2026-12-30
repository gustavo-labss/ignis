// Como uma automação roda. Quem fala com os bots, com as anotações e com o Kanban chega por `Maos`,
// então estas regras são testadas sem o aplicativo (testes/fluxo.test.ts).
import { alcance, ehBloco, type Agente, type Bloco, type BlocoPronto, type Condicao, type Porta, type Quadro, type Saida } from "./modelo.ts";

export type Resultado = {
  ok: boolean;
  texto: string;
  /** Dados "nome: valor" que o caminho juntou até aqui, para as próximas etapas. */
  campos?: Record<string, string>;
  /** Porta por onde seguiu, numa condição. */
  porta?: Porta;
  em: number;
};
export type Resultados = Record<string, Resultado>;

/** O que a automação precisa do resto do IGNIS. */
export type Maos = {
  perguntar: (bot: string, pedido: string) => Promise<{ ok: boolean; texto: string }>;
  entregar: (s: Saida, titulo: string, texto: string) => Promise<void>;
  /** Uma automação pronta: o que ela achou e os dados para as próximas etapas. */
  pronta: (b: BlocoPronto) => Promise<{ texto: string; campos?: Record<string, string> }>;
};

/** Linhas "nome: valor" da resposta: é assim que um bot devolve dados para as próximas etapas. */
export function lerCampos(resposta: string): Record<string, string> {
  const campos: Record<string, string> = {};
  for (const linha of resposta.split("\n")) {
    const m = linha.match(/^[\s>*-]*[*_`]*([\p{L}][\p{L}\d _-]{0,30}?)[*_`]*\s*:[*_`]*\s*(.+?)\s*$/u);
    if (m && !/^\/\//.test(m[2])) campos[chave(m[1])] = m[2].replace(/^[*_`]+|[*_`]+$/g, "");
  }
  return campos;
}
const chave = (s: string) => s.trim().toLowerCase();

/** Os campos que foram pedidos pelo nome exato, que pode ter qualquer sinal: "PR aberto?", "status/PR". */
export function lerPedidos(resposta: string, nomes: string[]): Record<string, string> {
  const campos: Record<string, string> = {};
  const limpa = (s: string) => s.replace(/^[\s>*_`-]+|[*_`\s]+$/g, "");
  for (const linha of resposta.split("\n")) {
    const texto = limpa(linha);
    for (const nome of nomes) {
      if (!chave(texto).startsWith(chave(nome))) continue;
      const m = texto.slice(nome.trim().length).match(/^[*_`\s]*:([\s\S]*)$/);
      if (m) campos[chave(nome)] = limpa(m[1]);
    }
  }
  return campos;
}

/** "Sim", "yes" e "true" são a mesma resposta; acento, caixa e ponto final não contam. */
const normal = (s: string) => {
  const t = s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase().replace(/[.!]+$/, "");
  return ["sim", "yes", "true"].includes(t) ? "sim" : ["nao", "no", "false"].includes(t) ? "nao" : t;
};

export function avaliar(c: Condicao, recebido: string, campos: Record<string, string>): boolean {
  const valor = normal(c.valor);
  const alvo = c.campo.trim() ? normal(campos[chave(c.campo)] ?? "") : normal(recebido);
  if (c.operador === "igual") return alvo === valor;
  if (c.operador === "diferente") return alvo !== valor;
  const tem = !!valor && alvo.includes(valor);
  return c.operador === "contem" ? tem : !tem;
}

/** Troca {resultado} e {campo} pelo que veio das etapas anteriores. O que não existe fica como está. */
export const preencher = (texto: string, recebido: string, campos: Record<string, string>) =>
  texto.replace(/\{([^{}\n]{1,40})\}/g, (tudo, nome: string) => (chave(nome) === "resultado" ? recebido : (campos[chave(nome)] ?? tudo)));

const seguintes = (q: Quadro, id: string) => q.ligacoes.filter((l) => l.de === id).map((l) => q.itens.find((i) => i.id === l.para)!);

/** Campos que as etapas seguintes vão ler, até o próximo bot: ele é quem responde dali em diante. */
export function camposPedidos(q: Quadro, a: Agente): string[] {
  const nomes = new Map<string, string>();
  const pede = (nome: string) => chave(nome) && chave(nome) !== "resultado" && !nomes.has(chave(nome)) && nomes.set(chave(nome), nome.trim());
  const vistos = new Set<string>();
  const fila = seguintes(q, a.id);
  while (fila.length) {
    const b = fila.shift()!;
    if (vistos.has(b.id)) continue;
    vistos.add(b.id);
    if (b.tipo === "condicao") {
      pede(b.campo);
      fila.push(...seguintes(q, b.id));
    }
    const texto = b.tipo === "saida" ? `${b.titulo} ${b.texto}` : b.tipo === "agente" ? b.pedido : "";
    for (const m of texto.matchAll(/\{([^{}\n]{1,40})\}/g)) pede(m[1]);
  }
  return [...nomes.values()];
}

export function pedidoDo(q: Quadro, a: Agente, recebido: string, campos: Record<string, string>): string {
  const partes = [preencher(a.pedido, recebido, campos).trim() || "Faça agora o que está descrito na sua função."];
  if (recebido && !a.pedido.includes("{resultado}")) partes.push(`Recebido da etapa anterior:\n\n${recebido}`);
  const pedidos = camposPedidos(q, a);
  if (pedidos.length) partes.push(`Termine a resposta com estas linhas, uma por linha, só com o valor depois dos dois pontos:\n${pedidos.map((n) => `${n}: valor`).join("\n")}`);
  return partes.join("\n\n");
}

/** O que falta para esta etapa poder rodar, ou "". */
export function falta(b: Bloco): string {
  if (b.tipo === "agente" && !b.bot) return "Escolha o bot.";
  if (b.tipo === "condicao" && !b.valor.trim()) return "Diga com o que comparar.";
  return "";
}

type Opcoes = {
  /** Só esta etapa, com o que as anteriores já tinham devolvido. */
  so?: string;
  /** Gatilhos que dispararam; sem isto, todos. Num quadro com dois, um não puxa o caminho do outro. */
  de?: string[];
  resultados?: Resultados;
  parado?: () => boolean;
  /** Etapa que começou, e depois o resultado dela. */
  aoMudar: (bloco: string, r: Resultado | "rodando") => void;
};

/**
 * Roda a automação a partir dos gatilhos, na ordem das ligações. Uma etapa roda uma vez, quando tudo o que
 * leva a ela já terminou, e só se algum caminho chegou até ela. Uma falha para só o caminho dela.
 */
export async function rodarFluxo(q: Quadro, maos: Maos, { so, de, resultados = {}, parado = () => false, aoMudar }: Opcoes): Promise<{ ok: boolean; rodaram: number }> {
  const blocos = q.itens.filter(ehBloco);
  const feitos: Resultados = so ? { ...resultados } : {};
  const chegadas = (id: string) => q.ligacoes.filter((l) => l.para === id);
  const vale = (l: { de: string; porta: Porta }) => {
    const r = feitos[l.de];
    return !!r?.ok && (!l.porta || r.porta === l.porta);
  };

  const executar = async (b: Bloco): Promise<Resultado> => {
    const vindos = chegadas(b.id).filter(vale);
    const recebido = vindos.map((l) => feitos[l.de].texto).filter(Boolean).join("\n\n");
    const campos: Record<string, string> = Object.assign({}, ...vindos.map((l) => feitos[l.de].campos ?? lerCampos(feitos[l.de].texto)));
    const pronto = (texto: string, resto: Partial<Resultado> = {}): Resultado => ({ ok: true, texto, campos, em: Date.now(), ...resto });
    const problema = falta(b);
    if (problema) return pronto(problema, { ok: false });
    if (b.tipo === "gatilho") return pronto("");
    if (b.tipo === "agente") {
      const r = await maos.perguntar(b.bot, pedidoDo(q, b, recebido, campos));
      return pronto(r.texto, { ok: r.ok, campos: { ...campos, ...lerCampos(r.texto), ...lerPedidos(r.texto, camposPedidos(q, b)) } });
    }
    if (b.tipo === "pronta") {
      const r = await maos.pronta(b);
      return pronto(r.texto, { campos: { ...campos, ...r.campos } });
    }
    // A condição só escolhe o caminho: o que ela recebeu segue para a próxima etapa.
    if (b.tipo === "condicao" && b.campo.trim() && campos[chave(b.campo)] === undefined) return pronto(`A resposta não trouxe o campo "${b.campo.trim()}".`, { ok: false });
    if (b.tipo === "condicao") return pronto(recebido, { porta: avaliar(b, recebido, campos) ? "sim" : "nao" });
    const texto = preencher(b.texto, recebido, campos).trim() || recebido;
    await maos.entregar(b, preencher(b.titulo, recebido, campos).trim() || q.nome, texto);
    return pronto(texto);
  };

  let rodaram = 0;
  let ok = true;
  const rodar = async (b: Bloco) => {
    aoMudar(b.id, "rodando");
    const r = await executar(b).catch((e): Resultado => ({ ok: false, texto: String(e), em: Date.now() }));
    feitos[b.id] = r;
    rodaram++;
    ok &&= r.ok;
    aoMudar(b.id, r);
  };

  if (so) {
    const b = blocos.find((x) => x.id === so);
    if (b) await rodar(b);
    return { ok, rodaram };
  }
  const passados = new Set<string>();
  while (!parado()) {
    // Quem já tem todas as etapas anteriores resolvidas roda junto com os outros da mesma vez.
    const vez = blocos.filter((b) => !passados.has(b.id) && chegadas(b.id).every((l) => passados.has(l.de)));
    if (!vez.length) break;
    vez.forEach((b) => passados.add(b.id));
    await Promise.all(vez.filter((b) => (b.tipo === "gatilho" && (!de || de.includes(b.id))) || chegadas(b.id).some(vale)).map(rodar));
  }
  return { ok, rodaram };
}

/** A pasta que um gatilho de commit vigia é a do primeiro bot no caminho dele. */
export const primeiroBot = (q: Quadro, gatilho: string): Agente | undefined => {
  for (const id of alcance(q.ligacoes, [gatilho])) {
    const b = q.itens.find((i) => i.id === id);
    if (b?.tipo === "agente" && b.bot) return b;
  }
};
