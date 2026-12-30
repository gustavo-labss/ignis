import { useEffect } from "react";
import { useSincronia, type Fora } from "./sincronia";
import { tempoRelativo } from "./tempo";
import { BotaoIcone, Icone } from "./ui";
import "./Conta.css";

/** "1 item não foi para a conta", ou o nome quando é só um. */
export const emFalta = (fora: Fora[]) => (fora.length === 1 ? `"${fora[0].nome}" não foi para a conta.` : `${fora.length} itens não foram para a conta.`);

/** Nuvem na barra de baixo: mostra se está tudo guardado e abre a conta. */
export function Nuvem({ onAbrir, onStatus }: { onAbrir: () => void; onStatus: (msg: string) => void }) {
  const { info, fase, mensagem, ultima, avisos, pergunta, fora, faltaEnviar } = useSincronia();
  // O que ficou em duas versões precisa ser visto mesmo por quem não abre a conta.
  useEffect(() => {
    if (avisos.length) onStatus(avisos.length === 1 ? avisos[0] : `${avisos.length} avisos da sincronização. Clique na nuvem para ver.`);
  }, [avisos, onStatus]);
  // Item que não viajou e envio que ficou para depois: o aviso fica enquanto o problema existir.
  useEffect(() => {
    if (fora.length) onStatus(`${emFalta(fora)} Clique na nuvem para ver.`);
  }, [fora, onStatus]);
  if (!info?.nuvem) return null;
  // Falta responder > falta enviar > o estado de sempre.
  const dica = !info.conta
    ? "Sem conta: suas coisas ficam só neste computador"
    : pergunta
      ? "Falta responder antes de enviar"
      : fase === "sincronizando"
        ? faltaEnviar
          ? "Enviando o que ficou da última vez…"
          : "Sincronizando…"
        : fase === "erro"
          ? `Falta enviar: ${mensagem}`
          : ultima
            ? `Sincronizado ${tempoRelativo(new Date(ultima).toISOString())}`
            : info.conta.email;
  const estado = pergunta ? "erro" : fase;
  return (
    <BotaoIcone
      className={`nuvem nuvem-${info.conta ? estado : "sem-conta"}`}
      rotulo="Conta e sincronização"
      dica={dica}
      tamanho="p"
      icone={<Icone nome={info.conta && estado !== "erro" ? "nuvem" : "nuvem-fora"} />}
      onClick={onAbrir}
    />
  );
}
