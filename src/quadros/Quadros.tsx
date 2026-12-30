import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Botao, BotaoIcone, BotaoNovaJanela, Campo, EstadoDaTela, Icone, MenuDeContexto } from "../ui";
import { BlocoNaTela, BlocoResumido, NOMES, type AcoesDoBloco } from "./Blocos";
import { Ferramentas } from "./Ferramentas";
import { ListaDeQuadros } from "./Lista";
import { alterar, carregarQuadros, criarQuadro, desfazer, excluirQuadro, executarFluxo, ligarAutomacao, marcar, pararFluxo, refazer, restaurarQuadro, useQuadros } from "./loja";
import { useBots } from "../robos";
import { ligar, novoBloco, organizar, PRONTAS, type Bloco, type Camera, type Cor, type Porta, type Pronta, type Quadro, type TipoDeBloco } from "./modelo";
import { DAS_PRONTAS } from "./prontas";
import { Tela, type Comandos, type Ferramenta } from "./Tela";
import { agendados, donoDe, todasNumQuadro } from "./todas";
import "./quadros.css";

const ABERTO = "ignis.quadros.aberto";
/** Quanto tempo escrevendo no mesmo bloco conta como uma mudança só, para desfazer. */
const MESMA_ESCRITA = 1500;
/** Quanto tempo o Desfazer fica à mão depois de excluir. */
const PARA_DESFAZER = 12_000;

type Props = {
  onStatus: (msg: string) => void;
  onAbrirBot: (id: string) => void;
  telaCheia: boolean;
  /** Esconde as colunas dos lados. Ausente quando o quadro está numa delas. */
  onTelaCheia?: () => void;
  onNovaJanela?: () => void;
};
type Menu = { x: number; y: number; onde: { x: number; y: number }; de?: string; porta?: Porta };

/** Quadros: desenhos livres e automações na mesma tela infinita, e a visão de todas as automações. */
export function Quadros({ onStatus, onAbrirBot, telaCheia, onTelaCheia, onNovaJanela }: Props) {
  const { quadros, quebrados, rodando, resultados } = useQuadros();
  const { bots } = useBots();
  const [aberto, setAberto] = useState<string | null>(() => localStorage.getItem(ABERTO));
  const [ferramenta, setFerramenta] = useState<Ferramenta>("escolher");
  const [cor, setCor] = useState<Cor>("tinta");
  const [zoom, setZoom] = useState(1);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [nome, setNome] = useState<string | null>(null);
  const [excluido, setExcluido] = useState<{ id: string; nome: string } | null>(null);
  const comandos = useRef<Comandos | null>(null);
  const escrita = useRef({ bloco: "", em: 0 });

  useEffect(() => void carregarQuadros().catch((e) => onStatus(`Não consegui ler os quadros: ${e}`)), [onStatus]);
  useEffect(() => {
    if (!excluido) return;
    const t = window.setTimeout(() => setExcluido(null), PARA_DESFAZER);
    return () => window.clearTimeout(t);
  }, [excluido]);

  const quadro = quadros?.find((q) => q.id === aberto) ?? null;
  const id = quadro?.id ?? "";
  const automacoes = useMemo(() => quadros?.filter((q) => q.tipo === "automacao") ?? [], [quadros]);
  const todas = useMemo(() => (quadro ? null : todasNumQuadro(automacoes, bots ?? [])), [quadro, automacoes, bots]);
  const abrir = (q: string | null) => {
    localStorage.setItem(ABERTO, q ?? "");
    setAberto(q);
    setFerramenta("escolher");
    setNome(null);
    setMenu(null);
  };
  const criar = (tipo: Quadro["tipo"]) => void criarQuadro(tipo).then(abrir).catch((e) => onStatus(String(e)));

  const acoes = useMemo<AcoesDoBloco>(
    () => ({
      mudar: (b) => {
        const agora = Date.now();
        const passo = escrita.current.bloco !== b.id || agora - escrita.current.em > MESMA_ESCRITA;
        escrita.current = { bloco: b.id, em: agora };
        alterar(id, (q) => ({ ...q, itens: q.itens.map((i) => (i.id === b.id ? b : i)) }), passo);
      },
      executar: (parte) => void executarFluxo(id, parte),
      parar: () => void pararFluxo(id),
      ligar: (sim) => void ligarAutomacao(id, sim).catch((e) => onStatus(String(e))),
    }),
    [id, onStatus],
  );
  const onAlterar = useCallback((f: (q: Quadro) => Quadro, passo?: boolean) => alterar(id, f, passo), [id]);

  const criarPronta = (qual: Pronta) => void criarQuadro("automacao", qual).then(abrir).catch((e) => onStatus(String(e)));

  const porBloco = (tipo: TipoDeBloco, { onde, de, porta }: Menu, qual?: Pronta) => {
    const novo = novoBloco(tipo, Math.round(onde.x), Math.round(onde.y));
    const b = novo.tipo === "pronta" && qual ? { ...novo, qual } : novo;
    alterar(id, (q) => ({ ...q, itens: [...q.itens, b], ligacoes: de && tipo !== "gatilho" ? [...q.ligacoes, ligar(de, porta ?? "", b.id)] : q.ligacoes }));
  };
  const renomear = () => {
    const novo = nome?.trim();
    setNome(null);
    if (novo) alterar(id, (q) => (q.nome === novo ? q : { ...q, nome: novo }), false);
  };
  const excluir = (q: Quadro) =>
    void excluirQuadro(q.id)
      .then(() => {
        abrir(null);
        setExcluido({ id: q.id, nome: q.nome });
      })
      .catch((e) => onStatus(`Não consegui excluir: ${e}`));

  if (!quadros) return null;
  const vazio = !quadro && !todas!.itens.length;
  const execucao = quadro && rodando[quadro.id];

  return (
    <div className="q-modulo">
      {quadro ? (
        <Tela
          quadro={quadro}
          ferramenta={ferramenta}
          onFerramenta={setFerramenta}
          cor={cor}
          comandos={comandos}
          onCamera={(c: Camera) => setZoom(c.z)}
          onAlterar={onAlterar}
          onMarcar={() => marcar(id)}
          onDesfazer={() => desfazer(id)}
          onRefazer={() => refazer(id)}
          onAviso={onStatus}
          rodando={execucao?.blocos}
          bloco={(b: Bloco) => (
            <BlocoNaTela bloco={b} quadro={quadro} resultado={resultados[id]?.[b.id]} rodando={!!execucao?.blocos.includes(b.id)} ocupada={!!execucao} desde={execucao?.desde ?? 0} bots={bots ?? []} acoes={acoes} />
          )}
          onSoltar={(de, porta, onde, tela) => setMenu({ ...tela, onde: { x: onde.x, y: onde.y - 60 }, de, porta })}
          onMenu={(onde, tela) => quadro.tipo === "automacao" && setMenu({ ...tela, onde })}
        />
      ) : (
        <Tela
          quadro={todas!}
          ferramenta="mao"
          onFerramenta={() => {}}
          cor={cor}
          comandos={comandos}
          onCamera={(c: Camera) => setZoom(c.z)}
          rodando={Object.entries(rodando).flatMap(([q, e]) => e.blocos.map((b) => `${q}/${b}`))}
          bloco={(b: Bloco) => {
            const dono = donoDe(b.id);
            const r = "quadro" in dono ? resultados[dono.quadro]?.[dono.bloco] : undefined;
            return <BlocoResumido bloco={b} bots={bots ?? []} resultado={r} rodando={"quadro" in dono && !!rodando[dono.quadro]?.blocos.includes(dono.bloco)} />;
          }}
          leitura={(item) => {
            const dono = donoDe(item);
            if ("bot" in dono) onAbrirBot(dono.bot);
            else abrir(dono.quadro);
          }}
        />
      )}

      {vazio && (
        <div className="q-vazio">
          <EstadoDaTela
            icone="aba-quadros"
            titulo="Nenhuma automação ainda"
            texto="Monte uma ligando blocos: quando roda, qual bot faz e para onde vai o resultado. Ou abra um quadro só para desenhar."
            acoes={
              <>
                <Botao variante="primario" icone={<Icone nome="raio" />} onClick={() => criar("automacao")}>Nova automação</Botao>
                <Botao icone={<Icone nome="lapis" />} onClick={() => criar("desenho")}>Novo desenho</Botao>
              </>
            }
          />
        </div>
      )}

      <div className="q-alto">
        {nome === null ? (
          <ListaDeQuadros quadros={quadros} rodando={Object.keys(rodando)} aberto={quadro?.id ?? null} onAbrir={abrir} onCriar={criar} onCriarPronta={criarPronta} quantas={automacoes.length + agendados(bots ?? []).length} />
        ) : (
          <Campo rotulo="Nome do quadro" rotuloOculto autoFocus value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} onBlur={renomear} onKeyDown={(e) => (e.key === "Enter" ? renomear() : e.key === "Escape" && setNome(null))} />
        )}
        {quadro && nome === null && (
          <div className="q-barra q-barra-solta">
            <BotaoIcone tamanho="p" rotulo="Mudar o nome" icone={<Icone nome="renomear" />} onClick={() => setNome(quadro.nome)} />
            <BotaoIcone tamanho="p" rotulo="Excluir este quadro" icone={<Icone nome="excluir" />} desativado={!!execucao} onClick={() => excluir(quadro)} />
          </div>
        )}
        {excluido && (
          <div className="q-barra q-barra-solta" role="status">
            <span className="q-recado ui-corte">{excluido.nome} foi excluído.</span>
            <Botao tamanho="p" onClick={() => void restaurarQuadro(excluido.id).then(() => (abrir(excluido.id), setExcluido(null))).catch((e) => onStatus(String(e)))}>Desfazer</Botao>
          </div>
        )}
        {quebrados.length > 0 && <span className="q-recado q-recado-erro">Não consegui ler {quebrados.length === 1 ? "um quadro" : `${quebrados.length} quadros`}. O arquivo não foi alterado.</span>}
        <div className="q-barra q-zoom" role="toolbar" aria-label="Zoom">
          <BotaoIcone tamanho="p" rotulo="Afastar" icone={<Icone nome="menos" />} onClick={() => comandos.current?.zoom(1 / 1.25)} />
          <Botao tamanho="p" variante="fantasma" className="q-porcento" dica="Voltar para 100%" onClick={() => comandos.current?.zoom(1 / zoom)}>{Math.round(zoom * 100)}%</Botao>
          <BotaoIcone tamanho="p" rotulo="Aproximar" icone={<Icone nome="mais" />} onClick={() => comandos.current?.zoom(1.25)} />
          <span className="q-divisa" />
          <BotaoIcone tamanho="p" rotulo="Mostrar tudo" icone={<Icone nome="enquadrar" />} onClick={() => comandos.current?.enquadrar()} />
          {quadro?.tipo === "automacao" && <BotaoIcone tamanho="p" rotulo="Organizar os blocos" icone={<Icone nome="organizar" />} onClick={() => alterar(id, (q) => organizar(q, comandos.current!.medidas()))} />}
          {quadro && (
            <>
              <BotaoIcone tamanho="p" rotulo="Desfazer (Ctrl+Z)" icone={<Icone nome="desfazer" />} onClick={() => desfazer(id)} />
              <BotaoIcone tamanho="p" rotulo="Refazer (Ctrl+Shift+Z)" icone={<Icone nome="refazer" />} onClick={() => refazer(id)} />
            </>
          )}
          <BotaoNovaJanela onClick={onNovaJanela} />
          {onTelaCheia && <BotaoIcone tamanho="p" rotulo={telaCheia ? "Voltar as colunas" : "Tela cheia"} icone={<Icone nome="tela-cheia" />} ativo={telaCheia} onClick={onTelaCheia} />}
        </div>
      </div>

      <div className="q-pe">
        {quadro && (
          <Ferramentas
            ferramenta={ferramenta}
            onFerramenta={setFerramenta}
            cor={cor}
            onCor={setCor}
            onBloco={
              quadro.tipo === "automacao"
                ? (ancora) => {
                    const r = ancora.getBoundingClientRect();
                    const c = comandos.current!.centro();
                    setMenu({ x: r.left, y: r.top - 190, onde: { x: c.x - 150, y: c.y - 60 } });
                  }
                : undefined
            }
          />
        )}
      </div>

      {menu && (
        <MenuDeContexto
          x={menu.x}
          y={menu.y}
          rotulo="Adicionar bloco"
          onFechar={() => setMenu(null)}
          opcoes={[
            ...(Object.keys(NOMES) as TipoDeBloco[]).filter((t) => t !== "pronta" && (!menu.de || t !== "gatilho")).map((t) => ({ texto: NOMES[t].nome, onEscolher: () => porBloco(t, menu) })),
            ...PRONTAS.map((p) => ({ texto: DAS_PRONTAS[p].nome, onEscolher: () => porBloco("pronta", menu, p) })),
          ]}
        />
      )}
    </div>
  );
}
