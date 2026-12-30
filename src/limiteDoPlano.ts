// O limite do plano do Claude: como reconhecê-lo num texto e como voltar as filas que pararam por causa dele.
// Arquivo pequeno de propósito: a troca de conta (C23) importa daqui. Sem import de cima para não dar volta.

/**
 * Diz se o texto de erro ou de saída é o limite do plano do Claude (cota esgotada), e não outra falha.
 * Função pura: serve para qualquer saída de bot e não toca em nada guardado.
 */
export function ehLimiteDoPlano(texto: string): boolean {
  return /hit your (usage )?limit|usage limit reached|limit reached|out of (usage )?credits|credit balance is too low|insufficient[_ ]quota|quota exceeded|plan limit|rate.?limit|\b429\b|limite do plano|limite de uso/i.test(texto);
}

/**
 * Volta a andar as filas dos bots que tinham parado por limite do plano. Use depois de trocar de conta ou
 * quando a cota virar; o IGNIS nunca faz isso sozinho. Devolve os ids dos bots que voltaram a andar.
 */
export async function retomarFilasDoLimiteDoPlano(): Promise<string[]> {
  // Por dentro, para o robos.ts poder usar `ehLimiteDoPlano` sem os dois se importarem em círculo.
  const { soltarPausaDoPlano } = await import("./robos");
  return soltarPausaDoPlano();
}
