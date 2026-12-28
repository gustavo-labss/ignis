import { useEffect } from "react";
import { DesignIcon } from "./DesignIcon";
import { useSincronia } from "./sincronia";
import { tempoRelativo } from "./gitGrafo";
import { BotaoIcone } from "./ui";
import "./Conta.css";

/** Nuvem na barra de baixo: mostra se está tudo guardado e abre a conta. */
export function Nuvem({ onAbrir, onStatus }: { onAbrir: () => void; onStatus: (msg: string) => void }) {
  const { info, fase, mensagem, ultima, avisos } = useSincronia();
  // O que ficou em duas versões precisa ser visto mesmo por quem não abre a conta.
  useEffect(() => {
    if (avisos.length) onStatus(avisos.length === 1 ? avisos[0] : `${avisos.length} avisos da sincronização. Clique na nuvem para ver.`);
  }, [avisos, onStatus]);
  if (!info?.nuvem) return null;
  const dica = !info.conta
    ? "Sem conta: suas coisas ficam só neste computador"
    : fase === "sincronizando"
      ? "Sincronizando…"
      : fase === "erro"
        ? mensagem
        : ultima
          ? `Sincronizado ${tempoRelativo(new Date(ultima).toISOString())}`
          : info.conta.email;
  return (
    <BotaoIcone
      className={`nuvem nuvem-${info.conta ? fase : "sem-conta"}`}
      rotulo="Conta e sincronização"
      dica={dica}
      tamanho="p"
      icone={<DesignIcon name={info.conta && fase !== "erro" ? "nuvem" : "nuvem-fora"} size={14} />}
      onClick={onAbrir}
    />
  );
}
