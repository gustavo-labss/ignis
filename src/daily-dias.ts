// Regras da lista de dias anotados da daily. Ficam fora da tela para poderem ser testadas
// sem navegador, e porque é aqui que estavam os dois defeitos DAY-09 e DAY-10 do QA.

/**
 * A lista dos dias anotados com o dia que acabou de ser gravado dentro dela: é o que faz
 * "Excluir" e "Dias anotados" aparecerem sem a pessoa precisar trocar de dia. Fica em ordem
 * decrescente, a mesma que vem do disco, e nunca repete.
 */
export function comODia(dias: string[], dia: string): string[] {
  if (dias.includes(dia)) return dias;
  return [...dias, dia].sort().reverse();
}

/**
 * Tira da lista que veio do disco os dias que esta janela acabou de excluir. Uma leitura pedida
 * antes da exclusão chega depois dela e traria o dia de volta sozinho.
 */
export function semOsApagados(dias: string[], apagados: Set<string>): string[] {
  return apagados.size === 0 ? dias : dias.filter((d) => !apagados.has(d));
}
