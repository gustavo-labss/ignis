import { useId, type ReactNode } from "react";
import "./ignis.css";

type Props = {
  titulo: string;
  /** Uma linha de explicação, abaixo do título. */
  descricao?: string;
  /** Botão ou link à direita, na mesma linha do título. */
  acao?: ReactNode;
  /** Nível do cabeçalho na página. */
  nivel?: 2 | 3 | 4;
  /** Versão miúda: maiúsculas pequenas, para separar blocos dentro de um painel. */
  miuda?: boolean;
  /** Conteúdo da seção. Com ele, sai uma <section> com nome; sem ele, só o cabeçalho. */
  children?: ReactNode;
  className?: string;
};

/** Título de seção: o mesmo cabeçalho em toda tela de ajustes, painel e diálogo. */
export function TituloDeSecao({ titulo, descricao, acao, nivel = 3, miuda, children, className }: Props) {
  const id = useId();
  const Titulo = `h${nivel}` as const;
  const cabecalho = (
    <div className={className && !children ? `ig-secao ${className}` : "ig-secao"}>
      <div className="ig-secao-textos">
        <Titulo id={id} className={miuda ? "ig-secao-titulo ig-secao-miuda" : "ig-secao-titulo"}>
          {titulo}
        </Titulo>
        {descricao && <p className="ig-secao-descricao">{descricao}</p>}
      </div>
      {acao && <div className="ig-secao-acao">{acao}</div>}
    </div>
  );
  if (!children) return cabecalho;
  return (
    <section className={className} aria-labelledby={id}>
      {cabecalho}
      <div className="ig-secao-conteudo">{children}</div>
    </section>
  );
}
