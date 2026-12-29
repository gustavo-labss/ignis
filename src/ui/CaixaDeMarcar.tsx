import { useEffect, useId, useRef, type ComponentPropsWithRef } from "react";
import "./ignis.css";

type Comum = Omit<ComponentPropsWithRef<"input">, "type" | "children"> & {
  /** O que a opção faz. Fica visível, a menos que `rotuloOculto`. */
  rotulo: string;
  rotuloOculto?: boolean;
  /** Linha menor embaixo do rótulo. */
  descricao?: string;
};

/**
 * Caixa de marcar. Por baixo é um <input type="checkbox"> de verdade: espaço marca, Tab
 * chega nele e o leitor de tela anuncia o estado. O desenho é só a casca.
 *
 * `meio` deixa a caixa no estado "parte marcada" (pasta com alguns arquivos escolhidos).
 */
export function CaixaDeMarcar({ rotulo, rotuloOculto, descricao, meio, className, id, ...resto }: Comum & { meio?: boolean }) {
  const gerado = useId();
  const meuId = id ?? gerado;
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (campo.current) campo.current.indeterminate = !!meio;
  }, [meio]);
  return (
    <label htmlFor={meuId} className={className ? `ig-marcar ${className}` : "ig-marcar"}>
      <input
        {...resto}
        ref={campo}
        id={meuId}
        type="checkbox"
        aria-describedby={descricao ? `${meuId}-descricao` : resto["aria-describedby"]}
      />
      <span className="ig-marcar-caixa" aria-hidden="true">
        <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
          <path className="ig-marcar-sinal" d="M20 6 9 17l-5-5" />
          <path className="ig-marcar-sinal ig-marcar-meio" d="M6 12h12" />
        </svg>
      </span>
      <span className={rotuloOculto ? "ig-so-leitor" : "ig-marcar-textos"}>
        {rotulo}
        {descricao && (
          <span id={`${meuId}-descricao`} className="ig-marcar-descricao">
            {descricao}
          </span>
        )}
      </span>
    </label>
  );
}

/**
 * Liga/desliga. É a mesma caixa de marcar por baixo, com role="switch": o leitor de tela diz
 * "ligado" ou "desligado" em vez de "marcado". Use para o que vale na hora (ligar um painel);
 * para escolher itens de uma lista, use a caixa de marcar.
 */
export function Liga({ rotulo, rotuloOculto, descricao, className, id, ...resto }: Comum) {
  const gerado = useId();
  const meuId = id ?? gerado;
  return (
    <label htmlFor={meuId} className={className ? `ig-marcar ${className}` : "ig-marcar"}>
      <input
        {...resto}
        id={meuId}
        type="checkbox"
        role="switch"
        aria-describedby={descricao ? `${meuId}-descricao` : resto["aria-describedby"]}
      />
      <span className="ig-liga-trilho" aria-hidden="true">
        <span className="ig-liga-bolinha" />
      </span>
      <span className={rotuloOculto ? "ig-so-leitor" : "ig-marcar-textos"}>
        {rotulo}
        {descricao && (
          <span id={`${meuId}-descricao`} className="ig-marcar-descricao">
            {descricao}
          </span>
        )}
      </span>
    </label>
  );
}
