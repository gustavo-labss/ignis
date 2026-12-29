// A língua em que um coordenador manda na equipe: blocos na resposta dele, que o IGNIS executa.
// Não depende de comando nenhum na máquina, então vale também para um bot só de leitura.

export type PedidoDeBot = { tipo: "delegar" | "criar" | "excluir"; nome: string; papel: string; texto: string };
/** Um recado para outro bot: entra na fila dele. Qualquer bot com equipe pode mandar. */
export type Recado = { nome: string; urgente: boolean; texto: string };

/** Uma passada só: o que estiver dentro de um bloco é texto dele. Trecho de código é deixado como está. */
const BLOCO = /(```[\s\S]*?```|`[^`\n]*`)|<(delegar|criar-bot|mensagem)\s+([^>]*)>([\s\S]*?)<\/\2>/g;
/** Sem corpo: `<excluir-bot nome="X"/>`, ou aberto e fechado. */
const EXCLUIR = /<excluir-bot\s+([^>]*?)\/?>(?:[^<]*<\/excluir-bot>)?/g;
const atributo = (s: string, nome: string) => s.match(new RegExp(`(?:^|\\s)${nome}\\s*=\\s*"([^"]*)"`))?.[1].trim() ?? "";

/** Separa os pedidos e os recados do texto que sobra. Bloco sem nome ou vazio é ignorado. */
export function lerPedidos(resposta: string): { pedidos: PedidoDeBot[]; recados: Recado[]; texto: string } {
  const pedidos: PedidoDeBot[] = [];
  const recados: Recado[] = [];
  const texto = resposta.replace(BLOCO, (tudo, codigo: string | undefined, tag: string, attrs: string, corpo: string) => {
    if (codigo) return tudo;
    const criar = tag === "criar-bot";
    const nome = atributo(attrs, criar ? "nome" : "para");
    if (!nome || !corpo.trim()) return "";
    if (tag === "mensagem") recados.push({ nome, urgente: atributo(attrs, "urgente").toLowerCase() === "sim", texto: corpo.trim() });
    else pedidos.push({ tipo: criar ? "criar" : "delegar", nome, papel: atributo(attrs, "papel"), texto: corpo.trim() });
    return "";
  }).replace(EXCLUIR, (_, attrs: string) => {
    const nome = atributo(attrs, "nome");
    if (nome) pedidos.push({ tipo: "excluir", nome, papel: "", texto: "Excluir o bot" });
    return "";
  });
  return { pedidos, recados, texto: texto.trim() };
}

export type Vaga = { nome: string; papel: string; funcao: string; coordena?: boolean; fixado?: boolean };

/** Equipe pronta de um projeto. O nome do projeto entra no nome de cada um. */
export const EQUIPE: Vaga[] = [
  {
    nome: "CTO",
    papel: "Orquestrador",
    coordena: true,
    fixado: true,
    funcao:
      "Você recebe o pedido do usuário e conduz a equipe do projeto. Entenda o objetivo, divida em tarefas, passe cada uma para quem é da área, confira o que voltou e responda com o resultado, o que falta e o que precisa da decisão do usuário. Mudança em código sempre passa pelo QA antes de você dizer que está pronta.",
  },
  {
    nome: "Dev",
    papel: "Desenvolvedor",
    funcao: "Você implementa o que foi pedido, no padrão que o projeto já usa. Mude só o necessário. No fim, diga que arquivos mudou, por quê e o que testar.",
  },
  {
    nome: "DBA",
    papel: "Banco de dados",
    funcao: "Você cuida de banco de dados: modelagem, consultas, índices e scripts. Analise o impacto e escreva os scripts na resposta, com como desfazer. Nunca execute nada em banco.",
  },
  {
    nome: "QA",
    papel: "Revisor e auditor",
    funcao: "Você revisa as mudanças do projeto procurando erros, casos esquecidos, riscos e falta de teste. Aponte arquivo e linha, do mais grave para o menos grave, e termine com APROVADO ou REPROVADO.",
  },
];
