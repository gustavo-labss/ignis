import { useId, type ComponentPropsWithRef, type ReactNode } from "react";
import { Icone } from "./Icone";
import "./ignis.css";

export type OpcaoDoSeletor = { valor: string; rotulo: string; desativada?: boolean };

type Props = Omit<ComponentPropsWithRef<"select">, "children"> & {
  /** Nome do campo. Fica visível, a menos que `rotuloOculto`. */
  rotulo: string;
  rotuloOculto?: boolean;
  opcoes: OpcaoDoSeletor[];
  ajuda?: string;
  erro?: string;
  /** Conteúdo extra à direita do rótulo (um link de ajuda, por exemplo). */
  aoLadoDoRotulo?: ReactNode;
};

/**
 * Escolha de uma opção. Por baixo é um <select> do sistema, então teclado, busca por letra e
 * leitor de tela já funcionam; só a casca é do tema. Para escolher entre duas ou três opções
 * sempre visíveis, use o menu segmentado.
 */
export function Seletor({ rotulo, rotuloOculto, opcoes, ajuda, erro, aoLadoDoRotulo, className, id, ...resto }: Props) {
  const gerado = useId();
  const meuId = id ?? gerado;
  const nota = erro ?? ajuda;
  return (
    <div className={className ? `ig-campo-caixa ${className}` : "ig-campo-caixa"}>
      <label htmlFor={meuId} className={rotuloOculto ? "ig-so-leitor" : "ig-rotulo"}>
        {rotulo}
        {aoLadoDoRotulo}
      </label>
      <span className="ig-seletor-caixa">
        <select
          {...resto}
          id={meuId}
          className="ig-seletor"
          aria-invalid={erro ? true : undefined}
          aria-describedby={nota ? `${meuId}-nota` : undefined}
        >
          {opcoes.map((o) => (
            <option key={o.valor} value={o.valor} disabled={o.desativada}>
              {o.rotulo}
            </option>
          ))}
        </select>
        <span className="ig-seletor-seta">
          <Icone nome="seta-baixo-simples" tamanho={14} />
        </span>
      </span>
      {nota && (
        <p id={`${meuId}-nota`} className={erro ? "ig-nota ig-nota-erro" : "ig-nota"}>
          {nota}
        </p>
      )}
    </div>
  );
}
