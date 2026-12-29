import { useEffect } from "react";
import { getCurrentWindow, UserAttentionType } from "@tauri-apps/api/window";
import { naJanelaPrincipal, noTauri } from "../janelas";
import { BotaoIcone, Icone } from "../ui";
import { fecharAviso, useQuadros } from "./loja";
import "./quadros.css";

/** Os avisos que as automações mandam para a tela, por cima de qualquer coisa que esteja aberta. */
export function AvisosDasAutomacoes() {
  const { avisos } = useQuadros();
  const ultimo = avisos[avisos.length - 1]?.id;
  useEffect(() => {
    // Com o IGNIS atrás de outra janela, o ícone dele pisca na barra do sistema.
    if (ultimo && !document.hasFocus() && naJanelaPrincipal && noTauri) getCurrentWindow().requestUserAttention(UserAttentionType.Informational).catch(() => {});
  }, [ultimo]);
  if (!avisos.length) return null;
  return (
    <div className="q-avisos" role="status">
      {avisos.map((a) => (
        <section key={a.id} className="q-aviso">
          <Icone nome="sino" />
          <div className="q-aviso-textos">
            <strong>{a.titulo}</strong>
            <p data-rola>{a.texto}</p>
          </div>
          <BotaoIcone tamanho="p" rotulo="Fechar" icone={<Icone nome="fechar" />} onClick={() => void fecharAviso(a.id)} />
        </section>
      ))}
    </div>
  );
}
