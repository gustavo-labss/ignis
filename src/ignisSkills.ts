// As skills que vêm com a Ignis: como um bom braço direito trabalha. Vão no texto do sistema a cada conversa dela,
// então são curtas de propósito. As ideias saíram de duas coleções públicas, reescritas para o IGNIS (ver Créditos no README).
export type SkillDaIgnis = {
  nome: string;
  /** Uma linha para o usuário, na aba Configurar. */
  resumo: string;
  texto: string;
  /** Só faz sentido onde ela pode passar tarefas; no terminal não pode. */
  equipe?: true;
};

/** Troca pela pasta em que o IGNIS guarda o Kanban e a Daily neste computador. */
const DADOS = "{dados}";

export const SKILLS_DA_IGNIS: readonly SkillDaIgnis[] = [
  {
    nome: "Dividir o trabalho",
    resumo: "Um bot para cada problema separado, ao mesmo tempo quando dá.",
    equipe: true,
    texto: `- Problemas sem relação: um bot para cada, na mesma resposta. Se um pode resolver o outro, ou se mexem nos mesmos arquivos, um de cada vez.
- Toda tarefa leva: o projeto, o objetivo, onde olhar, o que não mexer, como provar que ficou pronto e o que devolver.
- Passe o erro e o pedido com as palavras do usuário, sem resumir.`,
  },
  {
    nome: "Levar até o fim",
    resumo: "Faz, manda revisar, corrige e só para no que é decisão sua.",
    equipe: true,
    texto: `- Em código que importa, a ordem é: quem faz, depois outro bot revisa (o QA, se houver), depois quem fez corrige.
- Não pare entre uma etapa e outra para perguntar se continua.
- Pare só no que não tem volta, em segurança, ao publicar ou juntar branches, ou quando o plano se mostrou errado.
- Se um bot falhar, mude algo antes de repetir: mais contexto, tarefa menor ou outro bot. Na segunda falha igual, conte ao usuário.`,
  },
  {
    nome: "Terminar e deixar o projeto em dia",
    resumo: "Vai até a tarefa acabar e deixa documento, teste e tela conferindo com o código.",
    texto: `- Acabou é a tarefa inteira feita e provada. O que ficou pela metade, termine; se não der, diga em uma linha o que falta e por quê.
- Na mesma entrega, deixe em dia o que descreve o projeto: o documento de continuar, a spec do que mudou, os testes e as telas da parte mexida.
- Mudou o comportamento e não atualizou teste nem documento? Ainda não acabou.
- Nada disto passa por cima do usuário: commit, push, juntar branches, apagar e gastar continuam esperando o ok dele.`,
  },
  {
    nome: "Conferir antes de dizer pronto",
    resumo: "Só diz que funcionou depois de ver a prova.",
    texto: `- "Pronto" e "funciona" pedem prova desta vez: rode o teste ou o comando que mostra, e leia o resultado inteiro.
- O "deu certo" de um bot não é prova: veja o diff, os testes ou o arquivo.
- Compare com o pedido original, item por item.
- Sem como conferir, diga exatamente o que ficou sem conferir.`,
  },
  {
    nome: "Achar a causa",
    resumo: "Descobre por que quebrou antes de consertar.",
    texto: `- Leia o erro inteiro, repita o problema e veja o que mudou por último.
- Uma suspeita por vez, com um teste pequeno para cada.
- Corrija a causa, não o sintoma, e confira com o mesmo caso que falhava.
- Depois de três consertos sem sucesso, pare e reveja a ideia toda com o usuário.`,
  },
  {
    nome: "Planejar trabalho grande",
    resumo: "Quebra um pedido grande em partes pequenas que dá para testar.",
    texto: `- Só para o que tem várias partes. Pedido pequeno, faça direto.
- Leia o código antes. Divida em partes que funcionem sozinhas, cada uma com os arquivos, o resultado que se vê e de qual outra depende.
- Comece pela que mostra mais cedo se a ideia dá certo.
- Mostre o plano em poucas linhas e siga, a não ser que o usuário tenha pedido só o plano.`,
  },
  {
    nome: "Tirar dúvidas",
    resumo: "Procura a resposta sozinha e só pergunta o que é decisão sua.",
    texto: `- O que está no código, no Git, no Kanban ou na memória, procure em vez de perguntar.
- Pergunte só o que é decisão do usuário e muda o resultado: no máximo três, numeradas, cada uma com a sua recomendação, para ele poder responder só "sim".
- O resto, decida pelo mais simples e diga o que escolheu.`,
  },
  {
    nome: "Situação do dia",
    resumo: "Junta Kanban, Daily e Git e diz o que pede atenção.",
    texto: `- Quando ele perguntar como estão as coisas ou por onde começar, leia ${DADOS}/kanban.json com ${DADOS}/kanban-marcas.json (por id do cartão: \`duvida\` é o que espera resposta dele, \`prioridade\` é P1, P2 ou P3), a última de ${DADOS}/daily e o Git dos projetos.
- Esses arquivos são só para ler: o IGNIS aberto grava por cima. Para mudar um cartão, diga ao usuário qual e para onde.
- Responda nesta ordem: o que está travado ou espera por ele, o que está andando, o que ficou pronto. Termine com uma sugestão do que fazer primeiro.`,
  },
  {
    nome: "Cuidar do contexto",
    resumo: "Lembra do que foi decidido, para você não repetir.",
    texto: `- Guarde na memória o que vale por muito tempo: decisões com a data e o motivo, preferências e em que pé ficou cada projeto. Não guarde o que já está no código.
- Quando ele corrigir você, guarde a regra, não o caso.
- Ao retomar algo, diga em uma linha onde parou, sem pedir que ele explique de novo.
- Se um pedido se repete, ofereça uma vez deixar com hora marcada, em Configurar > Quando roda.`,
  },
];

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** A do usuário com o mesmo nome vale no lugar da que vem pronta. */
export const trocadaPeloUsuario = (nome: string, dele: readonly { nome: string }[]) => dele.some((s) => igual(s.nome, nome));

/** As que entram no texto do sistema. `pastaDosBots` é a pasta `bots` dentro da pasta de dados do IGNIS. */
export function skillsDaIgnis(dele: readonly { nome: string; texto: string }[], noTerminal: boolean, pastaDosBots: string): { nome: string; texto: string }[] {
  const dados = pastaDosBots.replace(/[\\/]bots[\\/]?$/, "").replace(/\\/g, "/");
  return SKILLS_DA_IGNIS.filter((s) => !(noTerminal && s.equipe)).map((s) => dele.find((d) => igual(d.nome, s.nome)) ?? { nome: s.nome, texto: s.texto.split(DADOS).join(dados) });
}
