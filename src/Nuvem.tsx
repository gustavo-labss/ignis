import { useSincronia } from "./sincronia";
import { tempoRelativo } from "./tempo";
import { avisoDaBarra, nuvemDaBarra } from "./textosDoEnvio";
import { Botao, BotaoIcone, Dica, Icone } from "./ui";
import "./Conta.css";

/** Nuvem na barra de baixo: mostra se está tudo guardado e abre a conta. */
export function Nuvem({ onAbrir }: { onAbrir: () => void }) {
  const { info, fase, mensagem, ultima, avisos, pergunta, fora, faltaEnviar } = useSincronia();
  if (!info?.nuvem) return null;
  // Telas 3 e 5: enquanto o problema existir, o aviso fica escrito aqui, e não no status, que some.
  const aviso = avisoDaBarra({ temConta: !!info.conta, pergunta: !!pergunta, fase, mensagem, faltaEnviar, fora, avisos: avisos.length });
  // Na dica cabe o motivo inteiro; na barra, só o começo dele.
  const inteiro = fase === "erro" ? mensagem : avisos.length === 1 ? avisos[0] : aviso;
  const dica = !info.conta
    ? "Sem conta: suas coisas ficam só neste computador"
    : aviso
      ? `${inteiro} Clique para ver o que fazer.`
      : fase === "sincronizando"
        ? "Sincronizando…"
        : ultima
          ? `Sincronizado ${tempoRelativo(new Date(ultima).toISOString())}`
          : info.conta.email;
  const { estado, icone } = nuvemDaBarra({ temConta: !!info.conta, pergunta: !!pergunta, fase, avisos: avisos.length });
  return (
    <>
      {aviso && (
        <Dica texto={`${inteiro} Clique para ver o que fazer.`}>
          <Botao className={`nuvem-aviso nuvem-aviso-${fase === "erro" ? "erro" : "atencao"}`} tamanho="p" variante="fantasma" onClick={onAbrir}>
            <span className="ui-corte">{aviso}</span>
          </Botao>
        </Dica>
      )}
      <BotaoIcone
        className={`nuvem nuvem-${estado}`}
        rotulo="Conta e sincronização"
        dica={dica}
        tamanho="p"
        icone={<Icone nome={icone} />}
        onClick={onAbrir}
      />
    </>
  );
}
