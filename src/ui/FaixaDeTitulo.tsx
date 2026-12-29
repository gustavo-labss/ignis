import { useId, type ReactNode } from "react";
import "./ignis.css";

type Props = {
  titulo: string;
  /** Segunda linha, menor: caminho, branch, contagem. */
  sub?: string;
  /** Ícone ou marca à esquerda. */
  inicio?: ReactNode;
  /** Botões à direita. Não são cortados. */
  acoes?: ReactNode;
  /** Nível do título na página. 2 é o normal dentro de uma coluna. */
  nivel?: 1 | 2 | 3;
  className?: string;
};

/**
 * Faixa de título de uma coluna, painel ou janela: linha fina embaixo, título à esquerda e
 * botões à direita. Sem relevo. O título é um cabeçalho de verdade, então o leitor de tela
 * consegue pular de seção em seção.
 */
export function FaixaDeTitulo({ titulo, sub, inicio, acoes, nivel = 2, className }: Props) {
  const id = useId();
  const Titulo = `h${nivel}` as const;
  return (
    <header className={className ? `ig-faixa ${className}` : "ig-faixa"} aria-labelledby={id}>
      {inicio && (
        <span className="ig-faixa-inicio" aria-hidden="true">
          {inicio}
        </span>
      )}
      <span className="ig-faixa-textos">
        <Titulo id={id} className="ig-faixa-titulo ig-corte">
          {titulo}
        </Titulo>
        {sub && <p className="ig-faixa-sub ig-corte">{sub}</p>}
      </span>
      {acoes && <span className="ig-faixa-acoes">{acoes}</span>}
    </header>
  );
}
