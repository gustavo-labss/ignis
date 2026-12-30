// Contas com caminhos de arquivo, iguais no Mac e no Windows.

/** Troca as barras do Windows pelas barras normais, como o Rust devolve. */
export const normalizar = (caminho: string): string => caminho.replace(/\\/g, "/");

/** Quantas letras a raiz ocupa: `/`, `C:\` ou `\\servidor\pasta`. Zero quando é um caminho solto. */
export const tamanhoDaRaiz = (caminho: string): number => {
  if (/^[A-Za-z]:[/\\]/.test(caminho)) return 3;
  if (/^[/\\]{2}/.test(caminho)) {
    const resto = caminho.slice(2);
    const servidor = resto.search(/[/\\]/);
    if (servidor < 0) return caminho.length;
    const pasta = resto.slice(servidor + 1).search(/[/\\]/);
    if (pasta < 0) return caminho.length;
    return 2 + servidor + 1 + pasta + 1;
  }
  if (/^[/\\]/.test(caminho)) return 1;
  return 0;
};

/** A pasta em que o arquivo está, com a barra do próprio sistema. Na raiz, a raiz inteira. */
export const pastaDoArquivo = (caminho: string): string => {
  const corte = Math.max(caminho.lastIndexOf("/"), caminho.lastIndexOf("\\"));
  if (corte < 0) return caminho;
  const raiz = tamanhoDaRaiz(caminho);
  return corte < raiz ? caminho.slice(0, raiz) : caminho.slice(0, corte);
};

const ehDoWindows = (caminho: string): boolean =>
  caminho.includes("\\") || /^[A-Za-z]:/.test(caminho);

/** O arquivo está dentro da pasta aberta? (Só no Windows maiúsculas e minúsculas dão no mesmo.) */
export const dentroDaPasta = (pasta: string | null, caminho: string): boolean => {
  if (!pasta) return false;
  const janela = ehDoWindows(pasta) || ehDoWindows(caminho);
  const igual = (t: string) => {
    const limpo = normalizar(t).replace(/\/+$/, "");
    return janela ? limpo.toLowerCase() : limpo;
  };
  return `${igual(caminho)}/`.startsWith(`${igual(pasta)}/`);
};
