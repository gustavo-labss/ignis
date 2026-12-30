// O limite do plano do Claude, num lugar só. Este arquivo é do C23 (contas do Claude): a regra que
// reconhece o limite nasce lá. Aqui fica o mínimo para a fila compilar e ser testada, mais o que a
// fila acrescenta. Sem import de cima, para não dar volta.

/**
 * Diz se o texto de erro ou de saída é o limite do plano do Claude, e não outra falha.
 *
 * **Provisório: o conteúdo é do C23**, que conhece os textos do Claude Code. Enquanto ele não chega,
 * só o que não deixa dúvida. Não amplie aqui: rede caída, erro do servidor e `429` passageiro não são
 * limite do plano, e tratá-los como limite para a fila do usuário à toa.
 */
export function ehLimiteDoPlano(texto: string): boolean {
  return /hit your (usage )?limit|usage limit reached|limite do plano/i.test(texto);
}

/**
 * Volta a andar as filas dos bots que tinham parado por limite do plano. Use depois de trocar de conta
 * ou quando a cota virar; o IGNIS nunca faz isso sozinho. Devolve os ids dos bots que voltaram a andar.
 */
export async function retomarFilasDoLimiteDoPlano(): Promise<string[]> {
  // Por dentro, para o robos.ts poder usar `ehLimiteDoPlano` sem os dois se importarem em círculo.
  const { soltarPausaDoPlano } = await import("./robos");
  return soltarPausaDoPlano();
}
