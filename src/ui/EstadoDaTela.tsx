import type { ReactNode } from "react";
import { Icone, type NomeDeIcone } from "./Icone";
import "./ignis.css";

type Props = {
  /** vazio: ainda não há nada. carregando: está buscando. erro: deu errado. */
  variante?: "vazio" | "carregando" | "erro";
  titulo: string;
  /** Uma ou duas linhas dizendo o que fazer. */
  texto?: string;
  /** Ícone de cima. Em "carregando" ele dá lugar à barra. */
  icone?: NomeDeIcone;
  /** Botões embaixo: tentar de novo, criar o primeiro item. */
  acoes?: ReactNode;
  /** De 0 a 1, quando o progresso é conhecido. Sem isto, a barra só anda. */
  progresso?: number;
  /** Numa tela cheia de carregamento, passe "ig-horizonte" para o fundo com o horizonte. */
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
      {carregando ? (
        <div className="ig-trilho" role={medido ? "progressbar" : undefined} aria-valuenow={medido ? Math.round(progresso * 100) : undefined} aria-valuemin={medido ? 0 : undefined} aria-valuemax={medido ? 100 : undefined}>
          <div className="ig-trilho-parte" data-medido={medido ? "sim" : "nao"} style={medido ? { width: `${Math.round(progresso * 100)}%` } : undefined} />
        </div>
      ) : (
        icone && (
          <span className="ig-estado-icone">
            <Icone nome={icone} tamanho={28} />
          </span>
        )
      )}
      <p className="ig-estado-titulo">{titulo}</p>
      {texto && <p className="ig-estado-texto">{texto}</p>}
      {acoes && <div className="ig-estado-acoes">{acoes}</div>}
    </div>
  );
}
