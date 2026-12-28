import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getVersion } from "@tauri-apps/api/app";
import { IcarusMark } from "./Brand";
import { DesignIcon } from "./DesignIcon";
import { Botao } from "./ui";
import "./Logo.css";

export type InfoDoProjeto = {
  projeto: { pasta: string; branch: string | null; repositorios: number } | null;
  recarregando: boolean;
  onRecarregar: () => void;
};

/** Logo com o cartão de informações, que aparece ao passar o mouse, clicar ou focar. */
export function Logo({ projeto, recarregando, onRecarregar, noDisco, aoLado }: InfoDoProjeto & { noDisco?: boolean; aoLado?: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [versao, setVersao] = useState("");
  const espera = useRef<number | undefined>(undefined);
  const caixa = useRef<HTMLDivElement>(null);
  const cartao = useRef<HTMLDivElement>(null);
  const [lugar, setLugar] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!aberto) return;
    const medir = () => {
      const r = caixa.current!.getBoundingClientRect();
      setLugar(aoLado ? { left: r.right + 8, top: r.top } : { left: (r.left + r.right) / 2, top: r.bottom + 8 });
    };
    // O texto selecionado mantém o cartão aberto; um clique fora fecha.
    const fora = (e: PointerEvent) => {
      const alvo = e.target as Node;
      if (!caixa.current?.contains(alvo) && !cartao.current?.contains(alvo)) setAberto(false);
    };
    medir();
    window.addEventListener("resize", medir);
    window.addEventListener("pointerdown", fora, true);
    return () => {
      window.removeEventListener("resize", medir);
      window.removeEventListener("pointerdown", fora, true);
    };
  }, [aberto, aoLado]);

  const selecionando = () => {
    const s = window.getSelection();
    return !!s && !s.isCollapsed && !!cartao.current?.contains(s.anchorNode);
  };

  useEffect(() => {
    if ("__TAURI_INTERNALS__" in window) getVersion().then(setVersao).catch(() => {});
    return () => window.clearTimeout(espera.current);
  }, []);

  // A pequena espera na saída dá tempo de levar o mouse do logo até o cartão.
  const mudar = (abrir: boolean, ms: number) => {
    window.clearTimeout(espera.current);
    espera.current = window.setTimeout(() => setAberto(abrir), ms);
  };

  return (
    <div
      ref={caixa}
      className="topo-logo-caixa"
      onPointerEnter={() => mudar(true, 150)}
      onPointerLeave={(e) => !e.buttons && !selecionando() && mudar(false, 250)}
      onBlur={(e) => {
        const vai = e.relatedTarget as Node | null;
        if (vai && !caixa.current?.contains(vai) && !cartao.current?.contains(vai)) mudar(false, 0);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !aberto) return;
        e.stopPropagation();
        mudar(false, 0);
      }}
    >
      <button type="button" className={noDisco ? "topo-logo no-disco" : "topo-logo"} aria-label="Sobre o Icarus" aria-expanded={aberto} onClick={() => mudar(true, 0)}>
        <IcarusMark size={22} />
      </button>
      {/* Fora da faixa do topo: ali, arrastar move a janela em vez de selecionar o texto. */}
      {aberto &&
        createPortal(
        <div ref={cartao} className={aoLado ? "topo-cartao ao-lado" : "topo-cartao"} style={lugar} tabIndex={-1} role="group" aria-label="Informações do Icarus">
          <strong className="topo-nome">Icarus {versao}</strong>
          <span className="topo-dado">Gerado em {new Date(__GERADO_EM__).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
          {projeto && (
            <dl className="topo-dados">
              <dt>Pasta</dt>
              <dd>{projeto.pasta}</dd>
              {projeto.branch && (
                <>
                  <dt>Branch</dt>
                  <dd>{projeto.branch}</dd>
                </>
              )}
              {projeto.repositorios > 1 && (
                <>
                  <dt>Repositórios</dt>
                  <dd>{projeto.repositorios}</dd>
                </>
              )}
            </dl>
          )}
          {projeto && (
            <Botao bloco icone={<DesignIcon name="atualizar" size={14} />} desativado={recarregando} onClick={onRecarregar}>
              {recarregando ? "Recarregando…" : "Recarregar nesta pasta"}
            </Botao>
          )}
        </div>,
        document.body,
        )}
    </div>
  );
}
