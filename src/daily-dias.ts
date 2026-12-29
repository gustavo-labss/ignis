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
 * A lista de dias anotados ao longo da vida de uma tela de daily. Guarda só os dias que esta
 * janela excluiu e cuja leitura do disco pode ainda estar a caminho, trazendo-os de volta.
 *
 * A regra é de tempo, não de conteúdo: o filtro vale apenas para uma leitura que saiu ANTES de
 * a exclusão terminar. Quem pede uma leitura depois confia no disco — é o que faz o dia voltar
 * à lista quando outro computador da mesma conta escreve nele de novo.
 */
export class ListaDeDias {
  private apagados = new Set<string>();

  /** Vai sair uma leitura do disco: tudo o que foi excluído até aqui já está gravado lá. */
  pedindoDoDisco(): void {
    this.apagados.clear();
  }

  /** Chegou a resposta do disco. Uma exclusão feita depois do pedido ainda vale. */
  doDisco(dias: string[]): string[] {
    return this.apagados.size === 0 ? dias : dias.filter((d) => !this.apagados.has(d));
  }

  /**
   * Gravou o dia: ele existe a partir de agora, mesmo que tenha sido excluído antes.
   * Marca na hora e devolve a conta sobre a lista, pronta para o setDays da tela.
   */
  gravou(dia: string): (dias: string[]) => string[] {
    this.apagados.delete(dia);
    return (dias) => comODia(dias, dia);
  }

  /**
   * Excluiu o dia: sai da lista e fica de fora das leituras que já estavam a caminho.
   * A marca entra na hora, não dentro da conta: o React pode adiar a conta até o próximo
   * desenho da tela, e uma leitura antiga que chegasse nesse intervalo traria o dia de volta.
   */
  excluiu(dia: string): (dias: string[]) => string[] {
    this.apagados.add(dia);
    return (dias) => dias.filter((d) => d !== dia);
  }
}
