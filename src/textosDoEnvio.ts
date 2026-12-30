// Os textos das telas do envio para a conta (spec 002), fora dos componentes para terem teste.
// Com um item só, tudo fica no singular: é o caso mais comum e o que mais incomoda errado.
import type { Fora } from "./sincronia";

/** Fechar o app ou atualizar: a mesma pergunta, com o verbo do que vai acontecer. */
export type Motivo = "fechar" | "atualizar";

/** "Fechar e enviar depois" ou "Atualizar e enviar depois". */
export const verbo = (motivo: Motivo) => (motivo === "atualizar" ? "Atualizar" : "Fechar");
/** "Se fechar, …" ou "Se atualizar, …". */
export const seVerbo = (motivo: Motivo) => (motivo === "atualizar" ? "atualizar" : "fechar");

/** Nome de cada tipo no singular e no plural, para a lista do que sairia daqui. */
const TIPOS: Record<string, [string, string]> = {
  anotacao: ["anotação", "anotações"],
  daily: ["daily", "dailies"],
  skill: ["skill", "skills"],
  quadro: ["automação", "automações"],
  bot: ["bot", "bots"],
  tarefa: ["tarefa", "tarefas"],
  tipos: ["lista de tipos de projeto", "listas de tipos de projeto"],
  imagem: ["imagem", "imagens"],
  consumo: ["total de consumo do Claude", "totais de consumo do Claude"],
};
export const nomeDoTipo = (tipo: string, n: number) => TIPOS[tipo]?.[n === 1 ? 0 : 1] ?? (n === 1 ? "item" : "itens");

/** Tela 4: o que cada botão da pergunta faz, antes de o usuário escolher. */
export function frasesDaSaida(total: number): string[] {
  const um = total === 1;
  return [
    um ? "Ele não está mais na sua conta." : "Eles não estão mais na sua conta.",
    `Manter e reenviar: ${um ? "continua neste computador e volta" : "continuam neste computador e voltam"} para a conta.`,
    `Tirar daqui: ${um ? "some" : "somem"} do IGNIS deste computador. Fica uma cópia guardada no computador, mas ainda não há tela para ${um ? "trazê-lo" : "trazê-los"} de volta.`,
    "Se não foi você que apagou no outro computador, mantenha.",
  ];
}

/** Tela 6: o título muda quando só há automação trabalhando. */
export function tituloDeQuemTrabalha(tipos: ("bot" | "quadro")[]): string {
  const um = tipos.length === 1;
  if (tipos.some((t) => t === "bot")) return um ? "Há um bot trabalhando" : "Há bots trabalhando";
  return um ? "Há uma automação trabalhando" : "Há automações trabalhando";
}

/** Tela 6: o que acontece com quem está trabalhando. */
export function oQueParaAgora(quantos: number, motivo: Motivo): string {
  const fim = quantos === 1 ? "ele para e fica registrado como interrompido" : "eles param e ficam registrados como interrompidos";
  return `Se ${seVerbo(motivo)}, ${fim}.`;
}

/** "1 item não foi para a conta", ou o nome quando é só um. */
export const emFalta = (fora: Fora[]) => (fora.length === 1 ? `"${fora[0].nome}" não foi para a conta.` : `${fora.length} itens não foram para a conta.`);

type Estado = {
  temConta: boolean;
  pergunta: boolean;
  fase: string;
  mensagem: string;
  faltaEnviar: boolean;
  fora: Fora[];
  /** Quantos avisos da sincronização estão esperando o "Entendi" na Conta. */
  avisos: number;
};

/** O começo da mensagem, até o primeiro ponto: é o que cabe na barra de baixo. */
export const primeiraFrase = (texto: string) => texto.match(/^.*?[.!?…](?=\s|$)/)?.[0] ?? texto;

/** "1 aviso da conta", "3 avisos da conta". */
export const contagemDeAvisos = (n: number) => `${n} ${n === 1 ? "aviso" : "avisos"} da conta`;

/**
 * Telas 3 e 5: o aviso fixo ao lado da nuvem, na barra de baixo. Fica enquanto o problema existir,
 * em vez de passar pelo texto de status, que o próximo recado apaga.
 */
export function avisoDaBarra(e: Estado): string | null {
  if (!e.temConta) return null;
  if (e.pergunta) return "Falta responder";
  // Só o começo do motivo: o resto, e o que fazer, ficam na Conta. Aqui a frase inteira seria cortada.
  if (e.fase === "erro") return `Falta enviar: ${primeiraFrase(e.mensagem)}`;
  if (e.fase === "sincronizando" && e.faltaEnviar) return "Enviando o que ficou da última vez…";
  if (e.fora.length) return emFalta(e.fora);
  // Os avisos da sincronização ficam aqui, à vista, até o usuário lê-los na Conta: no status da esquerda
  // eles somem no recado seguinte.
  return e.avisos ? contagemDeAvisos(e.avisos) : null;
}

/**
 * A nuvem da barra de baixo. Uma pergunta de pé não é erro: a nuvem fica inteira, pedindo atenção, e quem
 * diz o que falta é o aviso ao lado. Nuvem cortada e vermelha só quando o envio falhou mesmo ou não há conta.
 */
export function nuvemDaBarra(e: { temConta: boolean; pergunta: boolean; fase: string; avisos?: number }): { estado: string; icone: "nuvem" | "nuvem-fora" } {
  const atencao = e.pergunta || (!!e.avisos && e.fase !== "erro");
  const estado = !e.temConta ? "sem-conta" : atencao ? "pendente" : e.fase;
  return { estado, icone: estado === "erro" || estado === "sem-conta" ? "nuvem-fora" : "nuvem" };
}

/**
 * O que é verdade sobre o disco deste computador quando o envio para a conta falha. A frase de
 * sempre só vale quando tudo foi gravado aqui: com texto que o disco recusou, ela seria mentira.
 */
export const salvasAqui = (naoSalvos: number) =>
  naoSalvos
    ? `${naoSalvos === 1 ? "1 texto seu ainda não foi salvo" : `${naoSalvos} textos seus ainda não foram salvos`} neste computador.`
    : "Suas mudanças estão salvas neste computador.";

/** A linha de situação em Configurações > Conta. `quando` já vem em palavras ("agora"). */
export function situacaoDaConta(e: {
  pergunta: boolean;
  fase: string;
  mensagem: string;
  quando: string | null;
  fora: number;
  avisos?: number;
  /** Quantos arquivos o disco recusou e continuam esperando. */
  naoSalvos?: number;
}): string {
  if (e.pergunta) return "Falta responder antes de enviar.";
  if (e.fase === "sincronizando") return "Sincronizando…";
  if (e.fase === "erro") return `${e.mensagem} ${salvasAqui(e.naoSalvos ?? 0)}`;
  if (!e.quando) return "Ainda não sincronizou.";
  // O que não viajou precisa aparecer aqui: senão a linha diz "tudo" com itens de fora logo abaixo.
  if (e.fora) return `Sincronizado ${e.quando}, menos ${e.fora} ${e.fora === 1 ? "item" : "itens"}.`;
  // Com aviso, "tudo sincronizado" esconderia o que o usuário precisa ler logo abaixo.
  if (e.avisos) return `Sincronizado ${e.quando}, com ${e.avisos} ${e.avisos === 1 ? "aviso" : "avisos"}.`;
  return `Tudo sincronizado ${e.quando}.`;
}
