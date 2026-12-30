import { useRef, useState } from "react";
import { Botao, Icone, ItemLista, Lista, Popover } from "../ui";
import { PRONTAS, type Pronta, type Quadro } from "./modelo";
import { DAS_PRONTAS } from "./prontas";

type Props = {
  quadros: Quadro[];
  rodando: string[];
  /** Quadro aberto; null na visão de todas as automações. */
  aberto: string | null;
  onAbrir: (id: string | null) => void;
  onCriar: (tipo: Quadro["tipo"]) => void;
  onCriarPronta: (qual: Pronta) => void;
  quantas: number;
};

/** O seletor do alto: todas as automações, cada quadro, e os botões de criar. */
export function ListaDeQuadros({ quadros, rodando, aberto, onAbrir, onCriar, onCriarPronta, quantas }: Props) {
  const botao = useRef<HTMLButtonElement>(null);
  const [visivel, setVisivel] = useState(false);
  const atual = quadros.find((q) => q.id === aberto);
  const abrir = (id: string | null) => {
    setVisivel(false);
    onAbrir(id);
  };
  const criar = (tipo: Quadro["tipo"]) => {
    setVisivel(false);
    onCriar(tipo);
  };
  const grupo = (tipo: Quadro["tipo"], nome: string) => {
    const lista = quadros.filter((q) => q.tipo === tipo);
    return (
      lista.length > 0 && (
        <>
          <p className="q-grupo">{nome}</p>
          <Lista>
            {lista.map((q) => (
              <ItemLista key={q.id} titulo={q.nome} sub={rodando.includes(q.id) ? "Rodando agora" : q.ligada ? `Roda sozinha em ${q.computador}` : undefined} selecionado={q.id === aberto} inicio={<Icone nome={tipo === "automacao" ? "raio" : "lapis"} />} onClick={() => abrir(q.id)} />
            ))}
          </Lista>
        </>
      )
    );
  };
  return (
    <>
      <Botao ref={botao} aria-haspopup="dialog" aria-expanded={visivel} icone={<Icone nome={atual ? (atual.tipo === "automacao" ? "raio" : "lapis") : "aba-quadros"} />} onClick={() => setVisivel((v) => !v)}>
        <span className="q-atual ui-corte">{atual?.nome ?? `Todas as automações · ${quantas}`}</span>
        <Icone nome="seta-baixo-simples" />
      </Botao>
      <Popover aberto={visivel} onFechar={() => setVisivel(false)} ancora={botao} rotulo="Quadros" largura={320}>
        <div className="q-lista">
          <Lista>
            <ItemLista titulo="Todas as automações" selecionado={!atual} inicio={<Icone nome="aba-quadros" />} onClick={() => abrir(null)} />
          </Lista>
          {grupo("automacao", "Automações")}
          {grupo("desenho", "Desenhos")}
          <p className="q-grupo">Criar uma pronta</p>
          <Lista>
            {PRONTAS.map((p) => (
              <ItemLista key={p} titulo={DAS_PRONTAS[p].nome} inicio={<Icone nome={DAS_PRONTAS[p].icone} />} onClick={() => (setVisivel(false), onCriarPronta(p))} />
            ))}
          </Lista>
          <div className="q-criar">
            <Botao bloco tamanho="p" icone={<Icone nome="mais" />} onClick={() => criar("automacao")}>Automação</Botao>
            <Botao bloco tamanho="p" icone={<Icone nome="mais" />} onClick={() => criar("desenho")}>Desenho</Botao>
          </div>
        </div>
      </Popover>
    </>
  );
}
