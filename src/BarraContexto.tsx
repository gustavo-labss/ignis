import { usePreferencias } from "./preferencias";
import { Dica } from "./ui";
import type { Contexto } from "./useContextos";
import "./BarraContexto.css";

const milhares = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000} milhão` : `${Math.round(n / 1000)} mil`);

/** Barra que enche com o contexto da conversa. A marca mostra onde ela é compactada sozinha. */
export function BarraContexto({ usado, janela, compactando }: Contexto) {
  const { compactar, compactarEm: limite } = usePreferencias();
  const valor = usado ?? 0;
  const nivel = valor >= limite ? "cheio" : valor >= limite - 15 ? "perto" : "";
  const linhas = [
    usado === null ? "Contexto: aparece depois da próxima resposta" : `Contexto: ${Math.round(valor)}%${janela ? ` de ${milhares(janela)} tokens` : ""}`,
    compactando ? "Compactando a conversa…" : compactar ? `Compacta sozinho em ${limite}%, quando o Claude parar` : "Compactação automática desligada",
  ];
  return (
    <Dica texto={linhas.join("\n")} focavel>
      <span className={`contexto ${nivel}${compactando ? " compactando" : ""}`} role="meter" aria-label="Contexto usado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(valor)}>
        <span className="contexto-trilho">
          <span className="contexto-cheio" style={{ width: `${valor}%` }} />
          {compactar && <span className="contexto-marca" style={{ left: `${limite}%` }} />}
        </span>
        <span className="contexto-numero">{compactando ? "compactando" : usado === null ? "–" : `${Math.round(valor)}%`}</span>
      </span>
    </Dica>
  );
}
