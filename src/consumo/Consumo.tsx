// Tela "Consumo do Claude": quanto foi gasto, em quê e quando. Os números saem das conversas do Claude Code.
import { useCallback, useEffect, useState } from "react";
import { PlanosDoClaude } from "../UsagePanel";
import { BotaoIcone, Cartao, Dica, EstadoDaTela, Icone, MenuSegmentado, TituloDeSecao, type ItemMenu } from "../ui";
import { CAMPOS, PRECOS_DE, curto, custoDe, dataBr, diaLocal, diasDoPeriodo, dinheiro, distribuir, numero, somar, type Campo, type Consumo, type Linha, type Parte, type Periodo, type Recorte } from "./calculo";
import { lerConsumo } from "./coleta";
import "./Consumo.css";

const PERIODOS: ItemMenu<Periodo>[] = [
  { id: "7", rotulo: "7 dias" },
  { id: "30", rotulo: "30 dias" },
  { id: "tudo", rotulo: "Tudo" },
];
const RECORTES: ItemMenu<Recorte>[] = [
  { id: "modelo", rotulo: "Modelo" },
  { id: "agente", rotulo: "Agente" },
  { id: "dia", rotulo: "Dia" },
  { id: "habilidade", rotulo: "Habilidade" },
];
const TIPOS: Record<Campo, string> = {
  entrada: "Entrada",
  saida: "Saída",
  cache5m: "Gravação de cache (5 min)",
  cache1h: "Gravação de cache (1 h)",
  leitura: "Leitura de cache",
};
const SEM_DADOS = "Converse com o Claude neste computador e abra esta tela de novo.";

const quando = (s: number) => new Date(s * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

/** O custo de uma parte: "sem preço" quando nada dela tem preço. */
function valor(p: Parte): string {
  if (p.tokens > 0 && p.semPreco === p.tokens) return "sem preço";
  return p.semPreco ? `${dinheiro(p.custo)} + parte sem preço` : dinheiro(p.custo);
}

function CustoPorDia({ dias, escolhidos }: { dias: Consumo["dias"]; escolhidos: string[] }) {
  const somas = escolhidos.map((dia) => ({ dia, ...somar(dias[dia] ?? []) }));
  const maior = Math.max(...somas.map((s) => s.custo), 0);
  if (maior === 0) return <p className="ui-nota">Nenhum custo estimado neste período.</p>;
  return (
    <>
      <p className="ui-nota">Maior dia: {dinheiro(maior)}</p>
      <ol className="consumo-colunas">
        {somas.map((s) => (
          <li key={s.dia}>
            <Dica texto={`${dataBr(s.dia)}\n${dinheiro(s.custo)}\n${numero(s.respostas)} respostas`} bloco>
              <span className="consumo-coluna">
                <span className="ui-so-leitor">
                  {dataBr(s.dia)}: {dinheiro(s.custo)}
                </span>
                <span className="consumo-coluna-cheia" style={{ height: `${(s.custo / maior) * 100}%` }} />
              </span>
            </Dica>
          </li>
        ))}
      </ol>
      <div className="consumo-eixo ui-nota">
        <span>{dataBr(escolhidos[0])}</span>
        <span>{dataBr(escolhidos[escolhidos.length - 1])}</span>
      </div>
    </>
  );
}

function Totais({ linhas }: { linhas: Linha[] }) {
  const tipos = CAMPOS.map((campo) => ({
    campo,
    tokens: linhas.reduce((t, l) => t + l[campo], 0),
    custo: linhas.reduce((t, l) => t + (custoDe(l, campo) ?? 0), 0),
  }));
  return (
    <dl className="consumo-totais">
      {tipos.map((t) => (
        <div key={t.campo}>
          <dt>{TIPOS[t.campo]}</dt>
          <dd>{numero(t.tokens)} tokens</dd>
          <dd>{dinheiro(t.custo)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Distribuicao({ partes, recorte }: { partes: Parte[]; recorte: Recorte }) {
  // Sem preço nenhum no recorte, a barra mede tokens.
  const porCusto = partes.some((p) => p.custo > 0);
  const maior = Math.max(...partes.map((p) => (porCusto ? p.custo : p.tokens)), 1e-9);
  return (
    <ul className="consumo-partes">
      {partes.map((p) => (
        <li key={p.nome}>
          <div className="consumo-parte">
            <span className="ui-corte">{recorte === "dia" ? dataBr(p.nome) : p.nome}</span>
            <span className="consumo-parte-valor">{valor(p)}</span>
          </div>
          <div className="consumo-trilho" aria-hidden="true">
            <div className="consumo-cheio" style={{ width: `${((porCusto ? p.custo : p.tokens) / maior) * 100}%` }} />
          </div>
          <span className="ui-nota">
            {curto(p.tokens)} tokens · {numero(p.respostas)} respostas
          </span>
        </li>
      ))}
    </ul>
  );
}

export function TelaConsumo({ onStatus }: { onStatus: (msg: string) => void }) {
  const [dados, setDados] = useState<Consumo | null>(null);
  const [erro, setErro] = useState("");
  const [lendo, setLendo] = useState(true);
  const [periodo, setPeriodo] = useState<Periodo>("30");
  const [recorte, setRecorte] = useState<Recorte>("modelo");
  const [planos, setPlanos] = useState(true);

  const ler = useCallback(async () => {
    setLendo(true);
    try {
      setDados(await lerConsumo());
      setErro("");
    } catch (e) {
      setErro(String(e));
      onStatus(String(e));
    } finally {
      setLendo(false);
    }
  }, [onStatus]);

  useEffect(() => {
    void ler();
    // Só na abertura; depois, pelo botão.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dias = dados?.dias ?? {};
  const temDados = Object.keys(dias).length > 0;
  const escolhidos = diasDoPeriodo(dias, periodo, new Date());
  const linhas = escolhidos.flatMap((d) => dias[d] ?? []);
  const soma = somar(linhas);
  const usados = escolhidos.filter((d) => dias[d]?.length).length;
  const todos = Object.keys(dias).sort();
  const nada = <p className="ui-nota">{temDados ? "Nada neste período." : `Ainda não há consumo contado. ${SEM_DADOS}`}</p>;

  return (
    <div className="consumo" role="region" aria-label="Consumo do Claude">
      <div className="consumo-pagina">
        <header className="consumo-topo">
          <h2 className="ui-titulo">Consumo do Claude</h2>
          <BotaoIcone rotulo="Atualizar consumo" icone={<Icone nome="atualizar" />} onClick={() => void ler()} desativado={lendo} />
        </header>

        <TituloDeSecao
          titulo="Seus planos"
          acao={<BotaoIcone rotulo={planos ? "Recolher seus planos" : "Mostrar seus planos"} icone={<Icone nome={planos ? "menos" : "mais"} />} aria-expanded={planos} onClick={() => setPlanos((p) => !p)} />}
        />
        {planos && (
          <Cartao variante="afundado">
            <PlanosDoClaude />
          </Cartao>
        )}

        {lendo && !dados && <EstadoDaTela variante="carregando" titulo="Lendo as conversas…" texto="A primeira leitura pode demorar um pouco." />}
        {erro && <EstadoDaTela variante="erro" titulo="Não consegui ler o consumo" texto={erro} />}
        {(dados || !lendo) && !erro && (
          <>
            {!!dados?.avisos.length && (
              <p className="ui-nota ui-nota-erro" role="alert">
                Não consegui ler {dados.avisos.join(", ")}, na pasta consumo do IGNIS. O arquivo ficou como estava e está fora da soma.
              </p>
            )}
            <div className="consumo-periodo">
              <MenuSegmentado rotulo="Período do consumo" itens={PERIODOS} valor={periodo} onMudar={setPeriodo} />
            </div>

            <TituloDeSecao titulo="Custo total e resumo">
              <Cartao variante="afundado">
                {linhas.length === 0 ? (
                  nada
                ) : (
                  <>
                    <p className="consumo-total">
                      {dinheiro(soma.custo)} <span className="ui-nota">estimativa</span>
                    </p>
                    <p className="ui-nota">
                      {numero(soma.respostas)} respostas · {curto(soma.tokens)} tokens · {usados} {usados === 1 ? "dia" : "dias"} com uso · média de {dinheiro(soma.custo / usados)} por dia com uso
                    </p>
                    {soma.semPreco > 0 && <p className="ui-nota">{numero(soma.semPreco)} tokens de modelo sem preço ficaram fora do custo.</p>}
                  </>
                )}
              </Cartao>
            </TituloDeSecao>

            <TituloDeSecao titulo="Custo por dia">{linhas.length === 0 ? nada : <CustoPorDia dias={dias} escolhidos={escolhidos} />}</TituloDeSecao>

            <TituloDeSecao titulo="Totais">{linhas.length === 0 ? nada : <Totais linhas={linhas} />}</TituloDeSecao>

            <TituloDeSecao titulo="Distribuição">
              <MenuSegmentado rotulo="Distribuir por" itens={RECORTES} valor={recorte} onMudar={setRecorte} />
              {linhas.length === 0 ? nada : <Distribuicao partes={distribuir(dias, escolhidos, recorte)} recorte={recorte} />}
            </TituloDeSecao>

            <TituloDeSecao titulo="Datas da coleta">
              {temDados && dados ? (
                <p className="ui-nota">
                  Consumo contado de {dataBr(todos[0])} a {dataBr(todos[todos.length - 1])}. Neste computador, a primeira leitura foi em {dados.primeira ? quando(dados.primeira) : dataBr(diaLocal(new Date()))} e a última em {quando(dados.ultima)}.
                  {dados.computadores > 1 && ` A soma junta ${dados.computadores} computadores.`}
                </p>
              ) : (
                nada
              )}
            </TituloDeSecao>

            <TituloDeSecao titulo="Sobre essas estimativas">
              <ul className="consumo-sobre ui-nota">
                <li>Não é a fatura. É o que os tokens custariam pela API, no preço público de cada modelo (conferido em {PRECOS_DE}). Quem assina um plano não paga por token.</li>
                <li>Entram entrada, saída, gravação e leitura de cache. Buscas na web e outras cobranças à parte ficam de fora.</li>
                <li>Conta todo o Claude Code deste computador, e cada resposta uma vez só. O uso no claude.ai não aparece.</li>
                <li>O Claude Code apaga conversas antigas (o padrão é 30 dias): a primeira leitura só alcança o que ainda existe. Depois disso, o IGNIS guarda o total de cada dia.</li>
                <li>O IGNIS guarda só números, datas e nomes de modelo, agente e habilidade. Nunca o texto das conversas.</li>
              </ul>
            </TituloDeSecao>
          </>
        )}
      </div>
    </div>
  );
}
