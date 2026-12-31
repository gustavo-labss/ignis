// O rosto de um bot na tela: o losango, com a expressão do que está acontecendo agora.
import { useEffect, useState } from "react";
import { FELIZ_MS, estadoDoBot, textoDoEstado, type EstadoDoLosango } from "./rosto";
import { inativo, type Bot } from "./robos";
import { Losango } from "./ui";

/** O que está acontecendo com o bot agora. Um lugar só: o rosto e os pontinhos leem daqui. */
export function estadoAgora(bot: Bot, rodando?: { esperando?: string }): EstadoDoLosango {
  const ultima = bot.historico[0];
  return estadoDoBot({ rodando, inativo: !!inativo(bot), pausada: bot.estado.pausada, novos: bot.estado.novos, pergunta: "pergunta" in bot.estado && !!bot.estado.pergunta, ultima }, Date.now());
}

/**
 * `rotulo`: vazio esconde o texto do leitor de tela, para onde o botão em volta já diz o estado
 * (ou onde o losango é só enfeite). Sem passar nada, o texto sai do estado.
 */
export function RostoDoBot({ bot, rodando, tamanho, rotulo }: { bot: Bot; rodando?: { esperando?: string }; tamanho: number; rotulo?: string }) {
  const [, acordar] = useState(0);
  const ultima = bot.historico[0];
  const estado = estadoAgora(bot, rodando);
  const fim = ultima ? ultima.em + ultima.ms : 0;

  // A comemoração acaba sozinha: redesenha na hora em que ela vence.
  useEffect(() => {
    const falta = fim + FELIZ_MS - Date.now();
    if (estado !== "feliz" || falta <= 0) return;
    const t = window.setTimeout(() => acordar((n) => n + 1), falta + 50);
    return () => window.clearTimeout(t);
  }, [estado, fim]);

  // Rodando e esperando outro bot: parado aqui é "aguardando a equipe", não "disponível".
  return <Losango estado={estado} tamanho={tamanho} rotulo={rotulo ?? textoDoEstado(estado, rodando?.esperando ? "equipe" : "bot")} />;
}
