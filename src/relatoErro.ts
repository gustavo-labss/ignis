// Do erro à issue no GitHub, sem tela: o que é tirado do texto, como ele é montado e o endereço que
// abre a issue já preenchida. O repositório é público: na dúvida, sai. Quem envia é o usuário, no GitHub.

export const NOVA_ISSUE = "https://github.com/gustavo-labss/ignis/issues/new";

/** Maior endereço que o GitHub aceita com folga. */
const MAX_ENDERECO = 7000;
const MAX_ERRO = 2000;

/**
 * Pastas e arquivos com caminho inteiro (Windows, rede, Mac e Linux). Fica só o último pedaço. No
 * Linux e no Mac vale qualquer caminho desde a raiz com duas partes ou mais. Aspa entre letras faz
 * parte do nome (D'Avila); solta, fecha o caminho.
 */
const CAMINHO =
  /(?:\\\\\?\\)?(?:\b[A-Za-z]:[\\/]|\\\\[\w.$-]+\\|(?<![\w.…\\/-])(?:~[\\/]|\/(?=[^\s\\/"'`<>|]+\/)))(?:[^\r\n"'`<>|*?:;]|(?<=[A-Za-zÀ-ÿ])'(?=[A-Za-zÀ-ÿ]))*/g;

/** Endereços que podem ficar: os da própria máquina e os do repositório do IGNIS. */
const ENDERECO_LIVRE = /^[a-z]+:\/\/(?:localhost|127\.0\.0\.1|tauri\.localhost|ipc\.localhost|github\.com\/gustavo-labss\/ignis)(?:[:/]|$)/i;

const SEGREDOS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[chave removida]"],
  // senha passada na linha de comando: "-u nome:senha", "--password x", "sshpass -p x"
  [/((?<![\w-])(?:-[A-Za-z]*[uU]|--(?:proxy-)?user)[ \t=]*)(?!\[removido\])("[^"\r\n]*:[^"\r\n]*"|'[^'\r\n]*:[^'\r\n]*'|[^\s:"']+:[^\s"']+)/g, "$1[removido]"],
  [
    /((?<![\w-])--?(?:password|passwd|pwd|senha|token|secret|client-secret|api-?key|access-?key|auth|user)[\w-]*(?:[ \t]+|=))(?!\[removido\])("[^"\r\n]*"|'[^'\r\n]*'|[^\s"']+)/gi,
    "$1[removido]",
  ],
  [/(\bsshpass[ \t]+-p[ \t]*)(?!\[removido\])("[^"\r\n]*"|'[^'\r\n]*'|[^\s"']+)/g, "$1[removido]"],
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/g, "$1 [removido]"],
  [
    /((?:senha|password|passwd|pass(?![a-z])|pwd|secret|token|api[_-]?key|access[_-]?key|authorization|cookie|user ?id|uid|username|usu[aá]rio)[\w-]*["']?[ \t]*[:=][ \t]*)(?!\[removido\])("[^"\r\n]*"|'[^'\r\n]*'|[^\s"',;}]+)/gi,
    "$1[removido]",
  ],
  [/\b(?:gh[pousr]_[A-Za-z0-9]{16,}|github_pat_\w{20,}|sk-[\w-]{16,}|(?:AKIA|ASIA)[A-Z0-9]{16}|AIza[\w-]{30,}|xox[abprs]-[\w-]{10,}|eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]+)/g, "[removido]"],
];

/** Servidores de todo mundo, que ajudam a entender o erro. Com caminho depois, saem como os outros. */
const SERVIDORES_PUBLICOS = /^(?:(?:api\.)?github\.com|api\.anthropic\.com|claude\.ai|registry\.npmjs\.org|crates\.io)(?::\d+)?\/?$|^github\.com\/gustavo-labss\/ignis(?:\/|$)/i;

/**
 * Servidor escrito sem "http://": com ponto e final conhecido, com porta e caminho, ou logo depois de
 * um aviso de conexão. Os finais valem só em minúsculas, para não pegar "System.IO" nem "console.info".
 */
const SERVIDORES: RegExp[] = [
  /(?<![\w@.-])(?:(?:[A-Za-z0-9-]+\.)+(?:com|net|org|br|io|gov|edu|pt|cloud|local|internal|corp|lan|intranet)|(?:[A-Za-z0-9-]+\.){2,}(?:app|dev|info|tech|co|ai))(?![\w-]|\.\w)(?::\d+)?(?:\/[^\s"'`<>)\]]*)?/g,
  /(?<![\w@./-])(?!localhost:)[A-Za-z][A-Za-z0-9-]*:\d{2,5}\/[^\s"'`<>)\]]*/g,
  /(?<=(?:ENOTFOUND|ECONNREFUSED|EAI_AGAIN|ETIMEDOUT|resolve host(?:name)?:?|\b[Hh]ost=|\bServer=|\bData Source=)[ \t]*)(?!localhost\b|127\.|\[)[A-Za-z0-9][\w.-]*(?::\d+)?/g,
];

const semServidores = (texto: string) => SERVIDORES.reduce((t, regra) => t.replace(regra, (achado) => (SERVIDORES_PUBLICOS.test(achado) ? achado : "[endereço]")), texto);

const DADOS_PESSOAIS: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b/g, "[email]"],
  [/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, "[documento]"],
  [/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, "[documento]"],
  [/(?:\+55[ ]?)?\(\d{2}\)[ ]?9?\d{4}-?\d{4}/g, "[telefone]"],
  [/(?<![\w.-])(?:\d{14}|\d{11})(?![\w.-])/g, "[número]"],
  [/\b(?!127\.0\.0\.1|0\.0\.0\.0)(?:\d{1,3}\.){3}\d{1,3}\b/g, "[ip]"],
  // Sobra comprida com cara de chave: letra maiúscula, minúscula e número juntos.
  [/\b(?=[\w+-]*[a-z])(?=[\w+-]*[A-Z])(?=[\w+-]*\d)[\w+-]{40,}={0,2}/g, "[removido]"],
];

const escapar = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Tira caminhos; devolve também o nome do usuário achado neles, para sair do resto do texto. */
function semCaminhos(texto: string): { texto: string; nomes: string[] } {
  const nomes: string[] = [];
  const limpo = texto.replace(CAMINHO, (achado) => {
    const caminho = achado.trimEnd();
    const partes = caminho.split(/[\\/]+/).filter(Boolean);
    const casa = partes.findIndex((p) => /^(users|home)$/i.test(p));
    const nome = casa >= 0 ? partes[casa + 1] : undefined;
    if (nome && partes.length > casa + 2 && nome.length >= 3) nomes.push(nome);
    // a pasta pessoal sozinha tem o nome da pessoa no fim
    const soACasa = casa >= 0 && partes.length <= casa + 2;
    return (soACasa ? "~" : `…/${partes[partes.length - 1]}`) + achado.slice(caminho.length);
  });
  return { texto: limpo, nomes };
}

/** Texto sem segredo e sem dado pessoal reconhecível. Passar duas vezes dá o mesmo resultado. */
export function limpar(bruto: string): string {
  let texto = bruto.replace(/file:\/\/\/?(?=[A-Za-z]:)/g, "").replace(/file:\/\/(?=\/)/g, "");
  // O endereço de um repositório ou servidor diz o nome do cliente e pode levar a senha junto.
  texto = texto.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'`<>)\]]+/gi, (url) => (ENDERECO_LIVRE.test(url) && !/[?@]/.test(url) ? url : "[endereço]"));
  texto = texto.replace(/\b[\w.-]+@[\w.-]+:(?!\/\/)[\w./~-]+/g, "[endereço]");
  for (const [regra, troca] of SEGREDOS) texto = texto.replace(regra, troca);
  texto = texto.replace(/\b[A-Za-z]--Users-[\w-]+/g, "[pasta]");
  const sem = semCaminhos(texto);
  texto = sem.texto;
  for (const nome of sem.nomes) texto = texto.replace(new RegExp(`(?<![\\p{L}\\d])${escapar(nome)}(?![\\p{L}\\d])`, "giu"), "[usuário]");
  for (const [regra, troca] of DADOS_PESSOAIS) texto = texto.replace(regra, troca);
  return semServidores(texto);
}

export type Relato = { titulo: string; texto: string };

/** O que vai na janela, já limpo, para o usuário ler e completar. */
export function montarRelato({ erro, versao, sistema }: { erro: string; versao: string; sistema: string }): Relato {
  // limpa antes de cortar: cortar primeiro deixaria meia chave, que nenhuma regra reconhece
  const limpo = limpar(erro.trim());
  const corpo = limpo.length > MAX_ERRO ? `${limpo.slice(0, MAX_ERRO)}\n… (cortado)` : limpo;
  const primeira = limpo.split("\n")[0].slice(0, 80).trim();
  return {
    titulo: primeira ? `Erro: ${primeira}` : "Erro no IGNIS",
    texto: [
      "## O que eu estava fazendo",
      "",
      "",
      "## Erro",
      "",
      "```",
      corpo.split("```").join("'''") || "(escreva aqui o que apareceu)",
      "```",
      "",
      `IGNIS ${versao || "em desenvolvimento"} · ${sistema}`,
    ].join("\n"),
  };
}

/** Endereço que abre a issue preenchida. Texto grande demais é cortado no fim. */
export function enderecoDaIssue({ titulo, texto }: Relato): { url: string; cortado: boolean } {
  const montar = (corpo: string) => `${NOVA_ISSUE}?${new URLSearchParams({ title: titulo.slice(0, 200), body: corpo })}`;
  let corpo = texto;
  let url = montar(corpo);
  while (url.length > MAX_ENDERECO && corpo.length > 0) {
    corpo = corpo.slice(0, Math.floor(corpo.length * 0.9));
    url = montar(`${corpo}\n… (cortado)`);
  }
  return { url, cortado: corpo.length < texto.length };
}

// ---------- erros que ninguém tratou ----------

const recentes: string[] = [];

/** Guarda os três últimos, só na memória: nada vai para o disco. */
export function guardarErro(erro: unknown): void {
  const e = erro as { message?: string; stack?: string } | null;
  const pilha = e?.stack?.split("\n").slice(0, 6).join("\n") ?? "";
  const mensagem = e?.message ?? String(erro);
  const texto = pilha.includes(mensagem) ? pilha : `${mensagem}\n${pilha}`.trim();
  if (!texto || /ResizeObserver loop/.test(texto) || recentes.includes(texto)) return;
  recentes.push(texto);
  if (recentes.length > 3) recentes.shift();
}

export const errosRecentes = (): string => [...recentes].reverse().join("\n\n");
