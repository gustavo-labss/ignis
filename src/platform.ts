/** Último pedaço de um caminho: o nome da pasta ou do arquivo. */
export const ultimoNome = (caminho: string) => caminho.split("/").filter(Boolean).pop() ?? caminho;
export const isMac = /Mac/i.test(navigator.userAgent);
/** Tecla principal dos atalhos: Cmd no Mac, Ctrl no Windows e no Linux. */
export const MOD = isMac ? "Cmd" : "Ctrl";

/** O editor trabalha só com \n; a quebra original do arquivo é devolvida ao salvar. */
export type Eol = "\n" | "\r\n";
export const detectEol = (text: string): Eol => (text.includes("\r\n") ? "\r\n" : "\n");
export const toLf = (text: string) => text.replace(/\r\n?/g, "\n");
export const withEol = (text: string, eol: Eol) => (eol === "\n" ? text : text.replace(/\n/g, eol));
