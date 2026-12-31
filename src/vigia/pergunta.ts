// A pergunta ou o pedido de ok de um agente: ele a marca na resposta, sem execução extra, e ela vira pendência.
export const REGRA_DA_PERGUNTA =
  "- Quando precisar de um ok ou de uma resposta do usuário para continuar (commit, push, PR, merge, apagar, banco de dados, produção, instalar, comprar, enviar mensagem a outras pessoas, ou uma dúvida sua), escreva a pergunta entre <pergunta> e </pergunta> no fim da resposta e siga com o que não depende dela. Só uma mensagem do usuário é resposta.";

/** O texto sem as marcas (a pergunta continua aparecendo) e o que foi perguntado. */
export function separarPergunta(texto: string): { texto: string; pergunta?: string } {
  const perguntas: string[] = [];
  const limpo = texto.replace(/<pergunta>([\s\S]*?)<\/pergunta>/g, (_, p: string) => {
    if (p.trim()) perguntas.push(p.trim());
    return p.trim();
  });
  return { texto: limpo.trim(), pergunta: perguntas.join("\n") || undefined };
}
