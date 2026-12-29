import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import "./ignis.css";

export type ItemDaLista = {
  id: string;
  titulo: string;
  /** Segunda linha, menor. */
  sub?: string;
  /** Ícone ou bolinha à esquerda. */
  inicio?: ReactNode;
  /** Dado curto à direita (contagem, atalho). */
  fim?: ReactNode;
  desativado?: boolean;
};

type Props = {
  /** Nome da lista para o leitor de tela (ex.: "Temas"). */
  rotulo: string;
  itens: ItemDaLista[];
  /** Id do item escolhido. */
  escolhido?: string;
  aoEscolher: (id: string) => void;
  /** O que aparece ao lado da lista. */
  children: ReactNode;
  /** Largura da coluna da lista, em px. */
  largura?: number;
  /** Botões acima da lista (novo, importar). */
  acoes?: ReactNode;
  className?: string;
};

/**
 * Lista à esquerda e detalhe à direita: temas, bots, repositórios, ambientes.
 *
 * Teclado: a lista inteira é uma parada de tabulação. Seta para cima e para baixo trocam o
 * item, Início e Fim vão para as pontas; a escolha acompanha o foco, como manda o padrão de
 * caixa de listagem. O item escolhido é anunciado por aria-activedescendant.
 */
export function ListaDetalhe({ rotulo, itens, escolhido, aoEscolher, children, largura = 240, acoes, className }: Props) {
  const base = useId();
  const lista = useRef<HTMLUListElement>(null);
  const podem = itens.filter((i) => !i.desativado);
  const atual = itens.find((i) => i.id === escolhido) ?? podem[0];
  const idDoItem = (id: string) => `${base}-${id}`;

  const irPara = (item: ItemDaLista | undefined) => {
    if (!item) return;
    aoEscolher(item.id);
    lista.current?.querySelector(`#${CSS.escape(idDoItem(item.id))}`)?.scrollIntoView({ block: "nearest" });
  };

  const teclado = (e: KeyboardEvent<HTMLUListElement>) => {
    const i = podem.findIndex((x) => x.id === atual?.id);
    if (e.key === "ArrowDown") irPara(podem[Math.min(i + 1, podem.length - 1)]);
    else if (e.key === "ArrowUp") irPara(podem[Math.max(i - 1, 0)]);
    else if (e.key === "Home") irPara(podem[0]);
    else if (e.key === "End") irPara(podem[podem.length - 1]);
    else return;
    e.preventDefault();
  };

  return (
    <div className={className ? `ig-lista-detalhe ${className}` : "ig-lista-detalhe"}>
      <div className="ig-lista-coluna" style={{ width: largura }}>
        {acoes}
        <ul
          ref={lista}
          className="ig-lista"
          role="listbox"
          aria-label={rotulo}
          tabIndex={0}
          aria-activedescendant={atual ? idDoItem(atual.id) : undefined}
          onKeyDown={teclado}
        >
          {itens.map((item) => (
            <li
              key={item.id}
              id={idDoItem(item.id)}
              className="ig-opcao"
              role="option"
              aria-selected={item.id === atual?.id}
              aria-disabled={item.desativado || undefined}
              onClick={() => !item.desativado && irPara(item)}
            >
              {item.inicio}
              <span className="ig-opcao-textos">
                <span className="ig-corte">{item.titulo}</span>
                {item.sub && <span className="ig-opcao-sub ig-corte">{item.sub}</span>}
              </span>
              {item.fim && <span className="ig-opcao-fim">{item.fim}</span>}
            </li>
          ))}
        </ul>
      </div>
      <div className="ig-detalhe" role="region" aria-label={atual ? `${rotulo}: ${atual.titulo}` : rotulo}>
        {children}
      </div>
    </div>
  );
}
