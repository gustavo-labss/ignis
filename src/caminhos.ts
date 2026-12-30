// Contas com caminhos de arquivo, iguais no Mac e no Windows.

/** A pasta em que o arquivo está, com a barra do próprio sistema. */
export const pastaDoArquivo = (caminho: string): string => {
  const corte = Math.max(caminho.lastIndexOf("/"), caminho.lastIndexOf("\\"));
  return corte > 0 ? caminho.slice(0, corte) : caminho;
};

/** O arquivo está dentro da pasta aberta? (No Windows, maiúsculas e minúsculas dão no mesmo.) */
export const dentroDaPasta = (pasta: string | null, caminho: string): boolean => {
  if (!pasta) return false;
  const igual = (t: string) => t.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  return `${igual(caminho)}/`.startsWith(`${igual(pasta)}/`);
};
