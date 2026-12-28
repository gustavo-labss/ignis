// Regras da compactação automática: quando dá para mandar /compact num terminal sem atrapalhar ninguém.

/** O que o Claude Code deve guardar ao resumir, para o trabalho continuar de onde estava. */
const GUARDAR =
  "Guarde o objetivo atual, o pedido em andamento, as decisões já tomadas e o motivo, os arquivos alterados, os comandos que importam, os erros encontrados e os próximos passos, para continuar o trabalho de onde parou.";
export const COMANDO_COMPACTAR = `/compact ${GUARDAR}`;

/** Parado há menos que isto, ele ainda pode estar no meio da resposta. */
const PARADO_MS = 8_000;
/** Tempo mínimo entre duas compactações do mesmo terminal. */
const INTERVALO_MS = 5 * 60_000;

type Situacao = {
  usado: number | null;
  limite: number;
  agora: number;
  ultimaSaida: number;
  temRascunho: boolean;
  ultimaVez?: number;
};

export function deveCompactar({ usado, limite, agora, ultimaSaida, temRascunho, ultimaVez }: Situacao): boolean {
  return usado !== null && usado >= limite && !temRascunho && agora - ultimaSaida >= PARADO_MS && agora - (ultimaVez ?? 0) >= INTERVALO_MS;
}

// ---------- Texto que a pessoa começou e não enviou ----------

const rascunhos = new Set<string>();
export const temRascunho = (id: string) => rascunhos.has(id);
/** Terminal que veio de outra janela: não se sabe se havia algo escrito. */
export const suporRascunho = (id: string) => void rascunhos.add(id);

/** Acompanha as teclas de um terminal. Enter e Ctrl+C esvaziam o campo; uma letra ou uma colagem, não. */
export function anotarTeclas(id: string, data: string) {
  if (data === "\r" || data === "\x03") rascunhos.delete(id);
  // Setas e respostas automáticas do terminal começam com ESC e não escrevem nada.
  else if (!data.startsWith("\x1b") || data.startsWith("\x1b[200~")) rascunhos.add(id);
}
