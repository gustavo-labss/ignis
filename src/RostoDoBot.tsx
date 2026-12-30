// O rosto de um bot na tela: a forma e a cor dele, com a expressão do que está acontecendo agora.
import { useEffect, useState } from "react";
import { FELIZ_MS, estadoDoBot, rostoDoBot } from "./rosto";
import { inativo, type Bot } from "./robos";
import { Engrenagem } from "./ui";

export function RostoDoBot({ bot, rodando, tamanho }: { bot: Bot; rodando?: { esperando?: string }; tamanho: number }) {
  const [, acordar] = useState(0);
  const ultima = bot.historico[0];
  const estado = estadoDoBot({ rodando, inativo: !!inativo(bot), pausada: bot.estado.pausada, novos: bot.estado.novos, pergunta: "pergunta" in bot.estado && !!bot.estado.pergunta, ultima }, Date.now());
  const fim = ultima ? ultima.em + ultima.ms : 0;

  // A comemoração acaba sozinha: redesenha na hora em que ela vence.
  useEffect(() => {
    const falta = fim + FELIZ_MS - Date.now();
    if (estado !== "feliz" || falta <= 0) return;
    const t = window.setTimeout(() => acordar((n) => n + 1), falta + 50);
    return () => window.clearTimeout(t);
  }, [estado, fim]);

  return <Engrenagem {...rostoDoBot(bot.config)} estado={estado} tamanho={tamanho} />;
}
