// Imagens anexadas a uma mensagem: o que entra, com que nome é guardado e como aparece no texto que o agente recebe.
// Regras sem tela; o que está sendo escrito fica em rascunhos.ts.

export const MAX_ANEXOS = 5;
export const MAX_BYTES = 5 * 1024 * 1024;

const EXTENSOES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" };
export const TIPOS_ACEITOS = Object.keys(EXTENSOES);

/** O que se precisa saber de um arquivo (um `File` serve). */
export type Arquivo = { name: string; type: string; size: number };

/** O tipo da imagem, ou "" se não for uma aceita. Sem tipo informado, vale o fim do nome. */
function tipoDe({ name, type }: Arquivo): string {
  if (type) return type in EXTENSOES ? type : "";
  const fim = name.split(".").pop()!.toLowerCase();
  return TIPOS_ACEITOS.find((t) => EXTENSOES[t] === (fim === "jpeg" ? "jpg" : fim)) ?? "";
}

/** Começo da chave de um rascunho do Kanban; os outros são de um bot. */
export const CHAVE_DO_KANBAN = "kanban:";
export type Onde = "mensagem" | "tarefa";

export const avisoDoLimite = (sobraram: number, onde: Onde = "mensagem") =>
  `Só cabem ${MAX_ANEXOS} imagens por ${onde}. ${sobraram === 1 ? "1 ficou de fora" : `${sobraram} ficaram de fora`}.`;

/** Separa o que entra do que não entra. `aviso` diz por quê, e fica vazio quando tudo entrou. */
export function triar<T extends Arquivo>(jaTem: number, arquivos: T[], onde: Onde = "mensagem"): { aceitos: T[]; aviso: string } {
  const bons: T[] = [];
  const avisos: string[] = [];
  for (const a of arquivos) {
    const nome = a.name || "O arquivo";
    if (!tipoDe(a)) avisos.push(`${nome} não entrou: só aceito imagem png, jpg, gif ou webp.`);
    else if (!a.size) avisos.push(`${nome} não entrou: está vazio.`);
    else if (a.size > MAX_BYTES) avisos.push(`${nome} não entrou: passa de 5 MB.`);
    else bons.push(a);
  }
  const vagas = Math.max(0, MAX_ANEXOS - jaTem);
  if (bons.length > vagas) avisos.push(avisoDoLimite(bons.length - vagas, onde));
  return { aceitos: bons.slice(0, vagas), aviso: avisos.join(" ") };
}

/** Nome com que a imagem é guardada: o do arquivo, com o fim que corresponde ao tipo. */
export const nomeDoAnexo = (a: Arquivo) => `${a.name.replace(/\.[^.]*$/, "") || "imagem"}.${EXTENSOES[tipoDe(a)]}`;

/** Só o conteúdo, sem o "data:image/png;base64,". */
export const base64De = (url: string) => url.slice(url.indexOf(",") + 1);

/** O nome para mostrar, sem a pasta e sem os números que o Rust põe na frente para não repetir (anexos.rs). */
export const nomeDoCaminho = (caminho: string) => (caminho.split(/[\\/]/).pop() ?? caminho).replace(/^\d{13}-\d+-/, "");

const CHAMADA = "Imagens anexadas a esta mensagem (abra cada uma com a ferramenta Read):";

/** A mensagem como o agente a recebe: o texto e, depois, um caminho por linha. */
export function comAnexos(texto: string, caminhos: string[]): string {
  if (!caminhos.length) return texto;
  return [texto.trim(), `${CHAMADA}\n${caminhos.join("\n")}`].filter(Boolean).join("\n\n");
}

/** O inverso de `comAnexos`, para a conversa mostrar os anexos sem o texto feito para o agente. */
export function separarAnexos(pedido: string): { texto: string; caminhos: string[] } {
  const i = pedido.lastIndexOf(CHAMADA);
  const caminhos = i < 0 ? [] : pedido.slice(i + CHAMADA.length).split("\n").map((l) => l.trim()).filter(Boolean);
  if (!caminhos.length || (i > 0 && !pedido.slice(0, i).endsWith("\n\n"))) return { texto: pedido, caminhos: [] };
  return { texto: pedido.slice(0, i).trimEnd(), caminhos };
}
