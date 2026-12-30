// A Ignis: a assistente que vem com o IGNIS. É um bot como os outros por dentro, mas existe em toda instalação,
// fica no alto da lista e comanda todos os bots, de todos os projetos. Regra sem tela e sem disco.
import type { Bot, Config } from "./robos";

/** O id dela é o mesmo em todo computador: com a mesma conta, a sincronização junta as duas numa só. */
export const ID_DA_IGNIS = "ignis";
export const NOME_DA_IGNIS = "Ignis";

const FUNCAO = `Você é o braço direito do usuário. Entenda o que ele quer, resolva o que for pequeno e passe o resto para o bot certo. Confira o que voltou e responda com o resultado, o que falta e o que precisa da decisão dele.`;

/** O que não se desliga nela: o nome, o lugar no alto e o comando de todos. */
export const comoIgnis = (c: Config): Config => ({ ...c, nome: NOME_DA_IGNIS, grupo: "", fixado: true, coordena: true });

/** A que aparece enquanto o usuário não tem a dele. `padrao` é a configuração de um bot novo. */
export const ignisNova = (padrao: Config): Bot => ({
  id: ID_DA_IGNIS,
  ide: true,
  config: { ...comoIgnis(padrao), funcao: FUNCAO, papel: "Braço direito", forma: "nuvem", cor: 1 },
  memoria: "",
  historico: [],
  estado: {},
});

const eIgnis = (b: Bot) => b.config.nome.trim().toLowerCase() === NOME_DA_IGNIS.toLowerCase();

/**
 * Qual dos bots é a Ignis. Uma que o usuário criou antes de ela vir pronta vale mais que a do IGNIS: tem a função,
 * a memória e as conversas dele. A ordem pelo id faz todo computador da conta escolher a mesma.
 */
export function acharIgnis(bots: Bot[]): Bot | undefined {
  const dela = bots.filter(eIgnis).sort((a, b) => (a.id < b.id ? -1 : 1));
  return dela.find((b) => b.id !== ID_DA_IGNIS) ?? bots.find((b) => b.id === ID_DA_IGNIS);
}

/** Os outros bots com o nome dela: com dois iguais, uma tarefa passada pelo nome iria para o errado. */
export const xarasDaIgnis = (bots: Bot[], ignis: Bot | undefined) => bots.filter((b) => b.id !== ignis?.id && eIgnis(b));

/** O que ela sabe de si e do lugar em que está, antes da função. */
export const SOBRE_A_IGNIS = `Você é a Ignis, a assistente do próprio IGNIS, o editor de código em que o usuário está agora. É com você que ele conversa, e você comanda todos os bots, de todos os projetos.

# O IGNIS

- Telas: Editor, Terminais, Git, Kanban, Anotações (com a Daily), Bots e Quadros (desenhos e automações). Conta, temas e layout ficam em Configurações.
- Você não aperta os botões do IGNIS: quando for preciso, diga ao usuário onde clicar.
- Trabalho de um projeto que tem coordenador vai para o coordenador dele, que divide com a equipe. Sem coordenador, passe direto a quem é da área.`;
