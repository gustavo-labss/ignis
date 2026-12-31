// A fila de um bot, logo acima do campo: o que espera a vez, por que está parada e o que dá para fazer.
import { enviarAgora, inativo, tirarMensagem, type Bot } from "./robos";
import { separarAnexos } from "./anexos";
import { LIMITE_DA_CADEIA, MAX_SOLTURAS, TETO_DE_RECADOS, avisoDaFila, blocoDa, desistida, type Item } from "./fila";
import { Botao, BotaoIcone, Icone, TextoCortavel } from "./ui";
import "./FilaNaTela.css";

export function FilaNaTela({ bot, semPasta, onStatus }: { bot: Bot; semPasta?: boolean; onStatus: (msg: string) => void }) {
  const { fila = [], pausada } = bot.estado;
  if (!fila.length) return null;
  const falhou = (e: unknown) => onStatus(`Não mexi na fila: ${e}`);
  return (
    <section className="fila" aria-label="Fila de mensagens">
      <p className="fila-titulo">
        Na fila: {fila.length}
        {pausada && <span> · {avisoDaFila(bot.estado)}</span>}
      </p>
      <ul>
        {fila.map((i) => (
          <Linha
            key={i.id}
            item={i}
            semPasta={semPasta}
            parada={pausada === "parado" || pausada === "plano"}
            onAgora={inativo(bot) ? undefined : () => void enviarAgora(bot.id, i.id).catch(falhou)}
            onTirar={() => void tirarMensagem(bot.id, i.id).catch(falhou)}
          />
        ))}
      </ul>
    </section>
  );
}

function Linha({ item, semPasta, parada, onAgora, onTirar }: { item: Item; semPasta?: boolean; parada: boolean; onAgora?: () => void; onTirar: () => void }) {
  const { texto, caminhos } = separarAnexos(item.texto);
  const imagens = caminhos.length === 1 ? "1 imagem" : `${caminhos.length} imagens`;
  const notas = [
    item.de && `de ${item.de.nome}`,
    item.urgente && item.de && "urgente",
    caminhos.length > 0 && imagens,
    item.retida && (blocoDa(item.cadeia?.n ?? 0) > MAX_SOLTURAS ? `passou de ${TETO_DE_RECADOS} recados entre bots: você decide` : `passou de ${LIMITE_DA_CADEIA} recados: ${parada ? "sai quando a fila voltar" : "sai sozinho"}`),
    item.falhas && (desistida(item) ? `falhou ${item.falhas.total} vezes: você decide` : parada ? "falhou: tento quando a fila voltar" : "falhou: vou tentar de novo"),
  ].filter(Boolean);
  return (
    <li>
      <span className="fila-texto">
        <TextoCortavel texto={texto || imagens} />
        {notas.length > 0 && <span className="fila-notas">{notas.join(" · ")}</span>}
      </span>
      {onAgora && (
        // Sem pasta, a mensagem espera a pasta em vez de virar erro: o botão fica parado e explica.
        <Botao tamanho="p" desativado={semPasta} dica={semPasta ? "Abra uma pasta para enviar" : undefined} onClick={onAgora}>
          Enviar agora
        </Botao>
      )}
      <BotaoIcone rotulo="Tirar" tamanho="p" icone={<Icone nome="fechar" />} onClick={onTirar} />
    </li>
  );
}
