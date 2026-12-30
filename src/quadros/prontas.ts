// As automações prontas: o nome, o quadro com que cada uma nasce e o texto que ela entrega. Sem tela e sem
// disco, para serem testadas sem o aplicativo (testes/prontas.test.ts); quem lê os dados é prontasMaos.ts.
import { ligar, novoBloco, novoQuadro, PASSO_BLOCO, type Bloco, type Condicao, type Destino, type Pronta, type Quadro, type Quando } from "./modelo.ts";

type Dados = { nome: string; explica: string; icone: "aba-notas" | "arquivar" | "commit" | "sino"; quando: Quando; hora: string; destino: Destino };

export const DAS_PRONTAS: Record<Pronta, Dados> = {
  resumo: { nome: "Resumo do dia", explica: "Junta os commits, o Kanban, os bots e a daily de hoje.", icone: "aba-notas", quando: "dias-uteis", hora: "17:30", destino: "anotacao" },
  copia: { nome: "Cópia de segurança", explica: "Copia os dados do IGNIS. Senhas e navegador dos bots ficam de fora.", icone: "arquivar", quando: "todo-dia", hora: "18:00", destino: "aviso" },
  pendente: { nome: "Trabalho sem commit ou push", explica: "Olha a pasta aberta e as dos bots. Não faz commit nem push.", icone: "commit", quando: "dias-uteis", hora: "17:30", destino: "aviso" },
  chamado: { nome: "Lembrete de pausar chamado", explica: "Lembra de pausar o chamado e mostra o que está em andamento.", icone: "sino", quando: "dias-uteis", hora: "17:45", destino: "aviso" },
};

/** O quadro de uma pronta: horário, ela e para onde vai. O aviso de git só aparece se houver pendência. */
export function quadroPronto(qual: Pronta, nome: string): Quadro {
  const d = DAS_PRONTAS[qual];
  const blocos: Bloco[] = [
    { ...novoBloco("gatilho", 0, 0), quando: d.quando, hora: d.hora } as Bloco,
    { ...novoBloco("pronta", 0, 0), qual } as Bloco,
    ...(qual === "pendente" ? [{ ...(novoBloco("condicao", 0, 0) as Condicao), campo: "pendente", operador: "igual" as const, valor: "sim" }] : []),
    { ...novoBloco("saida", 0, 0), destino: d.destino } as Bloco,
  ];
  const itens = blocos.map((b, i) => ({ ...b, x: i * PASSO_BLOCO }));
  const ligacoes = itens.slice(1).map((b, i) => ligar(itens[i].id, itens[i].tipo === "condicao" ? "sim" : "", b.id));
  return { ...novoQuadro("desenho", nome), tipo: "automacao", itens, ligacoes };
}

// ---------- Textos ----------

/** O que o Rust leu no git (src-tauri/src/automacoes.rs). */
export type Leitura = {
  repos: number;
  pendentes: { pasta: string; branch: string; alterados: number; semEnvio: number; semServidor: boolean }[];
  feitos: { repo: string; titulo: string }[];
  falhas: string[];
};

/** Quantas linhas de uma lista aparecem; o resto vira "e mais N". */
const MAXIMO = 15;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const lista = (linhas: string[]) => [...linhas.slice(0, MAXIMO), ...(linhas.length > MAXIMO ? [`e mais ${linhas.length - MAXIMO}`] : [])].map((l) => `- ${l}`).join("\n");
const secao = (titulo: string, linhas: string[]) => (linhas.length ? `${titulo}\n${lista(linhas)}` : "");
const juntar = (...partes: string[]) => partes.filter(Boolean).join("\n\n");
const nomeDaPasta = (p: string) => p.split("/").filter(Boolean).pop() ?? p;

export function textoPendente(l: Leitura): { texto: string; campos: Record<string, string> } {
  const linhas = l.pendentes.map((p) => {
    const falta = [
      p.alterados ? `${plural(p.alterados, "arquivo", "arquivos")} sem commit` : "",
      p.semEnvio ? `${plural(p.semEnvio, "commit", "commits")} sem push` : "",
      p.semServidor ? "repositório sem servidor" : "",
    ].filter(Boolean);
    return `${nomeDaPasta(p.pasta)} (${p.branch}): ${falta.join(", ")}`;
  });
  const olhados = plural(l.repos, "repositório olhado", "repositórios olhados");
  const emDia = !linhas.length && !l.falhas.length;
  const texto = !l.repos && !l.falhas.length
    ? "Não achei repositório para olhar. Abra uma pasta, dê pasta a um bot ou escolha uma no bloco."
    : juntar(emDia ? `Nada sem commit ou sem push (${olhados}).` : "", secao(`Trabalho que está só neste computador (${olhados}):`, linhas), secao("Não consegui olhar:", l.falhas));
  // Sem saber, avisa: o silêncio diria que está tudo em dia.
  return { texto, campos: { pendente: linhas.length || l.falhas.length || !l.repos ? "sim" : "não" } };
}

type Cartao = { title: string; column: string; archived: boolean };
const naColuna = (cartoes: Cartao[], coluna: string) => cartoes.filter((c) => !c.archived && c.column === coluna).map((c) => c.title);

export type DoDia = {
  /** Data por extenso, como aparece no alto. */
  dia: string;
  cartoes: Cartao[];
  leitura: Leitura;
  execucoes: { bot: string; ok: boolean }[];
  daily: string;
};

export function textoResumo({ dia, cartoes, leitura, execucoes, daily }: DoDia): string {
  const bots = [...new Set(execucoes.map((e) => e.bot))].map((bot) => {
    const dele = execucoes.filter((e) => e.bot === bot);
    const falhas = dele.filter((e) => !e.ok).length;
    return `${bot}: ${plural(dele.length, "tarefa", "tarefas")}${falhas ? `, ${falhas} sem terminar` : ""}`;
  });
  const corpo = juntar(
    secao(`Commits de hoje (${leitura.feitos.length}):`, leitura.feitos.map((f) => `${f.repo}: ${f.titulo}`)),
    secao("Fazendo:", naColuna(cartoes, "doing")),
    secao("Em revisão:", naColuna(cartoes, "review")),
    secao("Bots hoje:", bots),
    daily.trim() ? `Daily:\n${daily.trim()}` : "",
    leitura.pendentes.length ? `Sem commit ou push: ${plural(leitura.pendentes.length, "branch", "branches")}.` : "",
    secao("Não consegui olhar:", leitura.falhas),
  );
  return juntar(`Resumo de ${dia}`, corpo || "Nada registrado hoje.");
}

export const textoChamado = (cartoes: Cartao[]) =>
  juntar("Pause o chamado em execução antes de sair.", secao("Em andamento no Kanban:", naColuna(cartoes, "doing")));

export const textoCopia = (c: { pasta: string; arquivos: number }) => `Cópia pronta com ${plural(c.arquivos, "arquivo", "arquivos")} em ${c.pasta}`;
