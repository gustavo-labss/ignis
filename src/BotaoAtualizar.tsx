import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import { textoDeAtualizar, trabalhando } from "./aoFechar";
import { Botao } from "./ui";

const INTERVALO_MS = 30 * 60 * 1000;

/** Aparece na barra de baixo quando há uma versão mais nova na main. */
export function BotaoAtualizar({ antes, onStatus }: { antes: () => Promise<boolean>; onStatus: (msg: string) => void }) {
  const [nova, setNova] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    const ver = () => void invoke<number | null>("atualizacao_ver").then(setNova).catch(() => {});
    ver();
    const timer = window.setInterval(ver, INTERVALO_MS);
    return () => window.clearInterval(timer);
  }, []);

  if (!nova) return null;

  const atualizar = async () => {
    const sim = await ask(textoDeAtualizar(trabalhando()), { title: "IGNIS", kind: "warning" });
    if (!sim) return;
    setOcupado(true);
    try {
      const numero = await invoke<number>("atualizacao_baixar");
      // Só depois de baixar: o que for escrito durante o download também é perguntado.
      if (await antes()) await invoke("atualizacao_instalar", { numero });
    } catch (e) {
      onStatus(`Não atualizei: ${e}`);
    }
    setOcupado(false);
  };

  return (
    <Botao tamanho="p" variante="primario" desativado={ocupado} onClick={atualizar}>
      {ocupado ? "Baixando…" : "Atualizar"}
    </Botao>
  );
}
