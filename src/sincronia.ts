// Conta e sincronização: quando sincronizar e em que pé está. As telas que guardam dados do usuário se inscrevem
// em `participar`, para gravar o que falta antes e reler depois. O trabalho em si é de src-tauri/src/sincronia.
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { comoFrase, emPortugues } from "./erros";
import { contarAsJanelas, liberarJanelas, ouvirDadosDeFora, type Assunto } from "./entreJanelas";
import { gravarDeNovo, motivos as motivosPendentes } from "./pendencias";
import { aplicarPrefs, prefsDaqui, type Prefs } from "./prefsDaConta";

export type Conta = { id: string; email: string };
type Info = { nuvem: boolean; embutida: boolean; conta: Conta | null; computador: string };
/** Itens que a sincronização tiraria deste computador, agrupados por tipo. */
export type Pergunta = { chave: string; total: number; grupos: { tipo: string; nomes: string[] }[] };
/** O que existe aqui e não cabe na conta. */
export type Fora = { tipo: string; nome: string; motivo: string };
type Estado = {
  /** null enquanto não foi lido. */
  info: Info | null;
  fase: "parada" | "sincronizando" | "em-dia" | "erro";
  mensagem: string;
  /** A sessão venceu ou a senha mudou: é preciso entrar de novo. */
  entrar: boolean;
  ultima: number | null;
  avisos: string[];
  /** Sairiam muitos itens daqui: até responder, nada sai nem é enviado. */
  pergunta: Pergunta | null;
  /** "Decidir depois": a pergunta continua de pé, só não está na frente do usuário. */
  adiada: boolean;
  fora: Fora[];
  /** Ficou algo da última vez: o aviso na barra de baixo fica até o envio terminar. */
  faltaEnviar: boolean;
};

let estado: Estado = { info: null, fase: "parada", mensagem: "", entrar: false, ultima: null, avisos: [], pergunta: null, adiada: false, fora: [], faltaEnviar: false };
const ouvintes = new Set<() => void>();
const mudar = (parte: Partial<Estado>) => {
  estado = { ...estado, ...parte };
  ouvintes.forEach((f) => f());
};
/** O estado agora, para quem precisa dele fora do React (o fechamento do app). */
export const sincronia = () => estado;
export const useSincronia = () =>
  useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => estado,
  );

export async function lerConta() {
  mudar({ info: await invoke<Info>("conta_estado") });
}

// ---------- Quem guarda dados ----------

type Participante = {
  /** O que ele guarda: relê também quando outra janela muda isto. */
  assunto?: Assunto;
  /** Grava já o que está esperando para ser salvo. */
  gravar?: () => unknown;
  /** Lê de novo do disco. Recebe os arquivos que mudaram; numa troca de conta, tudo mudou. */
  reler?: (arquivos: string[] | "tudo") => unknown;
};
const participantes = new Set<Participante>();
export function participar(p: Participante): () => void {
  participantes.add(p);
  return () => void participantes.delete(p);
}

let trava: Promise<void> | null = null;
/** Enquanto o que veio da nuvem está sendo gravado aqui, quem for escrever espera (são milissegundos). */
export const juntando = () => trava;

function travar(): () => void {
  let soltar = () => {};
  trava = new Promise((r) => (soltar = r));
  return () => {
    trava = null;
    soltar();
  };
}
/** Grava já o que ainda esperava, sem mandar para a conta. Devolve o motivo do que não deu para gravar. */
export async function gravarPendencias(): Promise<string[]> {
  const feitas = await Promise.allSettled([...participantes].map((p) => p.gravar?.()));
  const recusados = feitas.flatMap((f) => (f.status === "rejected" ? [f.reason instanceof Error ? f.reason.message : String(f.reason)] : []));
  // O que o disco recusou antes vai de novo agora, depois do texto das telas, que é o mais novo.
  // O que continuar faltando é dito aqui, arquivo por arquivo, mesmo sem a tela dele de pé.
  await gravarDeNovo();
  return [...recusados, ...motivosPendentes()];
}
let releu = false;
const reler = (arquivos: string[] | "tudo") => {
  releu = true;
  return Promise.allSettled([...participantes].map((p) => p.reler?.(arquivos)));
};

async function comTrava<T>(tarefa: () => Promise<T>): Promise<T> {
  const soltar = travar();
  releu = false;
  try {
    // As outras janelas também gravam o que falta e esperam.
    await Promise.all([gravarPendencias(), liberarJanelas("esperar")]);
    return await tarefa();
  } finally {
    soltar();
    contarAsJanelas(releu ? "tudo" : "nada");
  }
}

// ---------- Do lado das janelas separadas ----------

/** A principal sumiu no meio (fechou, travou): a janela não fica presa. */
const DESISTIR = 15_000;
let destravar: (() => void) | null = null;
/** A principal vai gravar o que veio da nuvem: esta janela grava o que falta e só volta a escrever quando ela terminar. */
export async function esperarPrincipal() {
  destravar?.();
  const soltar = travar();
  const limite = window.setTimeout(() => destravar?.(), DESISTIR);
  destravar = () => {
    window.clearTimeout(limite);
    destravar = null;
    soltar();
  };
  await gravarPendencias();
}
/** Relê o que outra janela mudou. Vale para todas, inclusive a principal. */
export function acompanharJanelas(): () => void {
  const parar = ouvirDadosDeFora(async (assunto) => {
    if (assunto === "tudo") await reler("tudo");
    if (assunto === "tudo" || assunto === "nada") return destravar?.();
    for (const p of participantes) if (p.assunto === assunto) void p.reler?.("tudo");
  });
  return () => void parar.then((f) => f());
}

// ---------- Sincronizar ----------

type Resultado = { mudou: string[]; enviar: boolean; prefs: Prefs; avisos: string[]; tirar: Pergunta | null; fora: Fora[] };
const MUDOU = "MUDOU";
const TENTATIVAS = 4;

/** A resposta do usuário à última pergunta, válida para a próxima sincronização. */
let resposta: { chave: string; manter: boolean } | null = null;

async function umaVez(): Promise<Resultado> {
  for (let n = 1; ; n++) {
    try {
      await invoke("sync_buscar");
      const r = await comTrava(async () => {
        let r: Resultado;
        try {
          r = await invoke<Resultado>("sync_juntar", { prefs: prefsDaqui(), resposta });
        } catch (e) {
          // A junção pode ter gravado parte dos arquivos antes de parar. A tela relê tudo: assim ela não
          // grava por cima, com o que estava em memória, o que acabou de chegar do outro computador.
          // E o que ela chegou a fazer — um arquivo da conta guardado em "excluidos" — é dito agora:
          // na próxima vez o arquivo já está trocado, e ninguém mais contaria.
          publicar((await invoke<string[]>("sync_avisos").catch(() => [])) ?? []);
          await reler("tudo");
          throw e;
        }
        // Os avisos da junção não esperam o envio: o que eles contam já aconteceu no disco daqui, e um
        // envio que falha (ou que recomeça com MUDOU) levaria junto a única chance de contar.
        publicar(r.avisos);
        if (r.tirar) return r;
        resposta = null;
        aplicarPrefs(r.prefs);
        if (r.mudou.length) await reler(r.mudou);
        return r;
      });
      // Com pergunta, nada foi gravado aqui e nada vai para a conta até o usuário responder.
      // O envio devolve o que ficou pendente (uma imagem que não pôde ser lida ou gravada): vira aviso.
      // Os avisos do envio vêm do Rust com o trecho do sistema em inglês ("No space left on device").
      if (r.tirar) return r;
      const doEnvio = (await invoke<string[]>("sync_enviar")) ?? [];
      return { ...r, avisos: [...r.avisos, ...doEnvio].map((a) => comoFrase(emPortugues(a))) };
    } catch (e) {
      // O outro computador gravou, ou alguém escreveu aqui, bem no meio: começa de novo com o que há agora.
      if (String(e) !== MUDOU || n === TENTATIVAS) throw e;
    }
  }
}

const EM_PALAVRAS: Record<string, string> = {
  // Só o motivo: quem mostra a mensagem é que diz que as mudanças estão salvas aqui.
  SEM_REDE: "Sem internet.",
  ENTRAR: "Sua sessão venceu.",
  [MUDOU]: "Outro computador está gravando agora.",
};

let emCurso: Promise<boolean> | null = null;
let falhas = 0;
let ultimaTentativa = 0;
/** Trocas, saídas e exclusões de conta em curso. */
let trocas = 0;

/** Sincroniza agora. Devolve se deu certo; o motivo fica no estado. */
export function sincronizar(): Promise<boolean> {
  if (!estado.info?.conta) return Promise.resolve(false);
  // No meio de uma troca de conta as pastas estão sendo movidas: o que esta sincronização buscasse acabaria
  // na pasta da outra conta. Quem troca sincroniza de novo no fim.
  if (trocas) return Promise.resolve(false);
  return (emCurso ??= (async () => {
    mudar({ fase: "sincronizando" });
    ultimaTentativa = Date.now();
    try {
      const r = await umaVez();
      falhas = 0;
      const avisos = maisAvisos(r.avisos);
      if (r.tirar) {
        // A mesma lista que já foi adiada não volta sozinha para a frente do usuário.
        const adiada = estado.adiada && estado.pergunta?.chave === r.tirar.chave;
        mudar({ fase: "parada", mensagem: "", entrar: false, avisos, pergunta: r.tirar, adiada, fora: r.fora, faltaEnviar: true });
        return false;
      }
      mudar({ fase: "em-dia", mensagem: "", entrar: false, ultima: Date.now(), avisos, pergunta: null, adiada: false, fora: r.fora, faltaEnviar: false });
      return true;
    } catch (e) {
      falhas++;
      mudar({ fase: "erro", mensagem: EM_PALAVRAS[String(e)] ?? comoFrase(emPortugues(e)), entrar: String(e) === "ENTRAR", faltaEnviar: true });
      return false;
    } finally {
      emCurso = null;
    }
  })());
}

/** Responde à pergunta do RF-7 e sincroniza de novo com a decisão. */
export function responderSaida(manter: boolean): Promise<boolean> {
  const chave = estado.pergunta?.chave;
  if (!chave) return Promise.resolve(false);
  resposta = { chave, manter };
  mudar({ pergunta: null, adiada: false });
  return sincronizar();
}
/** "Decidir depois": fecha a janela, o aviso fica. */
export const adiarSaida = () => mudar({ adiada: true });
export const verSaida = () => mudar({ adiada: false });

/**
 * Os avisos da sincronização somam, sem repetir, até o usuário dizer "Entendi" na Conta. Um aviso lido não
 * volta nesta sessão do app: ele reapareceria a cada sincronização, e a pessoa já sabe dele.
 */
const lidos = new Set<string>();
const maisAvisos = (novos: string[]) => [...estado.avisos, ...novos.filter((a) => !estado.avisos.includes(a) && !lidos.has(a))];
/** Põe os avisos à vista agora, em português, sem repetir o que já está lá nem o que já foi lido. */
function publicar(novos: string[]) {
  if (!novos.length) return;
  const avisos = maisAvisos(novos.map((a) => comoFrase(emPortugues(a))));
  if (avisos.length !== estado.avisos.length) mudar({ avisos });
}
export const limparAvisos = () => {
  for (const a of estado.avisos) lidos.add(a);
  mudar({ avisos: [] });
};
/** Erro aqui é problema de leitura do disco: ele aparece, não fica escondido. */
const pendente = () => invoke<boolean>("sync_pendente", { prefs: prefsDaqui() });
/** Como `pendente`, mas o erro vira aviso na tela em vez de um "não há nada a enviar" falso. */
async function temPendencia(): Promise<boolean> {
  try {
    return await pendente();
  } catch (e) {
    mudar({ fase: "erro", mensagem: EM_PALAVRAS[String(e)] ?? comoFrase(emPortugues(e)), entrar: String(e) === "ENTRAR", faltaEnviar: true });
    return false;
  }
}

const VOLTA = 15_000;
/** Com mudança aqui, espera este tanto entre um envio e outro. */
const ENTRE_ENVIOS = 45_000;
/** Sem mudança aqui, olha a nuvem de tempos em tempos. */
const OLHAR = 3 * 60_000;
const SEM_DIGITAR = 3_000;

/** Sincroniza sozinho: ao abrir, ao voltar para a janela, depois de uma mudança e de tempos em tempos. */
export function sincronizarSozinho(): () => void {
  let tecla = 0;
  let fim = false;
  const digitou = () => (tecla = Date.now());
  const conferir = async (aoVoltar = false) => {
    // Com pergunta de pé, nada sai nem é enviado até o usuário responder. Com trava, uma troca de conta
    // está em curso: a sincronização seguinte espera a conta nova estar no lugar.
    if (fim || emCurso || trava || !estado.info?.conta || estado.entrar || estado.pergunta) return;
    // Quem está escrevendo não é interrompido.
    if (Date.now() - tecla < SEM_DIGITAR) return;
    const passou = Date.now() - ultimaTentativa;
    if (falhas && passou < Math.min(10, 2 ** falhas) * 30_000 && !aoVoltar) return;
    if (passou > (aoVoltar ? 30_000 : OLHAR) || (passou > ENTRE_ENVIOS && (await temPendencia()))) await sincronizar();
  };
  const voltou = () => void conferir(true);
  window.addEventListener("keydown", digitou, true);
  window.addEventListener("focus", voltou);
  window.addEventListener("online", voltou);
  const t = window.setInterval(() => void conferir(), VOLTA);
  // Ao abrir, o que ficou da última vez já conta como "falta enviar": enquanto o envio não termina, a barra
  // diz o que está acontecendo, em vez de um "Sincronizando…" que não explica a demora.
  void lerConta()
    .then(async () => {
      if (estado.info?.conta && !estado.faltaEnviar && (await temPendencia())) mudar({ faltaEnviar: true });
    })
    .then(() => conferir());
  return () => {
    fim = true;
    window.clearInterval(t);
    window.removeEventListener("keydown", digitou, true);
    window.removeEventListener("focus", voltou);
    window.removeEventListener("online", voltou);
  };
}

/** O que precisa acontecer antes de o app fechar. */
export type PlanoDeFechar = "fechar" | "pergunta" | "enviar" | "disco";

let naoGravado: string[] = [];
/** O motivo de cada gravação que não deu certo na última vez que o app foi fechar. */
export const oQueNaoGravou = () => naoGravado;

/** Quanto gravar e conferir podem demorar antes de o usuário decidir no lugar deles. */
export const LIMITE_DE_FECHAR = 5_000;
/** Depois disto, a janela do fechamento aparece, mesmo que gravar e conferir ainda estejam em pé. */
export const ESPERA_DA_JANELA = 400;
const DEMOROU = "A gravação neste computador está demorando. O que você escreveu agora pode não ter sido salvo.";

/** A promessa, com hora para acabar: passado o prazo vale `seDemorar`, e ela segue no seu tempo. */
function comPrazo<T>(p: Promise<T>, ms: number, seDemorar: T): Promise<T> {
  return new Promise<T>((pronto) => {
    const t = setTimeout(() => pronto(seDemorar), ms);
    void p.then((v) => {
      clearTimeout(t);
      pronto(v);
    });
  });
}

/**
 * Grava o que ainda esperava e diz o que falta antes de fechar. Quem chama é que mostra a janela
 * e decide: fechar nunca fica preso esperando a internet nem o disco.
 */
export async function antesDeFechar(limite = LIMITE_DE_FECHAR): Promise<PlanoDeFechar> {
  // Com ou sem conta: o que ainda esperava para ser gravado no disco vai agora.
  naoGravado = await comPrazo(gravarPendencias(), limite, [DEMOROU]);
  // O disco recusou o que o usuário acabou de escrever. Fechar agora perderia o texto, então ele vê o motivo.
  if (naoGravado.length) return "disco";
  if (!estado.info?.conta) return "fechar";
  if (estado.pergunta) return "pergunta";
  if (emCurso) return "enviar";
  // Nem deu para conferir, ou demorou demais: o usuário vê o motivo e escolhe, em vez de fechar como se
  // estivesse tudo certo.
  return (await comPrazo(pendente().catch(() => true), limite, true)) ? "enviar" : "fechar";
}

/**
 * O mesmo plano, sem deixar a tela parada: passada `espera`, `mostrarJanela` é chamado e o usuário já
 * tem os botões de voltar ao IGNIS ou fechar assim mesmo, enquanto o resto termina.
 */
export async function planoDeFechar(mostrarJanela: () => void, espera = ESPERA_DA_JANELA, limite = LIMITE_DE_FECHAR): Promise<PlanoDeFechar> {
  const t = setTimeout(mostrarJanela, espera);
  try {
    return await antesDeFechar(limite);
  } finally {
    clearTimeout(t);
  }
}

// ---------- Conta ----------

export const configurarNuvem = async (texto: string) => {
  await invoke("conta_configurar", { texto });
  await lerConta();
};
export const criarConta = (email: string, senha: string) => invoke<void>("conta_criar", { email, senha });
/** Devolve se o email já foi confirmado. */
export const entrarNaConta = (email: string, senha: string) => invoke<boolean>("conta_entrar", { email, senha });
export const reenviarConfirmacao = () => invoke<void>("conta_reenviar");
export const emailConfirmado = () => invoke<boolean>("conta_confirmada");
export const redefinirSenha = (email: string) => invoke<void>("conta_senha", { email });

/** Troca de conta com as telas paradas, e relê tudo depois. */
async function trocando<T>(tarefa: () => Promise<{ prefs: Prefs | null; valor: T }>): Promise<T> {
  trocas++;
  try {
    if (emCurso) await emCurso;
    const valor = await comTrava(async () => {
      const r = await tarefa();
      if (r.prefs) aplicarPrefs(r.prefs, true);
      await reler("tudo");
      return r.valor;
    });
    await lerConta();
    return valor;
  } finally {
    trocas--;
  }
}

/** Passa a usar a conta. Devolve `true` se antes é preciso escolher o que fazer com o que já está neste computador. */
export async function usarConta(levar: boolean | null): Promise<boolean> {
  const perguntar = await trocando(async () => {
    const r = await invoke<{ perguntar: boolean; prefs: Prefs | null }>("conta_usar", { levar, prefs: prefsDaqui() });
    return { prefs: r.prefs, valor: r.perguntar };
  });
  if (!perguntar) {
    // Nada da conta anterior continua valendo nesta: nem a pergunta de saída e a resposta guardada para ela,
    // nem os nomes do que ficou de fora, nem o erro da última tentativa.
    limpar();
    void sincronizar();
  }
  return perguntar;
}

/** Nada da conta que saiu fica na tela para a próxima pessoa: nem a pergunta, nem os nomes do que ficou de fora. */
function limpar() {
  resposta = null;
  mudar({ fase: "parada", mensagem: "", entrar: false, ultima: null, avisos: [], pergunta: null, adiada: false, fora: [], faltaEnviar: false });
}

export async function sairDaConta() {
  // O que falta enviar vai antes; sem internet, fica guardado aqui e vai quando a conta voltar.
  await sincronizar();
  await trocando(async () => ({ prefs: await invoke<Prefs>("conta_sair", { prefs: prefsDaqui() }), valor: null }));
  limpar();
}

export async function excluirConta(senha: string) {
  await trocando(async () => {
    await invoke("conta_excluir", { senha });
    return { prefs: null, valor: null };
  });
  limpar();
}
