// O sistema fala inglês: "No space left on device (os error 28)". Quem usa o IGNIS, não. Aqui a mensagem
// do sistema vira uma frase em português, para entrar no meio de um recado ("Não consegui salvar a
// anotação: não há espaço no disco."). O que não conhecemos vai como veio, em vez de virar "erro".

const EM_PORTUGUES: [RegExp, string][] = [
  [/no space left on device|not enough space|disk (is )?full/i, "não há espaço no disco"],
  [/read-only file system|write-protected/i, "o disco só deixa ler"],
  [/permission denied|operation not permitted|access is denied/i, "o sistema não deu permissão"],
  [/no such file or directory|cannot find the (file|path) specified/i, "a pasta não está mais aí"],
  [/is a directory|not a directory/i, "há uma pasta no lugar do arquivo"],
  [/too many open files/i, "há arquivos demais abertos"],
  [/file name too long/i, "o nome do arquivo é comprido demais"],
  [/(device or resource busy)|(being used by another process)/i, "o arquivo está aberto em outro programa"],
  [/input\/output error/i, "o disco deu erro de leitura ou gravação"],
  [/quota ?exceeded/i, "o limite de espaço deste computador acabou"],
];

/** A mensagem do sistema dita em português, sem o número do erro. */
export function emPortugues(erro: unknown): string {
  const texto = String(erro instanceof Error ? erro.message : erro)
    .replace(/\s*\(os error \d+\)/i, "")
    .trim();
  return EM_PORTUGUES.find(([re]) => re.test(texto))?.[1] ?? texto;
}
