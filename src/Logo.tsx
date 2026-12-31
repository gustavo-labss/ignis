import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { getVersion } from "@tauri-apps/api/app";
import { JanelaDeRelato } from "./RelatarErro";
import { errosRecentes } from "./relatoErro";
import { Botao, Icone, Losango } from "./ui";
import { superficieDe, type Superficie } from "./corDoFundo";
import { useThemeState } from "./themes";
import "./Logo.css";

/**
 * Em que superfície o elemento está, medida na cor que o fundo tem de verdade. Mede depois de
 * pintar e de novo a cada troca de tema, que é quando o applyTheme reescreve as cores na raiz.
 * Pela cor, e não pelo nome do tema: assim a peça aparece também nos temas claros e nos que o
 * usuário criou, que o aplicativo não tem como conhecer.
 */
function useFundoDoElemento(ref: RefObject<HTMLElement | null>): Superficie {
  const tema = useThemeState();
  const [fundo, setFundo] = useState<Superficie>("escuro");
  useLayoutEffect(() => {
    if (ref.current) setFundo(superficieDe(ref.current));
  }, [ref, tema]);
  return fundo;
}

export type InfoDoProjeto = {
  projeto: { pasta: string; branch: string | null; repositorios: number } | null;
  recarregando: boolean;
  onRecarregar: () => void;
};

/** Logo no meio do rodapé, com o cartão de informações, que abre para cima ao passar o mouse, clicar ou focar. */
export function Logo({ projeto, recarregando, onRecarregar }: InfoDoProjeto) {
  const [aberto, setAberto] = useState(false);
  const [versao, setVersao] = useState("");
  /** null com a janela da issue fechada; aberta, os erros do momento do clique. */
  const [erro, setErro] = useState<string | null>(null);
  const ultimoErro = useRef("");
  const espera = useRef<number | undefined>(undefined);
  const caixa = useRef<HTMLDivElement>(null);
  const cartao = useRef<HTMLDivElement>(null);
  const [lugar, setLugar] = useState({ left: 0, bottom: 0 });
  /** O contorno da peça segue a cor que o rodapé tem de verdade, em qualquer tema. */
  const fundo = useFundoDoElemento(caixa);

  useLayoutEffect(() => {
    if (!aberto) return;
    const medir = () => {
      const r = caixa.current!.getBoundingClientRect();
      setLugar({ left: (r.left + r.right) / 2, bottom: window.innerHeight - r.top + 8 });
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
  }, [aberto]);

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
    <>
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
        <button type="button" className="topo-logo" aria-label="Sobre o IGNIS" aria-expanded={aberto} onClick={() => mudar(true, 0)}>
          {/* A marca é sempre a 6A, escolha o usuário o que escolher para os bots: logo é logo.
              Aqui a peça não é o estado de ninguém — fica num dos estados calmos, porque girando
              pareceria que o IGNIS está trabalhando. Sem texto. */}
          <Losango peca="6A" estado="esperando" tamanho={22} fundo={fundo} rotulo="" />
        </button>
        {/* Fora do rodapé, que corta o que passa da altura dele. */}
        {aberto &&
          createPortal(
          <div ref={cartao} className="topo-cartao" style={lugar} tabIndex={-1} role="group" aria-label="Informações do IGNIS">
            <strong className="topo-nome">IGNIS {versao}</strong>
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
            <Botao bloco icone={<Icone nome="atualizar" />} desativado={recarregando} onClick={onRecarregar}>
              {recarregando ? "Recarregando…" : "Recarregar nesta pasta"}
            </Botao>
          )}
          <Botao
            bloco
            onClick={() => {
              ultimoErro.current = errosRecentes();
              setErro(ultimoErro.current);
              mudar(false, 0);
            }}
          >
            Relatar um erro
          </Botao>
        </div>,
        document.body,
        )}
    </div>
    {/* Fora da caixa do logo: o cartão fecha e a janela fica. */}
    <JanelaDeRelato aberta={erro !== null} erro={ultimoErro.current} onFechar={() => setErro(null)} />
    </>
  );
}
