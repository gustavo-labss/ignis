import { useEffect } from "react";
import { useSincronia } from "./sincronia";
import { tempoRelativo } from "./tempo";
import { avisoDaBarra } from "./textosDoEnvio";
import { Botao, BotaoIcone, Dica, Icone } from "./ui";
import "./Conta.css";

/** Nuvem na barra de baixo: mostra se está tudo guardado e abre a conta. */
export function Nuvem({ onAbrir, onStatus }: { onAbrir: () => void; onStatus: (msg: string) => void }) {
  const { info, fase, mensagem, ultima, avisos, pergunta, fora, faltaEnviar } = useSincronia();
  // O que ficou em duas versões precisa ser visto mesmo por quem não abre a conta.
  useEffect(() => {
    if (avisos.length) onStatus(avisos.length === 1 ? avisos[0] : `${avisos.length} avisos da sincronização. Clique na nuvem para ver.`);
  }, [avisos, onStatus]);
  if (!info?.nuvem) return null;
  // Telas 3 e 5: enquanto o problema existir, o aviso fica escrito aqui, e não no status, que some.
  const aviso = avisoDaBarra({ temConta: !!info.conta, pergunta: !!pergunta, fase, mensagem, faltaEnviar, fora });
  const dica = !info.conta
    ? "Sem conta: suas coisas ficam só neste computador"
    : aviso
      ? `${aviso} Clique para ver.`
      : fase === "sincronizando"
        ? "Sincronizando…"
        : ultima
          ? `Sincronizado ${tempoRelativo(new Date(ultima).toISOString())}`
          : info.conta.email;
  const estado = pergunta ? "erro" : fase;
  return (
    <>
      {aviso && (
        <Dica texto={`${aviso} Clique para ver.`}>
          <Botao className="nuvem-aviso" tamanho="p" variante="fantasma" onClick={onAbrir}>
            <span className="ui-corte">{aviso}</span>
          </Botao>
        </Dica>
      )}
      <BotaoIcone
        className={`nuvem nuvem-${info.conta ? estado : "sem-conta"}`}
        rotulo="Conta e sincronização"
        dica={dica}
        tamanho="p"
        icone={<Icone nome={info.conta && estado !== "erro" ? "nuvem" : "nuvem-fora"} />}
        onClick={onAbrir}
      />
    </>
  );
}
