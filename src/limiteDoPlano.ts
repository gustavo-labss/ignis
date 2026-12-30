// A regra do limite do plano, uma só para todo o app: telas, bots e filas perguntam aqui.
// Mora sozinha neste arquivo para que ninguém tenha a própria cópia e as duas discordem.

// O que fala de limite mas não é o limite do plano. Vem antes de tudo, porque estas frases
// trazem as mesmas palavras das de verdade e trocar de conta não resolveria nenhuma delas.
const NAO_E_O_PLANO: RegExp[] = [
  // "Server is temporarily limiting requests (not your usage limit)": aperto do servidor, passa sozinho.
  /not your usage limit/,
  // "Disk quota exceeded": é o disco do computador que encheu.
  /\bdisk quota\b/,
  // "API rate limit exceeded": do GitHub, não da Anthropic.
  /\bapi rate limit\b/,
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
