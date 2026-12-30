import { useEffect, useRef, useState } from "react";
import { abrirNavegador, equipeDe, fecharNavegador, useBots, verNavegador, type Bot, type Tela } from "./robos";
import { lugarDoMouse, painelAparece } from "./navegadorRegra";
import { Botao, BotaoIcone, Icone, Modal } from "./ui";
import "./NavegadorDoBot.css";

/** Parado, a página quase não muda; trabalhando, é preciso ver o mouse andar. */
const INTERVALO = { parado: 1500, trabalhando: 500 };

type Vista = Tela & { id: string; nome: string };
type Props = {
  bot: Bot;
  /** O que o usuário escolheu: "1" aberto, "0" fechado, null se nunca mexeu. */
  escolha: string | null;
  onVisivel: (visivel: boolean) => void;
  onFechar: () => void;
  onStatus: (m: string) => void;
};

/** A foto da página com o mouse do bot, grande, por cima. */
function Pagina({ vista }: { vista: Tela }) {
  return (
    <span className="navegador-imagem" style={{ aspectRatio: `${vista.largura} / ${vista.altura}` }}>
      <img src={`data:image/jpeg;base64,${vista.imagem}`} alt="" />
      <span className="navegador-mouse" style={lugarDoMouse(vista)}>
        {/* A chave muda a cada clique, e a marca pisca de novo. */}
        {!!vista.mouse?.cliques && <span key={vista.mouse.cliques} className="navegador-clique" />}
        <Icone nome="ponteiro" />
      </span>
    </span>
  );
}

/** O que o bot está vendo no navegador, ao vivo. Num coordenador, também o de quem ele chamou. */
export function NavegadorDoBot({ bot, escolha, onVisivel, onFechar, onStatus }: Props) {
  const { rodando } = useBots();
  const olhados = [bot, ...(bot.config.coordena ? equipeDe(bot).filter((b) => rodando[b.id]) : [])];
  const chave = olhados.map((b) => `${b.id}${rodando[b.id] ? "+" : ""}`).join("|");
  const [vistas, setVistas] = useState<Vista[]>([]);
  const [ampliada, setAmpliada] = useState("");
  /** Página recém-carregada ainda não sabe do mouse: vale onde ele estava. */
  const mouses = useRef(new Map<string, Tela["mouse"]>());

  useEffect(() => {
    let vivo = true;
    let espera: number | undefined;
    const olhar = async () => {
      const telas = await Promise.all(
        olhados.map(async (b) => {
          const tela = await verNavegador(b.id).catch(() => null);
          if (!tela) return null;
          const mouse = tela.mouse ?? mouses.current.get(b.id) ?? null;
          mouses.current.set(b.id, mouse);
          return { ...tela, mouse, id: b.id, nome: b.config.nome };
        }),
      );
      if (!vivo) return;
      setVistas(telas.filter((t) => t !== null));
      // A próxima só depois desta: um Chrome lento não acumula pedidos.
      espera = window.setTimeout(olhar, olhados.some((b) => rodando[b.id]) ? INTERVALO.trabalhando : INTERVALO.parado);
    };
    void olhar();
    return () => {
      vivo = false;
      window.clearTimeout(espera);
    };
  }, [chave]);

  const visivel = painelAparece(escolha, vistas.length > 0);
  useEffect(() => onVisivel(visivel), [visivel]);
  if (!visivel) return null;

  const grande = vistas.find((v) => v.id === ampliada);
  const entrar = () => abrirNavegador(bot.id).catch((e) => onStatus(String(e)));
  const fechar = () => fecharNavegador(bot.id).then(() => setVistas([]), (e) => onStatus(String(e)));
  return (
    <aside className="navegador" aria-label="Navegador">
      <header>
        <Icone nome="navegador" />
        <b>Navegador</b>
        <span className="espaco" />
        <BotaoIcone rotulo="Fechar o painel" tamanho="p" icone={<Icone nome="fechar" />} onClick={onFechar} />
      </header>
      {vistas.map((v) => (
        <button key={v.id} type="button" className="navegador-tela" aria-label={`Ampliar o navegador de ${v.nome}`} onClick={() => setAmpliada(v.id)}>
          <Pagina vista={v} />
          <span className="ui-corte">{v.titulo || v.url}</span>
          {olhados.length > 1 && <span className="ui-corte navegador-dono">{v.nome}</span>}
        </button>
      ))}
      {!vistas.length && (
        <div className="navegador-vazio">
          <p>{rodando[bot.id] ? "Ele ainda não abriu nenhum site." : "Nenhum site aberto. Quando ele usar o Chrome, aparece aqui."}</p>
        </div>
      )}
      {!rodando[bot.id] && (
        <div className="navegador-pe">
          {vistas.some((v) => v.id === bot.id) && (
            <Botao tamanho="p" onClick={() => void fechar()}>
              Fechar o navegador
            </Botao>
          )}
          <Botao tamanho="p" onClick={() => void entrar()}>
            Entrar nos sites
          </Botao>
        </div>
      )}
      <Modal aberto={!!grande} titulo={grande ? grande.titulo || grande.url : ""} largura="g" onFechar={() => setAmpliada("")}>
        {grande && <Pagina vista={grande} />}
      </Modal>
    </aside>
  );
}
