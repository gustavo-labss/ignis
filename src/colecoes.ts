// O que o IGNIS guarda em arquivos .md e sabe exportar e importar.
// Cada coleção diz como listar o que tem e como receber um arquivo; a tela e os botões são os mesmos
// para todas (useTroca.tsx). Uma coleção nova é um item a mais em COLECOES.
import { invoke } from "@tauri-apps/api/core";
import { comMemoria, criarBot, lerArquivo, lerBot } from "./robos";
import { NOME_DA_IGNIS } from "./ignis";
import { juntarDaily, longDate, newId, readBoard, tituloDaNota, writeBoard } from "./board";

export type ArquivoMd = { nome: string; texto: string };
/** `nome` é o do arquivo exportado, sem ".md". */
export type ItemMd = ArquivoMd & { titulo: string; sub?: string };
export type Recebido = "novo" | "igual" | "juntado" | "ignorado";

export type Colecao = {
  id: "skills" | "notas" | "daily" | "bots";
  nome: string;
  listar: () => Promise<ItemMd[]>;
  /** Guarda um arquivo importado, sem apagar nem substituir o que já existe. */
  receber: (arquivo: ArquivoMd) => Promise<Recebido>;
};

/** Deixa um texto servir de nome de arquivo no Windows e no Mac. */
export function nomeSeguro(texto: string): string {
  const limpo = texto
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 80)
    .replace(/^[. ]+|[. ]+$/g, "");
  return !limpo || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(limpo) ? `arquivo ${limpo}`.trim() : limpo;
}

/** O nome, ou "nome (2)", "nome (3)"… até um livre. Maiúsculas não diferenciam arquivos. */
export function nomeLivre(nome: string, usados: Iterable<string>): string {
  const lista = new Set([...usados].map((u) => u.toLowerCase()));
  let livre = nome;
  for (let n = 2; lista.has(livre.toLowerCase()); n++) livre = `${nome} (${n})`;
  return livre;
}

const mesmoTexto = (a: string, b: string) => a.trim() === b.trim();
const semPasta = (nome: string) => nome.split("/").pop()!;

/** A descrição do cabeçalho da skill (formato do Claude Code), se houver. */
export const descricaoDaSkill = (texto: string) =>
  texto.match(/^---\n([\s\S]*?)\n---/)?.[1].match(/^description:\s*(.+)$/m)?.[1].replace(/^["']|["']$/g, "") ?? "";

export const listarSkills = () => invoke<[string, ArquivoMd[]]>("skills_list");

const SKILLS: Colecao = {
  id: "skills",
  nome: "Skills",
  listar: async () => (await listarSkills())[1].map((s) => ({ ...s, titulo: s.nome, sub: descricaoDaSkill(s.texto) || undefined })),
  receber: async ({ nome, texto }) => {
    const atuais = (await listarSkills())[1];
    const alvo = nomeSeguro(semPasta(nome));
    const parecidas = atuais.filter((s) => s.nome.toLowerCase().startsWith(alvo.toLowerCase()));
    if (parecidas.some((s) => mesmoTexto(s.texto, texto))) return "igual";
    await invoke("skill_save", { name: nomeLivre(alvo, atuais.map((s) => s.nome)), text: texto });
    return "novo";
  },
};

type Nota = { id: string; text: string; changed: number; archived: boolean };
const ARQUIVADAS = "arquivadas";

const NOTAS: Colecao = {
  id: "notas",
  nome: "Minhas anotações",
  listar: async () => {
    const usados: string[] = [];
    return (await invoke<Nota[]>("notes_list")).map((n) => {
      const titulo = tituloDaNota(n.text);
      const base = nomeSeguro(titulo);
      const nome = nomeLivre(n.archived ? `${ARQUIVADAS}/${base}` : base, usados);
      usados.push(nome);
      return { nome, titulo, texto: n.text, sub: n.archived ? "Arquivada" : undefined };
    });
  },
  receber: async ({ nome, texto }) => {
    if (!texto.trim()) return "ignorado";
    const atuais = await invoke<Nota[]>("notes_list");
    if (atuais.some((n) => mesmoTexto(n.text, texto))) return "igual";
    const id = newId();
    await invoke("note_save", { id, text: texto });
    if (nome.startsWith(`${ARQUIVADAS}/`)) await invoke("note_archive", { id, archived: true });
    return "novo";
  },
};

const DAILY: Colecao = {
  id: "daily",
  nome: "Daily",
  listar: async () => {
    const datas = await invoke<string[]>("daily_dates");
    const textos = await Promise.all(datas.map((d) => readBoard(`daily/${d}.md`)));
    return datas.map((d, i) => ({ nome: d, titulo: longDate(d), sub: d, texto: textos[i] ?? "" }));
  },
  receber: async ({ nome, texto }) => {
    // O nome do arquivo é o dia: AAAA-MM-DD.
    const data = semPasta(nome);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(data)) || !texto.trim()) return "ignorado";
    const arquivo = `daily/${data}.md`;
    const atual = await readBoard(arquivo);
    const junto = atual === null ? texto : juntarDaily(data, atual, texto);
    if (atual !== null && mesmoTexto(atual, junto)) return "igual";
    await writeBoard(arquivo, junto);
    return atual === null ? "novo" : "juntado";
  },
};

type BotNoDisco = { bot: string; memoria: string };
const listarBots = async () => (await invoke<[string, BotNoDisco[]]>("bots_list"))[1];

const BOTS: Colecao = {
  id: "bots",
  nome: "Bots",
  // Uma pasta por projeto; cada arquivo leva a função, a configuração e a memória.
  listar: async () => {
    const usados: string[] = [];
    return (await listarBots()).map(({ bot, memoria }) => {
      const { nome: titulo, grupo } = lerBot(bot, "Bot");
      const base = nomeSeguro(titulo);
      const nome = nomeLivre(grupo ? `${nomeSeguro(grupo)}/${base}` : base, usados);
      usados.push(nome);
      return { nome, titulo, texto: comMemoria(bot, memoria) };
    });
  },
  receber: async ({ nome, texto }) => {
    if (!texto.trim()) return "ignorado";
    const atuais = await listarBots();
    if (atuais.some((b) => mesmoTexto(comMemoria(b.bot, b.memoria), texto))) return "igual";
    const { config: c, memoria } = lerArquivo(texto, semPasta(nome));
    const livre = nomeLivre(c.nome, [NOME_DA_IGNIS, ...atuais.map((b) => lerBot(b.bot, "Bot").nome)]);
    // Um bot que veio de fora não começa rodando sozinho, mexendo em nada nem mandando em ninguém: quem importa liga.
    await criarBot({ ...c, nome: livre, gatilho: "manual", acesso: "leitura", coordena: false }, memoria);
    return "novo";
  },
};

export const COLECOES = { skills: SKILLS, notas: NOTAS, daily: DAILY, bots: BOTS };
