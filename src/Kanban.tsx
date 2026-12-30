import { useCallback, useEffect, useRef, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { Botao, BotaoNovaJanela, Campo, ItemLista, Lista, MenuSegmentado, Modal, Icone } from "./ui";
import { KINDS, comImagens, formatKanban, gravarImagemDoCard, makeCard, moveCard, parseKanban, readBoard, writeBoard } from "./board";
import type { Card, KindId, NewCard } from "./board";
import * as duvidas from "./duvidas";
import type { ColunaDoQuadro } from "./duvidas";
import { naJanelaPrincipal } from "./janelas";
import { juntando, participar } from "./sincronia";
import { useColarESoltar } from "./AnexosNaTela";
import { BotaoAnexarImagem, ImagensDaTarefa, chaveDaNova, chaveDoCard } from "./KanbanImagens";
import { guardarAnexos, mudarRascunho, useRascunhoDoBot } from "./rascunhos";

const FILE = "kanban.json";
const FILTRO_KEY = "ignis.kanbanDoProjeto";

/** Quadro único, igual em qualquer projeto. Tarefas novas levam o nome do projeto aberto. */
export function useKanban(projeto: string, version: number, onStatus: (msg: string) => void) {
  const [cards, setCards] = useState<Card[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const cardsRef = useRef<Card[]>([]);
  // Conta as mudanças locais, para ignorar uma leitura que começou antes delas.
  const edits = useRef(0);

  const gravando = useRef<Promise<unknown>>(Promise.resolve());
  // O que veio do arquivo de marcas, para regravá-lo sem perder campo que esta versão não conhece.
  const marcas = useRef<duvidas.Marca[]>([]);
  const ler = useCallback(async (vale: () => boolean) => {
    try {
      const [bruto, bruteMarcas] = await Promise.all([readBoard(FILE), readBoard(duvidas.ARQUIVO)]);
      const guardadas = duvidas.lerArquivo(bruteMarcas);
      const lidos = duvidas.aplicar(parseKanban(bruto), guardadas);
      if (!vale()) return;
      marcas.current = guardadas;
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
    cardsRef.current = next;
    setCards(next);
    // Quem espera resposta vai num arquivo à parte, e só quando muda: ver src/duvidas.ts.
    const marcar = duvidas.mudou(antes, next) ? duvidas.montarArquivo(next, marcas.current) : "";
    if (marcar) marcas.current = duvidas.lerArquivo(marcar);
    gravando.current = writeBoard(FILE, formatKanban(next))
      .then(() => (marcar ? writeBoard(duvidas.ARQUIVO, marcar) : undefined))
      .catch((e) => onStatus(`Não consegui salvar o kanban: ${e}`));
    return true;
  };
  const updateRef = useRef(update);
  updateRef.current = update;

  const add = (list: NewCard[]) => update((prev) => [...prev, ...list.map((c) => makeCard({ ...c, project: projeto }))]);
  const addRef = useRef(add);
  addRef.current = add;

  // Dúvida pendente: número no ícone do aplicativo e um aviso na tela quando aparece uma nova.
  const esperando = duvidas.quantasEsperam(cards);
  const avisadas = useRef(0);
  useEffect(() => {
    if (!ready || !naJanelaPrincipal) return;
    const subiu = esperando > avisadas.current;
    avisadas.current = esperando;
    duvidas.avisarNoIcone(esperando, subiu);
    if (subiu) onStatus(duvidas.aviso(esperando));
  }, [esperando, ready, onStatus]);

  // O que os bots mandam para a coluna Dúvidas vira cartão aqui.
  useEffect(() => (naJanelaPrincipal ? duvidas.registrarQuadro((p) => addRef.current([{ title: p.titulo, description: p.texto, duvida: true }])) : undefined), []);

  return { cards, error, ready, esperando, update, add, projeto };
}

type Props = {
  board: ReturnType<typeof useKanban>;
  onNovaJanela?: () => void;
};

export function Kanban({ board, onNovaJanela }: Props) {
  const { cards: todos, error, ready, esperando, update, add, projeto } = board;
  const [soDeste, setSoDeste] = useState(() => localStorage.getItem(FILTRO_KEY) === "1");
  const cards = soDeste ? todos.filter((c) => c.project === projeto) : todos;
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<ColunaDoQuadro | null>(null);
  const [editing, setEditing] = useState<Card | null>(null);
  const [showArchived, setShowArchived] = useState(false);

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

  const step = (card: Card, delta: number) => {
    const agora = duvidas.colunaDe(card);
    // Saindo de Dúvidas o cartão volta para a coluna de onde veio, não para a primeira.
    if (agora === duvidas.DUVIDAS) return void (delta > 0 && update((prev) => moveCard(prev, card.id, duvidas.mudarPara(card.column))));
    const next = duvidas.COLUNAS_DO_QUADRO[duvidas.COLUNAS_DO_QUADRO.findIndex((c) => c.id === agora) + delta];
    if (next) update((prev) => moveCard(prev, card.id, duvidas.mudarPara(next.id)));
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
        <MenuSegmentado
          rotulo="Projetos"
          itens={[
            { id: "todos", rotulo: "Todos os projetos" },
            { id: "este", rotulo: projeto },
          ]}
          valor={soDeste ? "este" : "todos"}
          onMudar={(v) => {
            setSoDeste(v === "este");
            localStorage.setItem(FILTRO_KEY, v === "este" ? "1" : "0");
          }}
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
    {/* Aviso na tela enquanto alguma tarefa espera uma resposta sua. */}
    <p className={`kanban-aviso${esperando ? "" : " vazio"}`} role="status">
      {esperando > 0 && (
        <>
          <Icone nome="aviso" />
          {duvidas.aviso(esperando)}
        </>
      )}
    </p>
    <div className="kanban">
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
            </header>
            <div className="kb-cards">
              {col.id === duvidas.DUVIDAS && !mine.length && <p className="muted">Nada esperando você.</p>}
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
                      disabled={colIndex === 0}
                      onClick={() => step(card, -1)}
                      aria-label={`Mover "${card.title}" para a coluna anterior`}
                    >
                      ←
                    </button>
                    <button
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
            <QuickAdd id={col.id} column={col.label} onAdd={(title, anexos) => add([{ title, anexos, ...duvidas.mudarPara(col.id) }])} />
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

function QuickAdd({ id, column, onAdd }: { id: ColunaDoQuadro; column: string; onAdd: (title: string, anexos: string[]) => void }) {
  const [title, setTitle] = useState("");
  const chave = chaveDaNova(id);
  const rascunho = useRascunhoDoBot(chave);
  const { area, soltando } = useColarESoltar(chave, !rascunho.enviando);
  const criar = async () => {
    if (!title.trim()) {
      if (rascunho.anexos.length) mudarRascunho(chave, { aviso: "Escreva o nome da tarefa e aperte Enter." });
      return;
    }
    // Primeiro as imagens: se uma falhar, o texto e as miniaturas continuam aqui.
    const anexos = await guardarAnexos(chave, gravarImagemDoCard);
    if (!anexos) return;
    onAdd(title, anexos);
    setTitle("");
  };
  return (
    <form
      className={`kb-add${soltando ? " soltando" : ""}`}
      {...area}
      onSubmit={(e) => {
        e.preventDefault();
        void criar();
      }}
    >
      <ImagensDaTarefa chave={chave} rascunho={rascunho} />
      <div className="kb-add-linha">
        <Campo
          rotulo={`Nova tarefa em ${column}`}
          rotuloOculto
          value={title}
          readOnly={rascunho.enviando}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Nova tarefa"
        />
        <BotaoAnexarImagem chave={chave} desativado={rascunho.enviando} />
      </div>
    </form>
  );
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
          <label className="kb-tipo">
            <span className="ui-rotulo">Tipo</span>
            <select
              className="seletor"
              value={draft.kind}
              onChange={(e) => setDraft({ ...draft, kind: e.target.value as KindId })}
            >
              {KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
          <Campo rotulo="Branch" value={draft.branch} onChange={(e) => setDraft({ ...draft, branch: e.target.value })} />
        </div>
        <Campo rotulo="Projeto" value={draft.project} onChange={(e) => setDraft({ ...draft, project: e.target.value })} />
      </form>
    </Modal>
  );
}
