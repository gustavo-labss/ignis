import type { ReactNode } from "react";
import { Icone, type NomeDeIcone } from "./Icone";
import { Losango } from "./Losango";
import "./ignis.css";

type Props = {
  /** vazio: ainda não há nada. carregando: está buscando. erro: deu errado. */
  variante?: "vazio" | "carregando" | "erro";
  titulo: string;
  /** Uma ou duas linhas dizendo o que fazer. */
  texto?: string;
  /** Ícone de cima. Em "carregando" ele dá lugar ao losango (ou à barra, quando há progresso). */
  icone?: NomeDeIcone;
  /** Botões embaixo: tentar de novo, criar o primeiro item. */
  acoes?: ReactNode;
  /** De 0 a 1, quando o progresso é conhecido. Sem isto, a barra só anda. */
  progresso?: number;
  className?: string;
};

/**
 * Estado da tela: lista vazia, carregando ou erro. Uma só forma para as três telas, para
 * que todas digam o que aconteceu e o que fazer em seguida.
 *
 * O leitor de tela recebe o aviso sozinho: "carregando" é um status educado, "erro" é alerta.
 */
export function EstadoDaTela({ variante = "vazio", titulo, texto, icone, acoes, progresso, className }: Props) {
  const carregando = variante === "carregando";
  const medido = typeof progresso === "number";
  const classes = ["ig-estado", `ig-estado-${variante}`, className].filter(Boolean).join(" ");
  return (
    <div className={classes} role={variante === "erro" ? "alert" : "status"} aria-live={variante === "erro" ? "assertive" : "polite"}>
      {carregando && medido ? (
        <div className="ig-trilho" role="progressbar" aria-valuenow={Math.round(progresso * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="ig-trilho-parte" data-medido="sim" style={{ width: `${Math.round(progresso * 100)}%` }} />
        </div>
      ) : carregando ? (
        // Sem saber quanto falta, quem espera é o losango: a mesma figura do resto do IGNIS.
        // Sem texto: o título logo abaixo já diz o que está carregando, e a caixa toda é um aviso falado.
        <Losango estado="trabalhando" tamanho={48} rotulo="" />
      ) : (
        icone && (
          <span className="ig-estado-icone">
            <Icone nome={icone} />
          </span>
        )
      )}
      <p className="ig-estado-titulo">{titulo}</p>
      {texto && <p className="ig-estado-texto">{texto}</p>}
      {acoes && <div className="ig-estado-acoes">{acoes}</div>}
    </div>
  );
}
