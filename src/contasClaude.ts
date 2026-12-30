// Contas do Claude: o que as telas sabem das assinaturas e as regras que não dependem de tela.
// As pastas, o login e o consumo de cada conta ficam em `src-tauri/src/contas`.
// Saber se a parada foi o limite do plano é com `src/limiteDoPlano.ts`, que é a regra de todo o app.
// Quem troca de conta é o usuário, com um clique: o IGNIS nunca troca sozinho para fugir do limite.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useSyncExternalStore } from "react";

/** O Rust avisa todas as janelas de uma vez, então aqui não há alvo: cada uma ouve o mesmo recado. */
const ouvir = <T,>(evento: string, f: (dado: T) => unknown) => listen<T>(evento, (e) => void f(e.payload));

/** A conta de sempre, a que está em `~/.claude`. Não pode ser removida. */
export const PRINCIPAL = "principal";

export type Conta = {
  id: string;
  /** Vazio enquanto o login não foi conferido. */
  email: string;
  /** "Max", "Pro", "Console"… Vazio enquanto não foi conferido. */
  plano: string;
  /** `null` enquanto o login ainda não foi conferido. */
  conectada: boolean | null;
};

export type Contas = {
  /** Conta usada nos próximos pedidos. */
  emUso: string;
  contas: Conta[];
  /** Conta fixada em cada bot. Sem entrada, o bot usa a que estiver em uso. */
  bots: Record<string, string>;
  /**
   * Nomes (nunca valores) do que está no `settings.json` de todas as contas e passaria na frente
   * da conta escolhida: `apiKeyHelper`, chave de API, outro provedor. Vazio é o normal.
   */
  avisos?: string[];
  /** O mesmo, para o que vem do ambiente em que o IGNIS abriu: a saída é outra. */
  avisosDoAmbiente?: string[];
  /**
   * Recado de uma vez só sobre o que acabou de acontecer (um login que sobrou de uma tentativa
   * interrompida, um logout que a Anthropic não confirmou). Quando volta de um pedido, é de quem
   * pediu. Quando chega no aviso a todas as janelas, é coisa que o app fez sozinho — a limpeza ao
   * abrir, ou um login cancelado que deixou outra conta na pasta — e fica guardado até alguém ler.
   */
  recado?: string;
};

/** O que a tela mostra antes da primeira leitura: só a conta de sempre. */
export const SO_A_PRINCIPAL: Contas = { emUso: PRINCIPAL, contas: [{ id: PRINCIPAL, email: "", plano: "", conectada: null }], bots: {}, avisos: [] };

// ---------- Regras ----------

export const achar = (c: Contas, id: string): Conta | null => c.contas.find((x) => x.id === id) ?? null;

/** A conta em uso. Um id que não existe mais (conta removida) vale a principal. */
export const emUso = (c: Contas): Conta => achar(c, c.emUso) ?? achar(c, PRINCIPAL) ?? c.contas[0] ?? SO_A_PRINCIPAL.contas[0];

/** Como chamar a conta na tela. */
export const nomeDaConta = (conta: Conta | null): string => conta?.email || (conta?.id === PRINCIPAL ? "Conta principal" : "Conta sem login");

/**
 * O mesmo nome, com o aviso quando o login dela caiu. Nas listas em que a conta é só uma opção
 * (o seletor do bot, o do painel de uso), escolher uma conta desconectada é escolher uma parada:
 * o nome precisa dizer isso ali mesmo.
 */
export const nomeComSituacao = (conta: Conta): string => (conta.conectada === false ? `${nomeDaConta(conta)} (desconectada)` : nomeDaConta(conta));

/** Só com mais de uma conta as escolhas de conta aparecem. */
export const varias = (c: Contas): boolean => c.contas.length > 1;

/** Conta fixada no bot; "" quando ele usa a que estiver em uso. Uma conta que sumiu não prende mais o bot. */
export const contaFixa = (c: Contas, bot: string): string => {
  const id = c.bots[bot] ?? "";
  return id && achar(c, id) ? id : "";
};

/** A conta com que o bot vai rodar: a fixada nele ou a que estiver em uso. */
export const contaDoBot = (c: Contas, bot: string): Conta => achar(c, contaFixa(c, bot)) ?? emUso(c);

/**
 * O que o botão "Continuar com" troca quando o plano da conta do bot acaba.
 * Num bot preso a uma conta, mudar a conta em uso não teria efeito nenhum sobre ele e ainda
 * levaria junto todos os outros bots sem conta fixa: muda só a conta dele.
 * Sem conta fixa, a conta do bot é a que estiver em uso, e é ela que muda.
 */
export const trocaDoContinuar = (c: Contas, bot: string): "bot" | "emUso" => (contaFixa(c, bot) ? "bot" : "emUso");

/**
 * A nota embaixo do seletor de conta do bot. Um bot preso a uma conta sem login só vai descobrir
 * isso quando parar no meio de um trabalho: o aviso fica onde a conta é escolhida.
 */
export const notaDaContaDoBot = (c: Contas, bot: string): string => {
  const fixa = contaFixa(c, bot);
  const nota = fixa ? "Ele sempre roda nesta conta, mesmo que você esteja usando outra." : "Ele roda na conta que estiver em uso no IGNIS.";
  const semLogin = achar(c, fixa)?.conectada === false;
  return semLogin ? `${nota} Esta conta está sem login. Entre de novo em Configurações > Contas do Claude.` : nota;
};

/**
 * O aviso de que o gasto não vai para a conta escolhida, em parágrafos. Vazio é o normal.
 *
 * Só aparece com a conta principal em uso: nas contas criadas aqui o IGNIS fixa tudo isso no
 * `--settings`, e nada do computador passa na frente delas. O que vem do ambiente não se resolve
 * no arquivo, então o caminho é dito à parte.
 */
export const avisoDoQuePassaNaFrente = (c: Contas): string[] => {
  const arquivo = c.avisos ?? [];
  const ambiente = c.avisosDoAmbiente ?? [];
  if (c.emUso !== PRINCIPAL || (!arquivo.length && !ambiente.length)) return [];
  const saidas = [
    arquivo.length ? `Para resolver: abra o arquivo ~/.claude/settings.json, apague ${arquivo.join(", ")} e salve.` : "",
    ambiente.length
      ? `${ambiente.join(", ")} ${ambiente.length > 1 ? "vêm" : "vem"} do ambiente em que o IGNIS abriu, não do arquivo: tire de lá e abra o IGNIS de novo.`
      : "",
  ].filter(Boolean);
  return [
    "Atenção: a conta escolhida aqui não está sendo usada. O Claude deste computador tem uma chave de API (ou outro provedor) que passa na frente, e o gasto vai para ela, não para a sua assinatura.",
    `${saidas.join(" ")} Se não foi você que colocou, peça ajuda a quem configurou este computador.`,
    "Se foi você que configurou assim de propósito, pode deixar como está.",
  ];
};

/** A dica do botão: o nome inteiro da conta e, quando a troca vale para mais gente, o aviso. */
export const dicaDoContinuar = (c: Contas, bot: string, outra: Conta): string =>
  trocaDoContinuar(c, bot) === "bot"
    ? `Continuar com ${nomeDaConta(outra)}`
    : `Continuar com ${nomeDaConta(outra)}. Os outros bots sem conta fixa também passam a usar esta.`;

/**
 * A próxima conta a oferecer quando o plano acabou: a seguinte da lista, dando a volta.
 * Conta sem login fica de fora, porque oferecer ela seria oferecer outra parada.
 * `conectada` em `null` ainda vale: o login não foi conferido nesta sessão, e não se sabe que está fora.
 * Sem nenhuma outra que sirva, não há o que oferecer.
 */
export const proximaConta = (c: Contas, atual: string): Conta | null => {
  const i = Math.max(
    c.contas.findIndex((x) => x.id === atual),
    0,
  );
  for (let n = 1; n <= c.contas.length; n++) {
    const conta = c.contas[(i + n) % c.contas.length];
    if (conta && conta.id !== atual && conta.conectada !== false) return conta;
  }
  return null;
};

// ---------- Estado, para todas as telas ----------

let atual: Contas = SO_A_PRINCIPAL;
const ouvintes = new Set<() => void>();
const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
};
const guardar = (c: Contas) => {
  const { recado: _recado, ...estado } = c;
  atual = estado;
  for (const f of [...ouvintes]) f();
  // O recado volta para quem pediu, e só para ele.
  return c;
};

export const contasAgora = (): Contas => atual;
export const useContas = (): Contas => useSyncExternalStore(assinar, contasAgora);

/** Já perguntamos o login de todas nesta abertura do app? */
let conferiu = false;
let conferindo: Promise<unknown> | null = null;

/** Lê o que está no disco. Com `conferir`, pergunta o login de todas as contas antes (demora alguns segundos). */
export const carregarContas = async (conferir = false): Promise<Contas> => {
  const contas = guardar(await invoke<Contas>("contas_claude_listar", { conferir }));
  if (conferir) conferiu = true;
  return contas;
};

/**
 * Confere o login de todas, uma vez só por abertura do app. Quem está conectada não fica guardado
 * entre aberturas: sem conferir, uma conta que caiu seria oferecida como saída para o limite do
 * plano, levando a pessoa a outra parada. Demora alguns segundos, então só acontece quando o
 * resultado vai mesmo ser usado, e nunca duas vezes ao mesmo tempo.
 */
export const conferirUmaVezNaSessao = async (): Promise<void> => {
  if (conferiu) return;
  conferindo ??= carregarContas(true)
    .catch(() => {})
    .finally(() => (conferindo = null));
  await conferindo;
};

/**
 * O que o app contou sem ninguém pedir: a limpeza ao abrir, ou um login cancelado que deixou
 * outra conta na pasta. Fica guardado até alguém ler, porque a seção das contas pode nem estar
 * aberta na hora — e quem cancelou um login não recebe resposta nenhuma do comando.
 */
let recadoSolto = "";
const deOlhoNoRecado = new Set<() => void>();
const guardarRecadoSolto = (texto: string) => {
  recadoSolto = texto;
  for (const f of [...deOlhoNoRecado]) f();
};
const assinarRecado = (f: () => void) => {
  deOlhoNoRecado.add(f);
  return () => void deOlhoNoRecado.delete(f);
};
export const recadoSoltoAgora = (): string => recadoSolto;
export const useRecadoSolto = (): string => useSyncExternalStore(assinarRecado, recadoSoltoAgora);
/** Tira da tela o recado que o app deu sozinho. */
export const esquecerORecadoSolto = () => {
  if (recadoSolto) guardarRecadoSolto("");
};

/** Uma mudança feita em qualquer janela chega a todas. */
export const ouvirContas = () =>
  ouvir<Contas>("contas-claude", (c) => {
    if (c.recado) guardarRecadoSolto(c.recado);
    return guardar(c);
  });

/**
 * Toda janela acompanha as contas desde o começo: a conta em uso é uma só, e trocar numa
 * janela muda as outras na hora. Fora do app (vitrine, teste) fica só a conta principal.
 */
export function acompanharContas(): () => void {
  const paradas: (() => void)[] = [];
  let saiu = false;
  const ligar = (p: Promise<() => void>) =>
    void p.then(
      (f) => (saiu ? f() : paradas.push(f)),
      () => {},
    );
  ligar(ouvirContas());
  // O endereço do login é acompanhado desde aqui, e não da seção das contas: o login é do app e
  // segue mesmo com a seção fechada, então o endereço precisa estar lá quando ela voltar.
  ligar(ouvirEndereco((endereco) => mudarEntrada(entrada.conta === null ? {} : { endereco })));
  void carregarContas().catch(() => {});
  return () => {
    saiu = true;
    for (const f of paradas.splice(0)) f();
  };
}

export const usarConta = async (id: string): Promise<Contas> => guardar(await invoke<Contas>("contas_claude_usar", { id }));

/** Fixa a conta de um bot; `""` volta a usar a que estiver em uso. */
export const fixarContaDoBot = async (bot: string, conta: string): Promise<Contas> =>
  guardar(await invoke<Contas>("contas_claude_do_bot", { bot, conta: conta || null }));

export const removerConta = async (id: string): Promise<Contas> => guardar(await invoke<Contas>("contas_claude_remover", { id }));

/** Começa o login no navegador. `id` vazio cria uma conta nova. Responde com a conta quando ele termina. */
const entrarNaConta = (id: string, email: string): Promise<Conta> =>
  invoke<Conta>("contas_claude_entrar", { id: id || null, email: email.trim() || null });

/** O código que o navegador mostrou, quando ele pede para colar. */
export const mandarCodigo = (codigo: string): Promise<void> => invoke("contas_claude_codigo", { codigo });

const cancelarEntrada = (): Promise<void> => invoke("contas_claude_cancelar");

/** O endereço para abrir no navegador, avisado assim que o login começa. */
const ouvirEndereco = (f: (endereco: string) => void) => ouvir<string>("contas-claude-endereco", f);

// ---------- O login em andamento, fora da tela ----------

/**
 * Um login de cada vez, e ele é do app, não da seção: o processo segue no Rust mesmo com a
 * seção fechada, e termina do mesmo jeito. Por isso o andamento mora aqui fora — sair de
 * "Contas do Claude" e voltar encontra o mesmo cartão, com o Cancelar e o campo do código.
 */
export type Entrada = {
  /** Em que conta se está entrando: o id, ou "" numa conta nova. `null` quando não há login. */
  conta: string | null;
  /** O endereço para abrir no navegador. Vazio enquanto o Claude Code não o mostra. */
  endereco: string;
  /** O que o último login deixou para ler: o "Pronto" ou o que deu errado. */
  recado: string;
  erro: string;
  /** O login está sendo encerrado. O cartão já saiu da tela, mas o Claude Code ainda está saindo
   *  da conta, e nenhum login novo começa antes disso. */
  cancelando: boolean;
};

const SEM_LOGIN: Entrada = { conta: null, endereco: "", recado: "", erro: "", cancelando: false };
let entrada: Entrada = SEM_LOGIN;
const deOlhoNoLogin = new Set<() => void>();
const assinarEntrada = (f: () => void) => {
  deOlhoNoLogin.add(f);
  return () => void deOlhoNoLogin.delete(f);
};
const mudarEntrada = (mudanca: Partial<Entrada>) => {
  entrada = { ...entrada, ...mudanca };
  for (const f of [...deOlhoNoLogin]) f();
};

export const entradaAgora = (): Entrada => entrada;
export const useEntrada = (): Entrada => useSyncExternalStore(assinarEntrada, entradaAgora);

/** Tira da tela o que o último login deixou escrito. */
export const esquecerOLogin = () => mudarEntrada({ recado: "", erro: "" });

/**
 * Qual tentativa está valendo. Cancelar e clicar logo em "Adicionar conta" deixa a primeira ainda
 * terminando por baixo: sem isto, o fim dela apagaria o cartão do login que acabou de começar.
 */
let vezDoLogin = 0;

/** Qual tentativa está sendo encerrada. Ela ainda segura a vez do login no Rust. */
let vezCancelada = 0;

/** A tentativa cancelada terminou por baixo: a vez do login ficou livre e a tela volta ao normal. */
const fimDoCancelamento = (minha: number) => {
  if (minha === vezCancelada) mudarEntrada({ cancelando: false });
};

/**
 * Começa o login no navegador e acompanha até o fim. `id` vazio cria uma conta nova.
 * Não devolve erro: o que acontecer fica guardado aqui, para a tela mostrar quando estiver aberta.
 */
export async function entrarEAcompanhar(id: string, email: string): Promise<void> {
  const minha = ++vezDoLogin;
  // Com que conta a linha estava antes: um "Entrar de novo" pode terminar noutra, e aí a linha
  // troca de dono sem sair do lugar.
  const antes = id ? achar(contasAgora(), id)?.email || "" : "";
  mudarEntrada({ conta: id, endereco: "", recado: "", erro: "", cancelando: false });
  try {
    const conta = await entrarNaConta(id, email);
    if (minha !== vezDoLogin) return fimDoCancelamento(minha);
    // A conta que já está em uso não tem "Usar": mandar escolher um botão que não existe só
    // confunde quem acabou de entrar de novo nela.
    const jaEmUso = emUso(contasAgora()).id === conta.id;
    const comoUsar = jaEmUso ? "" : ' Escolha "Usar" para o IGNIS passar a trabalhar com ela.';
    // Trocou de conta na mesma linha: quem estava fixado nela passa a gastar na nova, então o
    // recado diz as duas.
    const trocou = antes && antes.toLowerCase() !== conta.email.toLowerCase();
    const entrou = trocou
      ? `Pronto: ${nomeDaConta(conta)} entrou no lugar de ${antes}. Os bots fixados nessa conta passam a gastar em ${nomeDaConta(conta)}.`
      : `Pronto: ${nomeDaConta(conta)} entrou.`;
    mudarEntrada({ conta: null, endereco: "", recado: `${entrou}${comoUsar}` });
    await carregarContas().catch(() => {});
  } catch (e) {
    if (minha !== vezDoLogin) return fimDoCancelamento(minha);
    mudarEntrada({ conta: null, endereco: "", erro: String(e) });
  }
}

/**
 * Desiste do login em andamento: o cartão sai na hora, e o Rust encerra o que ficou aberto.
 * Encerrar inclui sair da conta no Claude Code, o que pode levar alguns segundos — e até lá a vez
 * do login continua tomada. Por isso a tela fica em "Cancelando…" até a tentativa acabar mesmo:
 * clicar em "Adicionar conta" antes disso só traria "Já há um login em andamento".
 */
export async function cancelarLogin(): Promise<void> {
  const encerrando = entrada.conta !== null;
  vezCancelada = vezDoLogin;
  vezDoLogin++;
  mudarEntrada({ ...SEM_LOGIN, cancelando: encerrando });
  await cancelarEntrada();
}

/**
 * Um endereço de e-mail serve para o campo opcional do login?
 * O endereço vai para a linha de comando do Claude Code, então a regra é a mesma do lado de lá
 * (`contas/mod.rs`): letras, números e `. _ + -` antes do arroba, sem começar por `-`.
 * Vazio também serve: o campo é opcional.
 */
export const emailValido = (email: string): boolean => {
  const e = email.trim();
  return e === "" || (e.length <= 254 && !e.startsWith("-") && /^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+$/.test(e));
};

// ---------- Consumo, por conta ----------

/** Último uso do plano gravado para a conta (vazio: a que estiver em uso). */
export const usoDaConta = (conta = ""): Promise<string> => invoke<string>("claude_usage", { conta: conta || null });

/** Histórico de amostras da conta (vazio: a que estiver em uso). */
export const historicoDaConta = (conta = ""): Promise<string> => invoke<string>("claude_usage_history", { conta: conta || null });

/** As opções do seletor de conta de um bot: a primeira deixa ele seguir a conta em uso. */
export const itensDeConta = (c: Contas): { id: string; nome: string }[] => [
  { id: "", nome: "A que estiver em uso" },
  ...c.contas.map((conta) => ({ id: conta.id, nome: nomeComSituacao(conta) })),
];
