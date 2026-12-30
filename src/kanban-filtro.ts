// O seletor "Projetos" do Kanban: quais projetos há nos cartões e o que ficou escolhido. Sem tela, para os testes.

/** "Todos os projetos". */
export const TODOS = "";

export const projetosDe = (cards: readonly { project: string }[]): string[] =>
  [...new Set(cards.map((c) => c.project).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));

/**
 * O projeto escolhido, lido do que está gravado. O nome vem depois de "p:", para um projeto chamado "1"
 * não se confundir com o valor antigo: "1" queria dizer "só o da pasta aberta".
 */
export function lerFiltro(gravado: string | null, aberto: string): string {
  if (gravado === "1") return aberto;
  return gravado?.startsWith("p:") ? gravado.slice(2) : TODOS;
}

export const gravarFiltro = (projeto: string) => (projeto ? `p:${projeto}` : "0");

/** O que mostrar: um projeto que sumiu dos cartões volta a "Todos". */
export function filtroValido(gravado: string | null, aberto: string, projetos: readonly string[]): string {
  const escolhido = lerFiltro(gravado, aberto);
  return projetos.includes(escolhido) ? escolhido : TODOS;
}

/** O que gravar no lugar do que está lá, ou `null` para deixar como está. Só com o quadro já lido. */
export function acertarFiltro(gravado: string | null, aberto: string, projetos: readonly string[]): string | null {
  // O valor antigo só é convertido quando já se sabe qual é a pasta aberta.
  if (gravado === null || (gravado === "1" && !aberto)) return null;
  const certo = gravarFiltro(filtroValido(gravado, aberto, projetos));
  return certo === gravado ? null : certo;
}
