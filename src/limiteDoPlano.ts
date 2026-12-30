// A regra do limite do plano, uma só para todo o app: telas, bots e filas perguntam aqui.
// Mora sozinha neste arquivo para que ninguém tenha a própria cópia e as duas discordem.

/**
 * O trabalho parou porque o plano acabou? O Claude Code responde em inglês, e a mensagem muda
 * com a versão ("You've hit your session limit", "Claude AI usage limit reached|1767000000",
 * "5-hour limit reached", "Weekly limit reached"…), então vale qualquer uma que fale de limite
 * batido, de cota ou de esperar a redefinição. Também vale o que o IGNIS mostra em português.
 * Erro de arquivo, de git, de rede ou de servidor não é limite: aí trocar de conta não adianta.
 */
export function limiteDoPlano(erro: string): boolean {
  const t = erro.toLowerCase();
  if (/\b(rate[- ]?limit|usage limit|session limit|limit reached|quota|out of (usage|credit)|limite de uso|limite do plano)\b/.test(t)) return true;
  // "You have reached your 5-hour limit", "You've hit your weekly limit": o limite vem no meio da frase.
  if (/\b(reached|hit) your\b[a-z0-9 -]*\blimit\b/.test(t)) return true;
  return /\b(5-?hour|five[- ]?hour|weekly)\b/.test(t) && /\b(limit|reset)\b/.test(t);
}
