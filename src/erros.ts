// O sistema fala inglês: "No space left on device (os error 28)". Quem usa o IGNIS, não. Aqui a mensagem
// do sistema vira uma frase em português, para entrar no meio de um recado ("Não consegui salvar a
// anotação: não há espaço no disco."). O que não conhecemos vai como veio, em vez de virar "erro".

const EM_PORTUGUES: [RegExp, string][] = [
  [/no space left on device|not enough space|disk (is )?full/i, "não há espaço no disco"],
  [/read-only file system|write-protected/i, "o disco só deixa ler"],
  [/permission denied|operation not permitted|access is denied/i, "o sistema não deu permissão"],
  [/no such file or directory|(the system )?cannot find the (file|path) specified/i, "a pasta não está mais aí"],
  [/is a directory|not a directory/i, "há uma pasta no lugar do arquivo"],
  [/too many open files/i, "há arquivos demais abertos"],
  [/file name too long/i, "o nome do arquivo é comprido demais"],
  [/device or resource busy|(the process cannot access the file because it is )?being used by another process/i, "o arquivo está aberto em outro programa"],
  [/input\/output error/i, "o disco deu erro de leitura ou gravação"],
  [/quota ?exceeded(error)?/i, "o limite de espaço deste computador acabou"],
];

/**
 * A mensagem do sistema dita em português, sem o número do erro. Só o trecho do sistema é trocado: o que
 * veio antes dele ("Não consegui ler a imagem x.png: …") diz de que arquivo se trata e não pode sumir.
 */
export function emPortugues(erro: unknown): string {
  const texto = String(erro instanceof Error ? erro.message : erro)
    .replace(/\s*\(os error \d+\)/i, "")
    .trim();
  const achado = EM_PORTUGUES.find(([re]) => re.test(texto));
  if (!achado) return texto;
  const [re, frase] = achado;
  // Só o trecho do sistema, e nada mais: aí a frase vai sozinha, sem a pontuação que sobrava.
  const resto = texto.replace(re, "").replace(/^[\s.:;,-]+|[\s.:;,-]+$/g, "");
  return resto ? texto.replace(re, frase) : frase;
}

/**
 * O motivo no meio de um recado ("Não consegui salvar a anotação: …."): sem o ponto final, que é de quem
 * escreve o recado. Com a tradução só do trecho do sistema, o motivo já pode vir com ponto próprio.
 */
export const comoMotivo = (erro: unknown) => emPortugues(erro).replace(/[\s.]+$/, "");

/** O trecho vira frase inteira: começa com maiúscula e termina com ponto. */
export function comoFrase(texto: string): string {
  const t = texto.trim();
  return t ? `${t[0].toUpperCase()}${t.slice(1)}${/[.!?…:]$/.test(t) ? "" : "."}` : t;
}
