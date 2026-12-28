import { useEffect, useState } from "react";
import { abrirNavegador, equipeDe, useBots, verNavegador, type Bot, type Tela } from "./robos";
import { DesignIcon } from "./DesignIcon";
import { Botao, BotaoIcone } from "./ui";
import "./NavegadorDoBot.css";

const INTERVALO = 1500;

type Vista = Tela & { id: string; nome: string };
type Props = { bot: Bot; onFechar: () => void; onStatus: (m: string) => void };

/** O que o bot está vendo no navegador, ao vivo. Num coordenador, também o de quem ele chamou. */
export function NavegadorDoBot({ bot, onFechar, onStatus }: Props) {
  const { rodando } = useBots();
  const olhados = [bot, ...(bot.config.coordena ? equipeDe(bot).filter((b) => rodando[b.id]) : [])];
  const chave = olhados.map((b) => b.id).join("|");
  const [vistas, setVistas] = useState<Vista[]>([]);

  useEffect(() => {
    let vivo = true;
    let espera: number | undefined;
    const olhar = async () => {
      const telas = await Promise.all(
        olhados.map(async (b) => {
          const tela = await verNavegador(b.id).catch(() => null);
          return tela && { ...tela, id: b.id, nome: b.config.nome };
        }),
      );
      if (!vivo) return;
      setVistas(telas.filter((t) => t !== null));
      // A próxima só depois desta: um Chrome lento não acumula pedidos.
      espera = window.setTimeout(olhar, INTERVALO);
    };
    void olhar();
    return () => {
      vivo = false;
      window.clearTimeout(espera);
    };
  }, [chave]);

  const abrir = (id: string) => abrirNavegador(id).catch((e) => onStatus(String(e)));
  return (
    <aside className="navegador" aria-label="Navegador">
      <header>
        <DesignIcon name="navegador" size={14} />
        <b>Navegador</b>
        <span className="espaco" />
        <BotaoIcone rotulo="Fechar o painel" tamanho="p" icone={<DesignIcon name="fechar" size={14} />} onClick={onFechar} />
      </header>
      {vistas.map((v) => (
        <button key={v.id} type="button" className="navegador-tela" aria-label={`Abrir o navegador de ${v.nome}`} onClick={() => void abrir(v.id)}>
          <span className="navegador-imagem">
            <img src={`data:image/jpeg;base64,${v.imagem}`} alt="" />
            <span className="navegador-abrir">
              <DesignIcon name="abrir-externo" size={14} /> Abrir
            </span>
          </span>
          <span className="ui-corte">{v.titulo || v.url}</span>
          {olhados.length > 1 && <span className="ui-corte navegador-dono">{v.nome}</span>}
        </button>
      ))}
      {!vistas.length && (
        <div className="navegador-vazio">
          <p>{rodando[bot.id] ? "Ele ainda não abriu nenhum site." : "Nenhum site aberto. Quando ele usar o Chrome, aparece aqui."}</p>
          {!rodando[bot.id] && (
            <Botao tamanho="p" onClick={() => void abrir(bot.id)}>
              Entrar nos sites
            </Botao>
          )}
        </div>
      )}
    </aside>
  );
}
