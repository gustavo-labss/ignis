import { useId, type ReactNode } from "react";
import "./ignis.css";

/** Ids que o controle da direita deve usar para se identificar ao leitor de tela. */
export type IdsDoAjuste = {
  /** Id do título. Use em aria-labelledby quando o controle não tiver rótulo próprio. */
  idTitulo: string;
  /** Id da descrição, quando houver. Use em aria-describedby. */
  idDescricao?: string;
};

export type LinhaDeAjusteProps = {
  titulo: string;
  descricao?: string;
  /** Linha curta em cor de aviso, por exemplo "vale na próxima abertura". */
  aviso?: string;
  /**
   * O controle da direita. Como função, recebe os ids do título e da descrição, para
   * ligar o controle ao texto sem repetir o rótulo na tela.
   */
  children: ReactNode | ((ids: IdsDoAjuste) => ReactNode);
  className?: string;
};

/**
 * Uma linha de preferência: texto à esquerda, controle à direita, risco fino embaixo.
 * Não desenha cor própria; tudo sai das variáveis do tema.
 */
export function LinhaDeAjuste({ titulo, descricao, aviso, children, className }: LinhaDeAjusteProps) {
  const base = useId();
  const idTitulo = `${base}-titulo`;
  const idDescricao = descricao ? `${base}-descricao` : undefined;
  const controle = typeof children === "function" ? children({ idTitulo, idDescricao }) : children;
  return (
    <div className={className ? `ig-ajuste ${className}` : "ig-ajuste"}>
      <div className="ig-ajuste-textos">
        <span className="ig-ajuste-titulo" id={idTitulo}>
          {titulo}
        </span>
        {descricao && (
          <span className="ig-ajuste-descricao" id={idDescricao}>
            {descricao}
          </span>
        )}
        {aviso && <span className="ig-ajuste-aviso">{aviso}</span>}
      </div>
      <div className="ig-ajuste-controle">{controle}</div>
    </div>
  );
}
