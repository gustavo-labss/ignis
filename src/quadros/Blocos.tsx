// Os blocos das automações: gatilho, bot, condição e saída. Cada um mostra o que faz, o que falta e como terminou.
import { memo, useEffect, useState, type ReactNode } from "react";
import { inativo, type Bot } from "../robos";
import { rostoDoBot } from "../rosto";
import { Botao, BotaoIcone, Campo, Engrenagem, Icone, Liga, Seletor, type NomeDeIcone } from "../ui";
import { falta, type Resultado } from "./fluxo";
import { BlocoPronto } from "./BlocoPronto";
import { DAS_PRONTAS } from "./prontas";
import type { Parte } from "./loja";
import type { Agente, Bloco, Condicao, Destino, Gatilho, Operador, Quando, Quadro, Saida, TipoDeBloco } from "./modelo";

export const NOMES: Record<TipoDeBloco, { nome: string; icone: NomeDeIcone }> = {
  gatilho: { nome: "Gatilho", icone: "raio" },
  agente: { nome: "Bot", icone: "aba-bots" },
  condicao: { nome: "Condição", icone: "ramo" },
  saida: { nome: "Saída", icone: "enviar" },
  pronta: { nome: "Pronta", icone: "aplicar" },
};
const QUANDO: { valor: Quando; rotulo: string }[] = [
  { valor: "manual", rotulo: "Manual" },
  { valor: "todo-dia", rotulo: "Todo dia" },
  { valor: "dias-uteis", rotulo: "Dias úteis" },
  { valor: "horas", rotulo: "A cada algumas horas" },
  { valor: "commit", rotulo: "A cada commit novo" },
];
const OPERADOR: { valor: Operador; rotulo: string }[] = [
  { valor: "contem", rotulo: "contém" },
  { valor: "nao-contem", rotulo: "não contém" },
  { valor: "igual", rotulo: "é igual a" },
  { valor: "diferente", rotulo: "é diferente de" },
];
const DESTINO: { valor: Destino; rotulo: string }[] = [
  { valor: "aviso", rotulo: "Aviso na tela" },
  { valor: "anotacao", rotulo: "Nova anotação" },
  { valor: "tarefa", rotulo: "Nova tarefa no Kanban" },
];

/** O gatilho em poucas palavras. */
export function descrever(g: Pick<Gatilho, "quando" | "hora" | "cada">): string {
  if (g.quando === "todo-dia") return `Todo dia às ${g.hora}`;
  if (g.quando === "dias-uteis") return `Dias úteis às ${g.hora}`;
  if (g.quando === "horas") return g.cada === 1 ? "A cada hora" : `A cada ${g.cada} horas`;
  return QUANDO.find((q) => q.valor === g.quando)!.rotulo;
}
/** O que cada bloco faz, em uma ou duas linhas, para a visão geral. */
export function resumir(b: Bloco, bots: Bot[]): { titulo: string; sub: string } {
  if (b.tipo === "gatilho") return { titulo: descrever(b), sub: "" };
  if (b.tipo === "agente") return { titulo: bots.find((x) => x.id === b.bot)?.config.nome ?? "Escolha o bot", sub: b.pedido || "Faz o que está na função dele" };
  if (b.tipo === "condicao") return { titulo: `${b.campo || "resposta"} ${OPERADOR.find((o) => o.valor === b.operador)!.rotulo} ${b.valor || "…"}`, sub: "" };
  if (b.tipo === "pronta") return { titulo: DAS_PRONTAS[b.qual].nome, sub: DAS_PRONTAS[b.qual].explica };
  return { titulo: DESTINO.find((d) => d.valor === b.destino)!.rotulo, sub: b.titulo || b.texto };
}

export type Estado = { resultado?: Resultado; rodando: boolean };

export function Moldura({ tipo, estado, entra = true, sai = true, children }: { tipo: TipoDeBloco; estado: Estado; entra?: boolean; sai?: boolean; children: ReactNode }) {
  const { nome, icone } = NOMES[tipo];
  const jeito = estado.rodando ? " q-rodando" : estado.resultado ? (estado.resultado.ok ? " q-certo" : " q-errado") : "";
  return (
    <section className={`q-bloco${jeito}`} aria-label={nome}>
      <header className="q-bloco-nome">
        <Icone nome={icone} />
        {nome}
      </header>
      <div className="q-bloco-corpo">
        {entra && <span className="q-porta q-porta-entra" data-porta="entra" />}
        {sai && <span className="q-porta q-porta-sai" data-porta="sai" title="Puxe para ligar a outro bloco" />}
        {children}
      </div>
    </section>
  );
}

function HaQuanto({ desde }: { desde: number }) {
  const [, bater] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => bater((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, []);
  const s = Math.max(0, Math.round((Date.now() - desde) / 1000));
  return <>{s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`}</>;
}

export type AcoesDoBloco = {
  mudar: (b: Bloco) => void;
  executar: (parte: Parte) => void;
  parar: () => void;
  ligar: (ligada: boolean) => void;
};
export type Props = {
  bloco: Bloco;
  quadro: Pick<Quadro, "ligada" | "computador">;
  resultado?: Resultado;
  rodando: boolean;
  /** A automação está rodando, mesmo que não esta etapa. */
  ocupada: boolean;
  desde: number;
  bots: Bot[];
  acoes: AcoesDoBloco;
};

export const BlocoNaTela = memo(function BlocoNaTela(p: Props) {
  const estado = { resultado: p.resultado, rodando: p.rodando };
  if (p.bloco.tipo === "gatilho") return <BlocoGatilho {...p} b={p.bloco} estado={estado} />;
  if (p.bloco.tipo === "agente") return <BlocoAgente {...p} b={p.bloco} estado={estado} />;
  if (p.bloco.tipo === "condicao") return <BlocoCondicao {...p} b={p.bloco} estado={estado} />;
  if (p.bloco.tipo === "pronta") return <BlocoPronto {...p} b={p.bloco} estado={estado} />;
  return <BlocoSaida {...p} b={p.bloco} estado={estado} />;
});
type De<B> = Props & { b: B; estado: Estado };

export function Etapa({ b, ocupada, rodando, desde, acoes }: Pick<Props, "ocupada" | "rodando" | "desde" | "acoes"> & { b: Bloco }) {
  if (rodando)
    return (
      <Botao bloco tamanho="p" icone={<Icone nome="parar" />} onClick={acoes.parar}>
        Parar · <HaQuanto desde={desde} />
      </Botao>
    );
  const problema = falta(b);
  return (
    <Botao bloco tamanho="p" icone={<Icone nome="rodar" />} desativado={ocupada || !!problema} dica={problema || undefined} onClick={() => acoes.executar({ so: b.id })}>
      Executar etapa
    </Botao>
  );
}

function BlocoGatilho({ b, estado, quadro, ocupada, desde, acoes }: De<Gatilho>) {
  const comHora = b.quando === "todo-dia" || b.quando === "dias-uteis";
  return (
    <Moldura tipo="gatilho" estado={estado} entra={false}>
      <Seletor rotulo="Quando roda" rotuloOculto opcoes={QUANDO} value={b.quando} onChange={(e) => acoes.mudar({ ...b, quando: e.target.value as Quando })} />
      {comHora && <Campo rotulo="Hora" type="time" value={b.hora} onChange={(e) => e.target.value && acoes.mudar({ ...b, hora: e.target.value })} />}
      {b.quando === "horas" && (
        <Seletor rotulo="Intervalo" rotuloOculto opcoes={[1, 2, 3, 4, 6, 8, 12, 24].map((n) => ({ valor: String(n), rotulo: n === 1 ? "A cada hora" : `A cada ${n} horas` }))} value={String(b.cada)} onChange={(e) => acoes.mudar({ ...b, cada: Number(e.target.value) })} />
      )}
      {b.quando !== "manual" && (
        <Liga
          rotulo="Rodar sozinha"
          descricao={quadro.ligada ? `Ligada no computador ${quadro.computador}, com o IGNIS aberto.` : "Desligada. Só roda quando você mandar."}
          checked={quadro.ligada}
          onChange={(e) => acoes.ligar(e.target.checked)}
        />
      )}
      {ocupada ? (
        <Botao bloco icone={<Icone nome="parar" />} onClick={acoes.parar}>
          Parar · <HaQuanto desde={desde} />
        </Botao>
      ) : (
        <Botao bloco variante="primario" icone={<Icone nome="rodar" />} onClick={() => acoes.executar({ de: [b.id] })}>
          Executar automação
        </Botao>
      )}
    </Moldura>
  );
}

function BlocoAgente({ b, estado, resultado, bots, ...resto }: De<Agente>) {
  const bot = bots.find((x) => x.id === b.bot);
  const parado = bot && inativo(bot);
  const opcoes = [
    ...(bot ? [] : [{ valor: "", rotulo: b.bot ? "Bot excluído: escolha outro" : "Escolha o bot", desativada: true }]),
    ...bots.map((x) => ({ valor: x.id, rotulo: x.config.nome })),
  ];
  return (
    <Moldura tipo="agente" estado={estado}>
      <div className="q-quem">
        {bot && <Engrenagem {...rostoDoBot(bot.config)} estado={estado.rodando ? "trabalhando" : "dormindo"} tamanho={24} ampliavel />}
        <Seletor rotulo="Bot" rotuloOculto opcoes={opcoes} value={bot ? b.bot : ""} erro={parado || undefined} onChange={(e) => resto.acoes.mudar({ ...b, bot: e.target.value })} />
      </div>
      <Campo multilinha rotulo="O que ele deve fazer" rotuloOculto rows={4} placeholder={bots.length ? "O que ele deve fazer. Vazio: a função dele." : "Crie um bot na tela Bots primeiro."} value={b.pedido} onChange={(e) => resto.acoes.mudar({ ...b, pedido: e.target.value })} />
      {resultado && <Resposta r={resultado} />}
      <Etapa b={b} {...resto} />
    </Moldura>
  );
}

function BlocoCondicao({ b, estado, resultado, ...resto }: De<Condicao>) {
  const marca = (porta: "sim" | "nao") => (
    <div className={`q-caminho${resultado?.porta === porta ? " q-seguiu" : ""}`}>
      {porta === "sim" ? "Sim" : "Não"}
      {resultado?.porta === porta && <Icone nome="ok" rotulo="Seguiu por aqui" />}
      <span className="q-porta q-porta-sai" data-porta={porta} title="Puxe para ligar a outro bloco" />
    </div>
  );
  return (
    <Moldura tipo="condicao" estado={estado} sai={false}>
      <Campo rotulo="Campo da resposta" rotuloOculto placeholder="Campo (vazio: a resposta inteira)" value={b.campo} onChange={(e) => resto.acoes.mudar({ ...b, campo: e.target.value })} />
      <div className="q-lado-a-lado">
        <Seletor rotulo="Comparação" rotuloOculto opcoes={OPERADOR} value={b.operador} onChange={(e) => resto.acoes.mudar({ ...b, operador: e.target.value as Operador })} />
        <Campo rotulo="Valor" rotuloOculto placeholder="sim" value={b.valor} onChange={(e) => resto.acoes.mudar({ ...b, valor: e.target.value })} />
      </div>
      {marca("sim")}
      {marca("nao")}
      {resultado && !resultado.ok && <Resposta r={resultado} />}
      <Etapa b={b} {...resto} />
    </Moldura>
  );
}

function BlocoSaida({ b, estado, resultado, ...resto }: De<Saida>) {
  return (
    <Moldura tipo="saida" estado={estado} sai={false}>
      <Seletor rotulo="Para onde vai" rotuloOculto opcoes={DESTINO} value={b.destino} onChange={(e) => resto.acoes.mudar({ ...b, destino: e.target.value as Destino })} />
      <Campo rotulo="Título" rotuloOculto placeholder="Título (vazio: o nome da automação)" value={b.titulo} onChange={(e) => resto.acoes.mudar({ ...b, titulo: e.target.value })} />
      <Campo multilinha rotulo="Texto" rotuloOculto rows={3} placeholder="{resultado}" ajuda="{resultado} é o que chegou aqui. {campo} é um dado dele." value={b.texto} onChange={(e) => resto.acoes.mudar({ ...b, texto: e.target.value })} />
      {resultado && !resultado.ok && <Resposta r={resultado} />}
      <Etapa b={b} {...resto} />
    </Moldura>
  );
}

export function Resposta({ r }: { r: Resultado }) {
  return (
    <div className={`q-resposta${r.ok ? "" : " q-resposta-erro"}`}>
      <div className="q-resposta-topo">
        {r.ok ? "Resultado" : "Não deu certo"}
        <BotaoIcone rotulo="Copiar" tamanho="p" icone={<Icone nome="duplicar" />} onClick={() => void navigator.clipboard.writeText(r.texto)} />
      </div>
      <div className="q-resposta-texto" data-rola>
        {r.texto}
      </div>
    </div>
  );
}

/** O bloco na visão de todas as automações: só o essencial, sem campos. */
export function BlocoResumido({ bloco: b, bots, resultado, rodando }: { bloco: Bloco; bots: Bot[]; resultado?: Resultado; rodando: boolean }) {
  const { titulo, sub } = resumir(b, bots);
  const bot = b.tipo === "agente" && bots.find((x) => x.id === b.bot);
  return (
    <Moldura tipo={b.tipo} estado={{ resultado, rodando }} entra={b.tipo !== "gatilho"} sai={b.tipo === "gatilho" || b.tipo === "agente" || b.tipo === "pronta"}>
      <div className="q-resumo">
        {bot && <Engrenagem {...rostoDoBot(bot.config)} estado={rodando ? "trabalhando" : "dormindo"} tamanho={24} ampliavel />}
        <span className="q-resumo-titulo ui-corte">{titulo}</span>
      </div>
      {sub && <p className="q-resumo-sub">{sub}</p>}
      {b.tipo === "condicao" && (["sim", "nao"] as const).map((porta) => (
        <span key={porta} className={`q-ramo q-ramo-${porta}`}>
          {porta === "sim" ? "Sim" : "Não"}
          <span className="q-porta q-porta-sai" data-porta={porta} />
        </span>
      ))}
    </Moldura>
  );
}
