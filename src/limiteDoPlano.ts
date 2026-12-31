// A regra do limite do plano, uma só para todo o app: telas, bots e filas perguntam aqui.
// Mora sozinha neste arquivo para que ninguém tenha a própria cópia e as duas discordem.

// O que fala de limite mas não é o limite do plano. Vem antes de tudo, porque estas frases
// trazem as mesmas palavras das de verdade e trocar de conta não resolveria nenhuma delas.
const NAO_E_O_PLANO: RegExp[] = [
  // "Server is temporarily limiting requests (not your usage limit)": aperto do servidor, passa sozinho.
  /not your usage limit/,
  // "Disk quota exceeded": é o disco do computador que encheu.
  /\bdisk quota\b/,
  // "npm ERR! code EDQUOT: quota exceeded", "ENOSPC: Quota exceeded", "No space left on device":
  // é o disco ou a cota de arquivos da máquina, e vem com o código do sistema junto.
  /\b(edquot|enospc)\b|\bno space left on device\b/,
  // "API rate limit exceeded", "reached your rate limit for GitHub API": aperto de quem atende,
  // nunca o fim da assinatura, que o Claude Code chama de "usage limit".
  // "You've hit your fast limit": é o modo rápido que acabou; a conversa segue devagar.
  /\b(rate|fast) limit\b/,
  // "Google Drive: quota exceeded", "Dropbox quota exceeded": a cota é do serviço nomeado antes
  // dela. A da Anthropic vem sem dono ("Quota exhausted for this organization").
  /\b(google ?drive|gmail|dropbox|onedrive|icloud|github|gitlab|s3)\b[^.\n]{0,20}\bquota\b/,
  // "context limit reached": a conversa ficou grande demais; a outra conta teria o mesmo teto.
  /\bcontext (limit|window|length)\b/,
];

// O que é mesmo o fim da cota da assinatura. O Claude Code responde em inglês e a frase muda
// com a versão, então cada forma conhecida está escrita aqui por extenso.
const E_O_PLANO: RegExp[] = [
  // "Claude AI usage limit reached|1767000000", "You've hit your usage limit".
  /\busage limit\b/,
  // "You've hit your session limit".
  /\bsession limit\b/,
  // "Weekly limit reached", "You've hit your channel's monthly spend limit".
  /\b(spend|message|monthly|weekly) limit\b/,
  // "5-hour limit reached", "You have reached your 5-hour limit. Resets at 14:00".
  /\b(5-?hour|five[- ]?hour)\b[a-z ]*\blimit\b/,
  // "You're out of extra usage · resets 1am", "You are out of credits".
  /\bout of (extra )?(usage|credits?)\b/,
  // "Credit balance is too low": a conta paga por uso e o saldo acabou. Também é a conta que
  // não dá mais para usar, e a outra conta resolve.
  /\bcredit balance is too low\b/,
  // "Fable limit reached", "Opus limit reached": acabou a cota daquele modelo dentro do plano.
  /\b(fable|opus|sonnet|haiku) limit\b/,
  // "Quota exhausted for this organization" (o disco já saiu na lista de cima).
  /\bquota (exceeded|exhausted)\b/,
  // O que o próprio IGNIS mostra, em português, quando resume a parada.
  /\blimite (de uso|do plano)\b/,
  // "You have reached your 5-hour limit", "You've hit your weekly limit": o limite vem no meio da frase.
  /\b(reached|hit) your\b[a-z0-9'’ -]*\blimit\b/,
  // "Your weekly limit will reset on Monday".
  /\b(5-?hour|five[- ]?hour|weekly)\b[a-z0-9 -]*\b(limit|reset)\b/,
];

/**
 * O trabalho parou porque o plano acabou? Só vale quando a mensagem fala da cota da assinatura.
 * Aperto passageiro do servidor ("429 rate_limit_error" sozinho), disco cheio, limite de outro
 * serviço e conversa grande demais não entram: nesses casos trocar de conta não adianta.
 */
export function limiteDoPlano(erro: string): boolean {
  const t = erro.toLowerCase();
  if (NAO_E_O_PLANO.some((r) => r.test(t))) return false;
  return E_O_PLANO.some((r) => r.test(t));
}

// O que acabou foi o dinheiro da conta, não a cota do período: não há hora de voltar, e quem
// resolve é a outra conta ou uma recarga. "out of usage credits" é o mesmo dinheiro: o Claude
// Code chama de crédito de uso o saldo comprado à parte.
const SEM_SALDO = /\bcredit balance is too low\b|\bout of (?:extra |usage )*credits?\b/;

/** A conta ficou sem saldo (não é o limite do período). Chamar só com `limiteDoPlano(erro)`. */
export function semSaldo(erro: string): boolean {
  return SEM_SALDO.test(erro.toLowerCase());
}

// O fuso dito dentro da mensagem. O Claude Code manda a hora no fuso da conta, que pode não ser
// o do computador: quando ele aparece e não é o daqui, a hora não é dita, porque convertê-la
// pediria saber o dia certo lá fora. O nome do fuso pode ter mais de duas partes
// ("America/Argentina/Buenos_Aires"), e ele tem de ser lido inteiro para bater com o daqui.
const FUSO_NA_MENSAGEM =
  /\(([a-z]+(?:\/[a-z_+-]+)+)\)|\b(utc|gmt|[ap][sd]t|e[sd]t|c[sd]t|m[sd]t|bst|cest?|jst)\b/i;

function fusoDaqui(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  } catch {
    return "";
  }
}

/**
 * Quando o limite volta, em ms. `recebidaEm` é a hora da mensagem. `null` quando ela não traz a
 * hora, quando a hora vem num fuso que não é o do computador ou quando o que acabou foi o saldo.
 */
export function voltaDoLimite(erro: string, recebidaEm: number): number | null {
  if (semSaldo(erro)) return null;
  // A época é um instante, igual em qualquer fuso: ela vale mesmo com fuso na mensagem.
  const epoca = erro.match(/limit reached\|(\d{10})\b/i);
  if (epoca) return Number(epoca[1]) * 1000;
  const fuso = erro.match(FUSO_NA_MENSAGEM);
  // O nome pode vir inteiro ("America/Cuiaba") ou abreviado ("UTC"): os dois contam como o daqui.
  if (fuso && (fuso[1] ?? fuso[2] ?? "").toLowerCase() !== fusoDaqui().toLowerCase()) return null;
  // "resets 5pm", "Resets at 14:00". Com data no meio ("resets Oct 6 at 1pm") não adivinha.
  const h = erro.match(/\bresets (?:at )?(\d{1,2})(?::(\d{2}))?\s?(am|pm)?\b/i);
  if (!h || (!h[2] && !h[3])) return null;
  let hora = Number(h[1]);
  if (h[3]) hora = (hora % 12) + (h[3].toLowerCase() === "pm" ? 12 : 0);
  if (hora > 23 || Number(h[2] ?? 0) > 59) return null;
  const d = new Date(recebidaEm);
  d.setHours(hora, Number(h[2] ?? 0), 0, 0);
  if (d.getTime() <= recebidaEm) d.setDate(d.getDate() + 1);
  return d.getTime();
}

/** "às 14:00", "amanhã às 05:00" ou "em 05/01 às 05:00". */
function quandoVolta(ms: number, agora: number): string {
  const d = new Date(ms);
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const dias = Math.round((new Date(ms).setHours(0, 0, 0, 0) - new Date(agora).setHours(0, 0, 0, 0)) / 86_400_000);
  if (dias === 0) return `às ${hora}`;
  if (dias === 1) return `amanhã às ${hora}`;
  return `em ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ${hora}`;
}

/**
 * O recado do limite em português, nos três lugares em que ele aparece. Só para mostrar na tela:
 * o texto guardado continua sendo o original em inglês, que vai na dica (`title`) para conferir.
 * Chamar só com `limiteDoPlano(erro)`.
 */
export function textoDoLimite(erro: string, recebidaEm: number, agora = Date.now()) {
  if (semSaldo(erro)) {
    return {
      conversa: "O saldo desta conta do Claude acabou.",
      lista: "Saldo da conta acabou",
      /** Vai depois do nome do bot, na barra de baixo. */
      barra: "parou: o saldo desta conta do Claude acabou.",
    };
  }
  const volta = voltaDoLimite(erro, recebidaEm);
  const futura = volta !== null && volta > agora ? quandoVolta(volta, agora) : "";
  const passou =
    volta === null
      ? ""
      : new Date(volta).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return {
    conversa: futura
      ? `O limite do plano do Claude acabou. Volta ${futura}.`
      : passou
        ? `O limite do plano do Claude acabou. A hora de voltar (${passou}) já passou.`
        : "O limite do plano do Claude acabou. Veja no painel de uso quando volta.",
    lista: futura ? `Limite do plano · volta ${futura}` : "Limite do plano atingido",
    /** Vai depois do nome do bot, na barra de baixo. */
    barra: futura ? `parou no limite do plano. Volta ${futura}.` : "parou no limite do plano.",
  };
}

/** O nome que a fila usa. É a mesma regra: `limiteDoPlano`. */
export const ehLimiteDoPlano = limiteDoPlano;

/**
 * Volta a andar as filas dos bots que tinham parado por limite do plano. Use depois de trocar de conta
 * ou quando a cota virar; o IGNIS nunca faz isso sozinho. Devolve os ids dos bots que voltaram a andar.
 */
export async function retomarFilasDoLimiteDoPlano(): Promise<string[]> {
  // Por dentro, para o robos.ts poder usar `ehLimiteDoPlano` sem os dois se importarem em círculo.
  const { soltarPausaDoPlano } = await import("./robos");
  return soltarPausaDoPlano();
}
