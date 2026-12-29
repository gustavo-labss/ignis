import { useRef, useState } from "react";
import { Botao, BotaoIcone, Icone, Popover, type NomeDeIcone } from "../ui";
import { CORES, corCss, FORMAS, type Cor, type FormaId } from "./modelo";
import type { Ferramenta } from "./Tela";

const NOME_COR: Record<Cor, string> = { tinta: "Cor do texto", laranja: "Laranja", amarelo: "Amarelo", vermelho: "Vermelho", rosa: "Rosa", azul: "Azul", ciano: "Ciano", verde: "Verde" };
const FORMA: Record<FormaId, { nome: string; tecla: string }> = { retangulo: { nome: "Retângulo", tecla: "R" }, elipse: { nome: "Elipse", tecla: "O" }, losango: { nome: "Losango", tecla: "D" } };
const RISCO: { id: Ferramenta; nome: string; tecla: string; icone: NomeDeIcone }[] = [
  { id: "lapis", nome: "Lápis", tecla: "P", icone: "lapis" },
  { id: "marca", nome: "Marca-texto", tecla: "M", icone: "marca-texto" },
  { id: "borracha", nome: "Borracha", tecla: "E", icone: "borracha" },
];
const comCor = (f: Ferramenta) => !["escolher", "mao", "borracha"].includes(f);
const eRisco = (f: Ferramenta) => RISCO.some((r) => r.id === f);

type Props = {
  ferramenta: Ferramenta;
  onFerramenta: (f: Ferramenta) => void;
  cor: Cor;
  onCor: (c: Cor) => void;
  /** Só numa automação. */
  onBloco?: (ancora: HTMLElement) => void;
};

/** A barra de baixo: escolher, desenhar e acrescentar. As cores aparecem quando há o que pintar. */
export function Ferramentas({ ferramenta, onFerramenta, cor, onCor, onBloco }: Props) {
  const formas = useRef<HTMLButtonElement>(null);
  const [aberto, setAberto] = useState(false);
  // O botão guarda a última forma e o último jeito de riscar que foram usados.
  const [forma, setForma] = useState<FormaId>("retangulo");
  const [risco, setRisco] = useState<Ferramenta>("lapis");
  const b = (id: Ferramenta, nome: string, tecla: string, icone: NomeDeIcone) => (
    <BotaoIcone key={id} rotulo={`${nome} (${tecla})`} icone={<Icone nome={icone} />} ativo={ferramenta === id} onClick={() => onFerramenta(id)} />
  );
  const riscoAtual = RISCO.find((r) => r.id === (eRisco(ferramenta) ? ferramenta : risco))!;
  return (
    <div className="q-ferramentas">
      {(comCor(ferramenta) || eRisco(ferramenta)) && (
        <div className="q-barra" role="toolbar" aria-label="Cores">
          {eRisco(ferramenta) && (
            <>
              {RISCO.map((r) => (
                <BotaoIcone key={r.id} tamanho="p" rotulo={`${r.nome} (${r.tecla})`} icone={<Icone nome={r.icone} />} ativo={ferramenta === r.id} onClick={() => (setRisco(r.id), onFerramenta(r.id))} />
              ))}
              {comCor(ferramenta) && <span className="q-divisa" />}
            </>
          )}
          {comCor(ferramenta) &&
            CORES.map((c) => (
              <BotaoIcone key={c} tamanho="p" className="q-cor" rotulo={NOME_COR[c]} ativo={cor === c} icone={<i style={{ background: corCss(c) }} />} onClick={() => onCor(c)} />
            ))}
        </div>
      )}
      <div className="q-barra" role="toolbar" aria-label="Ferramentas">
        {b("escolher", "Escolher e mover", "V", "cursor")}
        {b("mao", "Andar pela tela", "H", "mao")}
        <span className="q-divisa" />
        {b(riscoAtual.id, riscoAtual.nome, riscoAtual.tecla, riscoAtual.icone)}
        {b("nota", "Nota", "N", "nota")}
        <BotaoIcone ref={formas} rotulo={`Formas: ${FORMA[forma].nome}`} icone={<Icone nome={forma} />} ativo={(FORMAS as readonly string[]).includes(ferramenta)} aria-haspopup="menu" aria-expanded={aberto} onClick={() => setAberto((a) => !a)} />
        {b("seta", "Seta", "A", "seta")}
        {b("texto", "Texto", "T", "letra-t")}
        {onBloco && (
          <>
            <span className="q-divisa" />
            <Botao variante="primario" icone={<Icone nome="mais" />} onClick={(e) => onBloco(e.currentTarget)}>
              Adicionar bloco
            </Botao>
          </>
        )}
      </div>
      <Popover aberto={aberto} onFechar={() => setAberto(false)} ancora={formas} rotulo="Formas" largura={180}>
        {FORMAS.map((f) => (
          <Botao key={f} bloco variante="fantasma" className="q-opcao" icone={<Icone nome={f} />} onClick={() => (setForma(f), onFerramenta(f), setAberto(false))}>
            {FORMA[f].nome} ({FORMA[f].tecla})
          </Botao>
        ))}
      </Popover>
    </div>
  );
}
