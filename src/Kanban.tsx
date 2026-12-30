import { useCallback, useEffect, useRef, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { Botao, BotaoIcone, BotaoNovaJanela, Campo, Chip, Divisoria, ItemLista, Lista, Modal, Icone, Seletor } from "./ui";
import { KINDS, comImagens, formatKanban, gravarImagemDoCard, makeCard, moveCard, parseKanban, readBoard, writeBoard } from "./board";
import type { Card, KindId, NewCard } from "./board";
import * as duvidas from "./duvidas";
import { TODOS, acertarFiltro, filtroValido, gravarFiltro, projetosDe } from "./kanban-filtro";
import * as marcas from "./marcas";
import * as prioridade from "./prioridade";
import type { ColunaDoQuadro } from "./duvidas";
import { naJanelaPrincipal } from "./janelas";
import { juntando, participar } from "./sincronia";
import { useColarESoltar } from "./AnexosNaTela";
import { BotaoAnexarImagem, ImagensDaTarefa, chaveDoCard } from "./KanbanImagens";
import { NovoCartao, aoApertarOMais } from "./KanbanNovoCartao";
import { colunasDaGrade, useLarguras } from "./larguras";
import { guardarAnexos, mudarRascunho, useRascunhoDoBot } from "./rascunhos";

const FILE = "kanban.json";
const FILTRO_KEY = "ignis.kanbanDoProjeto";
/** Limites da largura de cada coluna, em px. */
const MIN_COLUNA = 160;
const MAX_COLUNA = 480;
const IDS_DAS_COLUNAS = duvidas.COLUNAS_DO_QUADRO.map((c) => c.id);

/** Quadro único, igual em qualquer projeto. Tarefa nova sem projeto leva o nome do que está aberto. */
export function useKanban(projeto: string, version: number, onStatus: (msg: string) => void) {
  const [cards, setCards] = useState<Card[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const cardsRef = useRef<Card[]>([]);
  // Conta as mudanças locais, para ignorar uma leitura que começou antes delas.
  const edits = useRef(0);

  const gravando = useRef<Promise<unknown>>(Promise.resolve());
  // O que veio do arquivo de marcas, para regravá-lo sem perder campo que esta versão não conhece.
  const guardado = useRef<marcas.Marca[]>([]);
  // A última versão do arquivo de marcas que chegou ao disco. É com ela que a próxima mudança se
  // compara: se a gravação falhar, a mudança seguinte tenta de novo, qualquer que ela seja.
  const noDisco = useRef("");
  // Arquivo de marcas que não deu para ler nunca é regravado: o que está nele não se perde.
  const [avisoDasMarcas, setAvisoDasMarcas] = useState<string | null>(null);
  const podeGravarMarcas = useRef(true);
  // Mexer no quadro nesta janela não pede atenção: quem moveu o cartão está olhando para a tela.
  const mexiAqui = useRef(false);
  const ler = useCallback(async (vale: () => boolean) => {
    try {
      // O quadro não depende do arquivo de marcas: um problema nele vira aviso, não tela vazia.
      const [bruto, doDisco] = await Promise.all([readBoard(FILE), marcas.lerDoDisco(readBoard)]);
      const lidos = marcas.aplicar(parseKanban(bruto), doDisco.marcas);
      if (!vale()) return;
      guardado.current = doDisco.marcas;
      podeGravarMarcas.current = !doDisco.aviso;
      noDisco.current = doDisco.aviso ? "" : marcas.montarArquivo(lidos, doDisco.marcas);
      mexiAqui.current = false;
      setAvisoDasMarcas(doDisco.aviso);
      cardsRef.current = lidos;
      setCards(lidos);
      setError(null);
      setReady(true);
    } catch (e) {
      if (!vale()) return;
      setReady(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    let stale = false;
    const seen = edits.current;
    void ler(() => !stale && seen === edits.current);
    return () => {
      stale = true;
    };
  }, [version, ler]);

  // Nada muda aqui enquanto a sincronização grava: quem chega nessa hora espera em `update`.
  const reler = useCallback(async () => {
    // O que foi mudado aqui vai para o disco antes, senão a leitura o apagaria da tela.
    await gravando.current;
    const seen = edits.current;
    await ler(() => seen === edits.current);
  }, [ler]);
  useEffect(() => participar({ assunto: "kanban", gravar: () => gravando.current, reler }), [reler]);

  const update = (change: (cards: Card[]) => Card[]): boolean => {
    if (!ready) return false;
    const espera = juntando();
    if (espera) {
      void espera.then(() => updateRef.current(change));
      return true;
    }
    const antes = cardsRef.current;
    const next = change(antes);
    if (next === antes) return true;
    edits.current += 1;
    mexiAqui.current = true;
    cardsRef.current = next;
    setCards(next);
    // Quem espera resposta vai num arquivo à parte: ver src/duvidas.ts. Ele só é regravado quando
    // o que está no disco ficou diferente — e nunca quando não deu para ler o que havia lá.
    // Uma gravação de cada vez, e a comparação só na vez dela: a anterior já deu certo ou já falhou.
    gravando.current = gravando.current
      .then(async () => {
        await writeBoard(FILE, formatKanban(next));
        const marcar = podeGravarMarcas.current ? marcas.montarArquivo(next, guardado.current) : "";
        if (!marcar || marcar === noDisco.current) return;
        await writeBoard(marcas.ARQUIVO, marcar);
        noDisco.current = marcar;
        guardado.current = marcas.lerArquivo(marcar);
      })
      .catch((e) => onStatus(`Não consegui salvar o kanban: ${e}`));
    return true;
  };
  const updateRef = useRef(update);
  updateRef.current = update;

  // noTopo: a tarefa que você acabou de escrever aparece em cima, onde você estava olhando.
  const add = (list: NewCard[], noTopo = false) =>
    update((prev) => {
      const novos = list.map((c) => makeCard({ ...c, project: c.project ?? projeto }));
      return noTopo ? [...novos, ...prev] : [...prev, ...novos];
    });
  // Dúvida pendente: número no ícone do aplicativo e um aviso na tela quando aparece uma nova.
  // A primeira leitura só mostra o número: dúvida que já estava aqui antes de abrir não pede atenção,
  // e mover um cartão para Dúvidas aqui também não — quem o moveu está olhando para a tela.
  const esperando = duvidas.quantasEsperam(cards);
  const avisadas = useRef<number | null>(null);
  useEffect(() => {
    if (!ready || !naJanelaPrincipal) return;
    const subiu = avisadas.current !== null && esperando > avisadas.current && !mexiAqui.current;
    avisadas.current = esperando;
    mexiAqui.current = false;
    duvidas.avisarNoIcone(esperando, subiu);
    if (subiu) onStatus(duvidas.aviso(esperando));
  }, [esperando, ready, onStatus]);

  return { cards, error, ready, esperando, avisoDasMarcas, update, add, projeto };
}

type Props = {
  board: ReturnType<typeof useKanban>;
  onNovaJanela?: () => void;
};

/**
 * Qual das duas setas do cartão fica com o foco depois de ele andar: a mesma que foi apertada,
 * para andar de novo sem procurar nada, ou a do outro lado quando o cartão chegou à ponta do
 * quadro e aquela seta acabou de ficar desligada.
 */
/**
 * A seta de um cartão, procurada comparando o texto em vez de montar um seletor com o id dentro.
 * O id vem do `kanban.json` e pode ter aspas, colchetes ou uma barra invertida: dentro de um
 * seletor isso derrubava a tela inteira, porque `querySelector` lança e ninguém apara o erro.
 */
export const acharSeta = (id: string, delta: number, onde: ParentNode = document): HTMLButtonElement | undefined =>
  [...onde.querySelectorAll<HTMLButtonElement>("[data-seta]")].find((b) => b.dataset.seta === `${id} ${delta}`);

export const setaComFoco = (coluna: number, delta: number, colunas: number): number => {
  const adiante = coluna + delta;
  return adiante >= 0 && adiante < colunas ? delta : -delta;
};

export function Kanban({ board, onNovaJanela }: Props) {
  const { cards: todos, error, ready, esperando, avisoDasMarcas, update, add, projeto } = board;
  const [gravado, setGravado] = useState(() => localStorage.getItem(FILTRO_KEY));
  const projetos = projetosDe(todos);
  const filtro = filtroValido(gravado, projeto, projetos);
  const cards = filtro ? todos.filter((c) => c.project === filtro) : todos;
  const filtrar = (valor: string) => {
    setGravado(valor);
    localStorage.setItem(FILTRO_KEY, valor);
  };
  // Valor antigo, ou projeto que sumiu dos cartões: regrava, mas só com o quadro já lido.
  useEffect(() => {
    const certo = ready ? acertarFiltro(gravado, projeto, projetos) : null;
    if (certo !== null) filtrar(certo);
  });
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<ColunaDoQuadro | null>(null);
  const [editing, setEditing] = useState<Card | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  // Em que coluna está o cartão em digitação. Um por vez.
  const [criando, setCriando] = useState<ColunaDoQuadro | null>(null);
  // O + de outra coluna não joga fora o que já estava escrito: ele devolve o cursor ao cartão aberto.
  const [rascunhoCheio, setRascunhoCheio] = useState(false);
  const [pedirFoco, setPedirFoco] = useState(0);
  const abrirNovo = (coluna: ColunaDoQuadro) => {
    if (aoApertarOMais(criando, coluna, rascunhoCheio) === "focar") setPedirFoco((n) => n + 1);
    else setCriando(coluna);
  };
  const largura = useLarguras("kanban", IDS_DAS_COLUNAS, MIN_COLUNA, MAX_COLUNA);
  // Quem move o cartão pela seta continua na seta: o cartão troca de coluna e o foco vai junto
  // com ele, em vez de voltar para o começo da página a cada passo.
  const setaPedida = useRef<{ id: string; delta: number } | null>(null);
  useEffect(() => {
    const pedida = setaPedida.current;
    if (!pedida) return;
    setaPedida.current = null;
    const card = todos.find((c) => c.id === pedida.id);
    if (!card) return;
    const coluna = duvidas.COLUNAS_DO_QUADRO.findIndex((c) => c.id === duvidas.colunaDe(card));
    const delta = setaComFoco(coluna, pedida.delta, duvidas.COLUNAS_DO_QUADRO.length);
    acharSeta(card.id, delta)?.focus();
  }, [todos]);

  if (error) {
    return (
      <div className="empty">
        <p className="error">Não consegui ler o quadro: {error}</p>
        <p className="muted">
          O arquivo <code>kanban.json</code> está quebrado. Nada foi alterado.
        </p>
      </div>
    );
  }
  if (!ready) return null;

  const drop = (coluna: ColunaDoQuadro, beforeId?: string) => {
    if (dragging) update((prev) => moveCard(prev, dragging, duvidas.mudarPara(coluna), beforeId));
    setDragging(null);
    setOver(null);
  };

  // As setas andam pelas cinco colunas em ordem, nos dois sentidos, como arrastar faz.
  const step = (card: Card, delta: number) => {
    const agora = duvidas.colunaDe(card);
    const next = duvidas.COLUNAS_DO_QUADRO[duvidas.COLUNAS_DO_QUADRO.findIndex((c) => c.id === agora) + delta];
    if (!next) return;
    setaPedida.current = { id: card.id, delta };
    update((prev) => moveCard(prev, card.id, duvidas.mudarPara(next.id)));
  };

  const archive = (card: Card, archived: boolean) =>
    update((prev) => prev.map((c) => (c.id === card.id ? { ...c, archived } : c)));

  const remove = async (card: Card) => {
    if (!(await ask(`Excluir "${card.title}"? Não dá para desfazer.`, { title: "Kanban", kind: "warning" }))) return false;
    update((prev) => prev.filter((c) => c.id !== card.id));
    return true;
  };

  const archived = cards.filter((c) => c.archived);

  return (
    <div className="kanban-tela">
    <div className="kanban-topo">
      <div className="kanban-filtro">
        <Seletor
          rotulo="Projetos"
          rotuloOculto
          opcoes={[{ valor: TODOS, rotulo: "Todos os projetos" }, ...projetos.map((p) => ({ valor: p, rotulo: p }))]}
          value={filtro}
          onChange={(e) => filtrar(gravarFiltro(e.target.value))}
        />
      </div>
      <div className="kanban-topo-fim">
        {archived.length > 0 && (
          <Botao tamanho="p" icone={<Icone nome="arquivar" />} onClick={() => setShowArchived(true)}>
            Arquivadas · {archived.length}
          </Botao>
        )}
        <BotaoNovaJanela onClick={onNovaJanela} />
      </div>
    </div>
    {/* O arquivo das marcas não deu para ler: o quadro abre, mas as dúvidas e as prioridades não. */}
    {avisoDasMarcas && (
      <p className="kanban-aviso erro" role="status">
        <Icone nome="aviso" />
        {avisoDasMarcas}
      </p>
    )}
    {/* Aviso na tela enquanto alguma tarefa espera uma resposta sua. */}
    <p className={`kanban-aviso${esperando ? "" : " vazio"}`} role="status">
      {esperando > 0 && (
        <>
          <Icone nome="aviso" />
          {duvidas.aviso(esperando)}
        </>
      )}
    </p>
    <div
      className="kanban"
      style={{ gridTemplateColumns: colunasDaGrade(IDS_DAS_COLUNAS, largura.larguras, "var(--kb-coluna-automatica)") }}
    >
      {duvidas.COLUNAS_DO_QUADRO.map((col, colIndex) => {
        const mine = cards.filter((c) => duvidas.colunaDe(c) === col.id && !c.archived);
        return (
          <section
            key={col.id}
            className={`kb-column ${over === col.id ? "over" : ""}`}
            aria-label={col.label}
            onDragOver={(e) => {
              // Só cartão: imagem arrastada vale no campo de nova tarefa.
              if (!dragging) return;
              e.preventDefault();
              setOver(col.id);
            }}
            onDrop={(e) => {
              e.preventDefault();
              drop(col.id);
            }}
          >
            <header className="kb-head">
              <strong>{col.label}</strong>
              <span className={col.id === duvidas.DUVIDAS && mine.length ? "kb-espera" : "muted"}>{mine.length}</span>
              <span className="espaco" />
              <BotaoIcone
                tamanho="p"
                rotulo={`Nova tarefa em ${col.label}`}
                icone={<Icone nome="mais" />}
                onClick={() => abrirNovo(col.id)}
              />
            </header>
            <div className="kb-cards">
              {criando === col.id && (
                <NovoCartao
                  coluna={col.id}
                  rotuloDaColuna={col.label}
                  foco={pedirFoco}
                  onConteudo={setRascunhoCheio}
                  onCriar={(title, anexos, qual) => {
                    // Com um projeto filtrado, a tarefa nasce nele: senão sumiria da tela ao ser criada.
                    add([{ title, anexos, ...qual, ...(filtro && { project: filtro }), ...duvidas.mudarPara(col.id) }], true);
                    setCriando(null);
                  }}
                  onFechar={() => setCriando(null)}
                />
              )}
              {col.id === duvidas.DUVIDAS && !mine.length && criando !== col.id && (
                <p className="muted">{duvidas.nadaEsperando(esperando - duvidas.quantasEsperam(cards))}</p>
              )}
              {mine.map((card) => (
                <article
                  key={card.id}
                  className={`kb-card ${dragging === card.id ? "dragging" : ""}`}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", card.title);
                    setDragging(card.id);
                  }}
                  onDragEnd={() => {
                    setDragging(null);
                    setOver(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    drop(col.id, card.id);
                  }}
                >
                  <button className="kb-open" onClick={() => setEditing(card)}>
                    <span className="kb-etiquetas">
                      <EtiquetaDePrioridade card={card} />
                      <span className={`kb-kind ${card.kind}`}>{KINDS.find((k) => k.id === card.kind)?.label}</span>
                      {card.project && <span className="kb-projeto">{card.project}</span>}
                      {card.anexos && (
                        <span className="kb-imagens">
                          <Icone nome="anexo" />
                          {card.anexos.length === 1 ? "1 imagem" : `${card.anexos.length} imagens`}
                        </span>
                      )}
                    </span>
                    <span className="kb-title">{card.title}</span>
                    {card.description && <span className="kb-desc">{card.description}</span>}
                    {card.branch && <code className="kb-branch">{card.branch}</code>}
                  </button>
                  <div className="kb-actions">
                    <button
                      data-seta={`${card.id} -1`}
                      disabled={colIndex === 0}
                      onClick={() => step(card, -1)}
                      aria-label={`Mover "${card.title}" para a coluna anterior`}
                    >
                      ←
                    </button>
                    <button
                      data-seta={`${card.id} 1`}
                      disabled={colIndex === duvidas.COLUNAS_DO_QUADRO.length - 1}
                      onClick={() => step(card, 1)}
                      aria-label={`Mover "${card.title}" para a próxima coluna`}
                    >
                      →
                    </button>
                    <span className="espaco" />
                    <button onClick={() => archive(card, true)} aria-label={`Arquivar "${card.title}"`} title="Arquivar">
                      <Icone nome="arquivar" />
                    </button>
                    <button
                      className="kb-excluir"
                      onClick={() => remove(card)}
                      aria-label={`Excluir "${card.title}"`}
                      title="Excluir"
                    >
                      <Icone nome="excluir" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
            {/* Todas as colunas têm alça, a última também: o quadro rola de lado quando precisa. */}
            <Divisoria
              rotulo={`Largura da coluna ${col.label}`}
              largura={largura.larguras[col.id]}
              min={MIN_COLUNA}
              max={MAX_COLUNA}
              mede="pai"
              onMudar={(px) => largura.ajustar(col.id, px)}
              onSoltar={(px) => largura.guardar(col.id, px)}
              onAuto={() => largura.automatico(col.id)}
            />
          </section>
        );
      })}
      {editing && (
        <CardEditor
          card={editing}
          onCancel={() => setEditing(null)}
          onSave={(card) => {
            // O cartão pode ter mudado de coluna enquanto a janela estava aberta.
            update((prev) => prev.map((c) => (c.id === card.id ? { ...card, column: c.column, duvida: c.duvida } : c)));
            setEditing(null);
          }}
          onDelete={async () => {
            if (await remove(editing)) setEditing(null);
          }}
        />
      )}
      <Modal aberto={showArchived && archived.length > 0} titulo="Tarefas arquivadas" onFechar={() => setShowArchived(false)}>
        <Lista className="arquivadas">
          {archived.map((card) => (
            <ItemLista
              key={card.id}
              titulo={card.title}
              sub={[duvidas.COLUNAS_DO_QUADRO.find((c) => c.id === duvidas.colunaDe(card))?.label, card.project].filter(Boolean).join(" · ")}
              fim={
                <>
                  <Botao tamanho="p" onClick={() => archive(card, false)}>
                    Restaurar
                  </Botao>
                  <Botao tamanho="p" variante="perigo" onClick={() => remove(card)}>
                    Excluir
                  </Botao>
                </>
              }
            />
          ))}
        </Lista>
      </Modal>
    </div>
    </div>
  );
}

/** A prioridade do cartão, primeira etiqueta dele. Sem prioridade, nada aparece. */
function EtiquetaDePrioridade({ card }: { card: Card }) {
  const qual = prioridade.de(card);
  return qual ? <Chip texto={qual} tom={prioridade.TOM[qual]} /> : null;
}

function CardEditor({
  card,
  onCancel,
  onSave,
  onDelete,
}: {
  card: Card;
  onCancel: () => void;
  onSave: (card: Card) => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState(card);
  const chave = chaveDoCard(card.id);
  const rascunho = useRascunhoDoBot(chave);
  const { lendo, enviando } = rascunho;
  const { area, soltando } = useColarESoltar(chave, !enviando);
  const guardadas = draft.anexos ?? [];
  useEffect(() => mudarRascunho(chave, { salvas: guardadas.length }), [chave, guardadas.length]);
  // Fechou sem salvar: o que foi colado e não guardado é descartado.
  useEffect(() => () => mudarRascunho(chave, { anexos: [], aviso: "" }), [chave]);
  const podeSalvar = !!draft.title.trim() && !lendo && !enviando;
  const salvar = async () => {
    if (!podeSalvar) return;
    const novas = await guardarAnexos(chave, gravarImagemDoCard);
    if (!novas) return;
    const { anexos: _, ...resto } = draft;
    onSave({ ...resto, title: draft.title.trim(), ...comImagens([...guardadas, ...novas]) });
  };
  return (
    <Modal
      aberto
      titulo="Editar tarefa"
      onFechar={() => {
        if (!enviando) onCancel();
      }}
      rodape={
        <>
          <Botao variante="perigo" onClick={onDelete} desativado={enviando}>
            Excluir
          </Botao>
          <span className="espaco" />
          <Botao onClick={onCancel} desativado={enviando}>
            Cancelar
          </Botao>
          <Botao variante="primario" type="submit" form="kb-form" desativado={!podeSalvar}>
            Salvar
          </Botao>
        </>
      }
    >
      <form
        id="kb-form"
        className={`kb-form${soltando ? " soltando" : ""}`}
        {...area}
        onSubmit={(e) => {
          e.preventDefault();
          void salvar();
        }}
      >
        <Campo rotulo="Título" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        <Campo
          multilinha
          rotulo="Descrição"
          rows={5}
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
        />
        <div className="kb-form-imagens">
          <div className="kb-add-linha">
            <span className="ui-rotulo">Imagens</span>
            <BotaoAnexarImagem chave={chave} desativado={enviando} />
          </div>
          <ImagensDaTarefa
            chave={chave}
            rascunho={rascunho}
            guardadas={guardadas}
            onTirarGuardada={(i) => setDraft((d) => ({ ...d, anexos: d.anexos?.filter((_, n) => n !== i) }))}
          />
        </div>
        <div className="kb-fields">
          <Seletor
            rotulo="Tipo"
            opcoes={KINDS.map((k) => ({ valor: k.id, rotulo: k.label }))}
            value={draft.kind}
            onChange={(e) => setDraft({ ...draft, kind: e.target.value as KindId })}
          />
          <Seletor
            rotulo="Prioridade"
            opcoes={prioridade.opcoesPara(draft)}
            value={draft.prioridade ?? prioridade.SEM}
            onChange={(e) => setDraft({ ...draft, prioridade: undefined, ...prioridade.escolhida(e.target.value) })}
          />
          <Campo
            className="kb-linha-toda"
            rotulo="Branch"
            value={draft.branch}
            onChange={(e) => setDraft({ ...draft, branch: e.target.value })}
          />
        </div>
        <Campo rotulo="Projeto" value={draft.project} onChange={(e) => setDraft({ ...draft, project: e.target.value })} />
      </form>
    </Modal>
  );
}
