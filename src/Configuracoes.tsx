import { useEffect, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { COMMAND_GROUPS, SHORTCUTS, rotuloAtalho } from "./commands";
import { MOD } from "./platform";
import { restaurarBarras } from "./barras";
import { FONTES, LIMITES, LINHAS, POSICOES, mudarPreferencias, usePreferencias, type PosicaoDoMenu } from "./preferencias";
import { descrever } from "./TerminalChooser";
import { alternarFavorito, esquecerRecente, lerRecentes } from "./recentes";
import { escreverRascunho, lerRascunho, limparRascunho, porSalvar } from "./rascunhoDosProjetos";
import { TelaConta } from "./TelaConta";
import { TelaContasClaude } from "./TelaContasClaude";
import { TelaSkills } from "./TelaSkills";
import { TelaTroca } from "./TelaTroca";
import { gravarAjustes, lerAjustes } from "./vigia/ajustes";
import type { Ajustes } from "./vigia/regras";
import { Temas } from "./ThemesScreen";
import { Botao, BotaoIcone, Campo, Cartao, ItemLista, Lista, Icone, Losango } from "./ui";
import { PECAS } from "./ui/pecasDoLosango";
import { useLarguraDaLista } from "./LarguraDaLista";
import "./Configuracoes.css";

export type Secao = "conta" | "contasClaude" | "temas" | "layout" | "editor" | "terminal" | "vigia" | "skills" | "troca" | "projetos" | "atalhos" | "sobre";

/** Acrescentar uma seção é acrescentar um item aqui e a tela dela em `TELAS`. */
export const SECOES: { id: Secao; nome: string }[] = [
  { id: "conta", nome: "Conta" },
  { id: "contasClaude", nome: "Contas do Claude" },
  { id: "temas", nome: "Temas" },
  { id: "layout", nome: "Layout" },
  { id: "editor", nome: "Editor" },
  { id: "terminal", nome: "Terminal" },
  { id: "vigia", nome: "Vigia" },
  { id: "skills", nome: "Skills" },
  { id: "troca", nome: "Exportar e importar" },
  { id: "projetos", nome: "Tipos de projeto" },
  { id: "atalhos", nome: "Atalhos" },
  { id: "sobre", nome: "Sobre" },
];

/** O nome é mesmo de uma seção? */
export const ehSecao = (id: string): id is Secao => SECOES.some((s) => s.id === id);

type Props = {
  secao: Secao;
  onSecao: (s: Secao) => void;
  /** Sai das Configurações e volta para a tela de antes, sem fechar a aba. */
  onVoltar: () => void;
  root: string | null;
  /** Muda quando a pasta é relida. */
  version: number;
  /** Os tipos de projeto mudaram: a árvore precisa ser relida. */
  onPerfis: () => void;
  /** Anotações ou dailies entraram por importação. */
  onImportou: () => void;
  /** Tem (ou deixou de ter) alteração que se perde ao fechar: a aba mostra o ponto e pergunta antes. */
  onNaoSalvo?: (aviso: string | boolean) => void;
};

/** Página de configurações, no lugar do editor. */
export function Configuracoes({ secao, onSecao, onVoltar, root, version, onPerfis, onImportou, onNaoSalvo }: Props) {
  // A página inteira fechou (o × da aba, o Delete, "Fechar todas as páginas"): o rascunho vai junto.
  useEffect(() => () => limparRascunho(), []);
  const lista = useLarguraDaLista("config", 160, 320, "var(--config-menu)", "do menu das configurações");
  const TELAS: Record<Secao, () => ReactNode> = {
    conta: () => <TelaConta />,
    contasClaude: () => <TelaContasClaude />,
    temas: () => <Temas />,
    layout: () => <TelaLayout />,
    editor: () => <TelaEditor />,
    terminal: () => <TelaTerminal />,
    vigia: () => <TelaVigia />,
    skills: () => <TelaSkills />,
    troca: () => <TelaTroca onMudou={onImportou} />,
    projetos: () => <TelaProjetos root={root} version={version} onPerfis={onPerfis} onNaoSalvo={onNaoSalvo} />,
    atalhos: () => <TelaAtalhos />,
    sobre: () => <TelaSobre root={root} />,
  };
  return (
    <section className="config divide-tela" aria-label="Configurações" style={lista.estilo}>
      <nav className="config-menu" aria-label="Seções das configurações">
        <h2 className="ui-titulo">Configurações</h2>
        <Lista>
          {SECOES.map((s) => (
            <ItemLista key={s.id} titulo={s.nome} selecionado={s.id === secao} onClick={() => onSecao(s.id)} />
          ))}
        </Lista>
        <Botao bloco className="config-voltar" onClick={onVoltar}>
          Voltar
        </Botao>
      </nav>
      {lista.alca}
      <div className="config-corpo" key={secao}>
        <h2 className="ui-titulo">{SECOES.find((s) => s.id === secao)!.nome}</h2>
        {TELAS[secao]()}
      </div>
    </section>
  );
}

/**
 * Uma preferência por linha: nome e explicação à esquerda, controle à direita.
 * Com `grupo`, a linha deixa de ser um rótulo e vira um grupo: é para quando há vários controles
 * do lado direito, porque um rótulo só pode apontar para um.
 */
function Linha({ nome, nota, grupo, children }: { nome: string; nota?: string; grupo?: boolean; children: ReactNode }) {
  const dentro = (
    <>
      <span className="config-linha-texto">
        <span>{nome}</span>
        {nota && <span className="ui-nota">{nota}</span>}
      </span>
      {children}
    </>
  );
  if (grupo)
    return (
      <div className="config-linha" role="group" aria-label={nome}>
        {dentro}
      </div>
    );
  return <label className="config-linha">{dentro}</label>;
}

function Numero({ valor, opcoes, unidade, onMudar }: { valor: number; opcoes: number[]; unidade: string; onMudar: (n: number) => void }) {
  return (
    <select className="seletor" value={valor} onChange={(e) => onMudar(Number(e.target.value))}>
      {opcoes.map((n) => (
        <option key={n} value={n}>
          {n.toLocaleString("pt-BR")} {unidade}
        </option>
      ))}
    </select>
  );
}

function Liga({ valor, onMudar }: { valor: boolean; onMudar: (v: boolean) => void }) {
  return <input type="checkbox" className="config-liga" checked={valor} onChange={(e) => onMudar(e.target.checked)} />;
}

function TelaLayout() {
  const { menu, iconeDosBots } = usePreferencias();
  return (
    <Cartao className="config-cartao">
      <Linha nome="Posição do menu" nota="Na lateral, ele fica acima da barra da esquerda.">
        <select className="seletor" aria-label="Posição do menu" value={menu} onChange={(e) => mudarPreferencias({ menu: e.target.value as PosicaoDoMenu })}>
          {POSICOES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
      </Linha>
      <Linha grupo nome="Ícone dos bots" nota="A peça de todos os bots e terminais, nas duas janelas. O estado continua aparecendo no movimento dela.">
        <span className="config-pecas">
          {PECAS.map((p) => (
            <Botao
              key={p.id}
              tamanho="g"
              variante={p.id === iconeDosBots ? "primario" : "padrao"}
              aria-pressed={p.id === iconeDosBots}
              dica={p.nota}
              icone={<Losango peca={p.id} estado="esperando" tamanho={24} rotulo="" />}
              onClick={() => mudarPreferencias({ iconeDosBots: p.id })}
            >
              {p.nome}
            </Botao>
          ))}
        </span>
      </Linha>
      <Linha nome="Itens das barras" nota="Clique com o botão direito numa barra para adicionar, remover ou mandar um item para outra. O que está no menu principal abre no meio; o das laterais, na coluna daquele lado.">
        <Botao tamanho="p" onClick={restaurarBarras}>
          Restaurar padrão
        </Botao>
      </Linha>
    </Cartao>
  );
}

function TelaEditor() {
  const p = usePreferencias();
  return (
    <Cartao className="config-cartao">
      <Linha nome="Tamanho da letra">
        <Numero valor={p.editorFonte} opcoes={FONTES} unidade="px" onMudar={(editorFonte) => mudarPreferencias({ editorFonte })} />
      </Linha>
      <Linha nome="Quebrar linhas longas" nota="A linha continua embaixo em vez de rolar para o lado.">
        <Liga valor={p.editorQuebra} onMudar={(editorQuebra) => mudarPreferencias({ editorQuebra })} />
      </Linha>
      <Linha nome="Autocompletar" nota={`Sugere enquanto você digita. Tab ou Enter aceita; Ctrl+Espaço abre a lista.`}>
        <Liga valor={p.editorSugestoes} onMudar={(editorSugestoes) => mudarPreferencias({ editorSugestoes })} />
      </Linha>
      <Linha nome="Salvar automaticamente" nota="Um segundo depois que você para de digitar.">
        <Liga valor={p.editorSalvarSozinho} onMudar={(editorSalvarSozinho) => mudarPreferencias({ editorSalvarSozinho })} />
      </Linha>
      <Linha
        nome="Verificar erros"
        nota="A cada salvamento, com a ferramenta do próprio projeto: ESLint, TypeScript, compilador do .NET ou Cargo. O erro fica sublinhado em vermelho."
      >
        <Liga valor={p.editorVerificar} onMudar={(editorVerificar) => mudarPreferencias({ editorVerificar })} />
      </Linha>
    </Cartao>
  );
}

function TelaVigia() {
  const [a, setA] = useState(lerAjustes);
  const mudar = (parte: Partial<Ajustes>) => setA(gravarAjustes(parte));
  return (
    <>
      <p className="ui-nota">Retoma o bot que parou de avançar. Conferir não gasta o plano; retomar gasta. Só funciona com o IGNIS aberto.</p>
      <Cartao className="config-cartao">
        <Linha nome="Vigiar os agentes">
          <Liga valor={a.ligado} onMudar={(ligado) => mudar({ ligado })} />
        </Linha>
        <Linha nome="Conferir a cada">
          <Numero valor={a.intervaloMin} opcoes={[1, 2, 5, 10, 30, 60]} unidade="min" onMudar={(intervaloMin) => mudar({ intervaloMin })} />
        </Linha>
        <Linha nome="Considerar travado após">
          <Numero valor={a.travadoMin} opcoes={[2, 5, 10, 15, 30, 60, 120]} unidade="min" onMudar={(travadoMin) => mudar({ travadoMin })} />
        </Linha>
        <Linha nome="Desistir após 3 falhas iguais" nota="Desligado, para depois de 3 retomadas.">
          <Liga valor={a.desistir} onMudar={(desistir) => mudar({ desistir })} />
        </Linha>
      </Cartao>
    </>
  );
}

function TelaTerminal() {
  const p = usePreferencias();
  const [recentes, setRecentes] = useState(lerRecentes);
  const reler = () => setRecentes(lerRecentes());
  return (
    <>
      <Cartao className="config-cartao">
        <Linha nome="Tamanho da letra">
          <Numero valor={p.termFonte} opcoes={FONTES} unidade="px" onMudar={(termFonte) => mudarPreferencias({ termFonte })} />
        </Linha>
        <Linha nome="Cursor piscando">
          <Liga valor={p.termPiscar} onMudar={(termPiscar) => mudarPreferencias({ termPiscar })} />
        </Linha>
        <Linha nome="Linhas guardadas" nota="Quanto dá para rolar para cima.">
          <Numero valor={p.termLinhas} opcoes={LINHAS} unidade="linhas" onMudar={(termLinhas) => mudarPreferencias({ termLinhas })} />
        </Linha>
        <Linha nome="Compactar o contexto sozinho" nota="Resume a conversa do Claude antes de encher, guardando o objetivo, as decisões e o que falta. Espera ele terminar o que está fazendo.">
          <Liga valor={p.compactar} onMudar={(compactar) => mudarPreferencias({ compactar })} />
        </Linha>
        {p.compactar && (
          <Linha nome="Compactar a partir de">
            <Numero valor={p.compactarEm} opcoes={LIMITES} unidade="%" onMudar={(compactarEm) => mudarPreferencias({ compactarEm })} />
          </Linha>
        )}
      </Cartao>
      <h3 className="section-title">Favoritos e recentes</h3>
      <p className="ui-nota">Aparecem no topo ao abrir um terminal. Ali, Tab marca ou desmarca o favorito.</p>
      {recentes.length > 0 && (
        <Cartao>
          <Lista>
            {recentes.map((r) => (
              <ItemLista
                key={descrever(r) + r.pasta}
                titulo={descrever(r)}
                sub={r.pasta || "pasta aberta"}
                fim={
                  <>
                    <Botao
                      tamanho="p"
                      onClick={() => {
                        alternarFavorito(r);
                        reler();
                      }}
                    >
                      {r.favorito ? "★ Favorito" : "☆ Favoritar"}
                    </Botao>
                    <BotaoIcone
                      tamanho="p"
                      rotulo={`Remover ${descrever(r)}`}
                      icone={<Icone nome="fechar" />}
                      onClick={() => {
                        esquecerRecente(r);
                        reler();
                      }}
                    />
                  </>
                }
              />
            ))}
          </Lista>
        </Cartao>
      )}
    </>
  );
}

type Projeto = { pasta: string; perfil: string; comandos: { nome: string; comando: string }[] };
type Perfis = { usuario: string; padrao: string; caminho: string };

const EXEMPLO = `[
  {
    "id": "go",
    "nome": "Go",
    "marcadores": ["go.mod"],
    "ignorar": ["vendor"],
    "extensoes": ["go"],
    "declara": ["func", "type"],
    "comandos": [{ "nome": "Rodar", "comando": "go run ." }]
  }
]
`;

function TelaProjetos({ root, version, onPerfis, onNaoSalvo }: Pick<Props, "root" | "version" | "onPerfis" | "onNaoSalvo">) {
  const [projetos, setProjetos] = useState<Projeto[] | null>(null);
  const [perfis, setPerfis] = useState<Perfis | null>(null);
  // O que está escrito mora fora da seção: trocar de seção desmonta esta tela e nada pode sumir.
  const [texto, setTextoAqui] = useState(() => lerRascunho() ?? "");
  const setTexto = (novo: string) => {
    setTextoAqui(novo);
    escreverRascunho(novo);
  };
  const [aviso, setAviso] = useState<{ erro: boolean; texto: string } | null>(null);
  const [verPadrao, setVerPadrao] = useState(false);

  useEffect(() => {
    if (!root) return;
    invoke<Projeto[]>("project_tasks").then(setProjetos).catch(() => setProjetos([]));
  }, [root, version]);
  useEffect(() => {
    invoke<Perfis>("profiles_read")
      .then((p) => {
        setPerfis(p);
        // Sem rascunho guardado, parte do que está no arquivo.
        if (lerRascunho() === null) setTextoAqui(p.usuario);
      })
      .catch((e) => setAviso({ erro: true, texto: String(e) }));
  }, []);

  // Com o JSON mudado e não salvo, a aba das Configurações mostra o ponto e fechar pergunta antes.
  // O aviso não sai ao trocar de seção: só ao salvar, ao desfazer ou ao fechar a página.
  const avisar = useRef(onNaoSalvo);
  avisar.current = onNaoSalvo;
  const mudado = porSalvar(perfis?.usuario ?? null, texto);
  useEffect(() => {
    avisar.current?.(mudado);
  }, [mudado]);

  const salvar = async () => {
    try {
      await invoke("profiles_save", { text: texto });
      setPerfis((p) => p && { ...p, usuario: texto });
      limparRascunho();
      setAviso({ erro: false, texto: "Salvo. Já vale para a pasta aberta." });
      onPerfis();
    } catch (e) {
      setAviso({ erro: true, texto: String(e) });
    }
  };

  return (
    <>
      <p className="ui-nota">
        O IGNIS reconhece .NET, Node, Rust, Java e Python pelos arquivos do projeto. O tipo define o que some da árvore, os nomes do
        autocompletar e os comandos oferecidos ao abrir um terminal.
      </p>
      {root && (
        <>
          <h3 className="section-title">Encontrados nesta pasta</h3>
          {projetos === null && <p className="ui-nota">Procurando…</p>}
          {projetos?.length === 0 && <p className="ui-nota">Nenhum projeto com comandos.</p>}
          {!!projetos?.length && (
            <Cartao>
              <Lista>
                {projetos.map((p) => (
                  <ItemLista
                    key={p.pasta + p.perfil}
                    titulo={p.pasta || "pasta aberta"}
                    sub={p.comandos.map((c) => c.nome).join(", ")}
                    fim={p.perfil}
                  />
                ))}
              </Lista>
            </Cartao>
          )}
        </>
      )}
      <h3 className="section-title">Seus tipos</h3>
      <p className="ui-nota">Um tipo novo é somado aos do IGNIS. Com o mesmo “id” de um deles, substitui.</p>
      <Campo
        className="config-json"
        multilinha
        rotulo={perfis?.caminho ?? "perfis.json"}
        rows={12}
        spellCheck={false}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
      />
      <div className="config-acoes">
        <Botao variante="primario" desativado={!perfis || texto === perfis.usuario} onClick={salvar}>
          Salvar
        </Botao>
        <Botao desativado={!!texto.trim()} onClick={() => setTexto(EXEMPLO)}>
          Começar de um exemplo
        </Botao>
        <Botao aria-expanded={verPadrao} onClick={() => setVerPadrao((v) => !v)}>
          {verPadrao ? "Esconder os do IGNIS" : "Ver os do IGNIS"}
        </Botao>
      </div>
      {aviso && (
        <p className={aviso.erro ? "ui-nota ui-nota-erro" : "ui-nota"} role={aviso.erro ? "alert" : "status"}>
          {aviso.texto}
        </p>
      )}
      {verPadrao && <pre className="config-padrao">{perfis?.padrao}</pre>}
    </>
  );
}

function TelaAtalhos() {
  const itens = [
    ...COMMAND_GROUPS.flatMap((g) => g.items).filter((c) => c.shortcut).map((c) => [c.label, rotuloAtalho(c.shortcut!)]),
    ["Lista de comandos", rotuloAtalho(SHORTCUTS.palette)],
    ["Sugestões do editor", "Ctrl+Espaço"],
    ["Procurar no arquivo", rotuloAtalho(`${MOD}+F`)],
  ];
  return (
    <Cartao className="config-cartao">
      {itens.map(([nome, tecla]) => (
        <div key={nome} className="config-linha">
          <span>{nome}</span>
          <kbd>{tecla}</kbd>
        </div>
      ))}
    </Cartao>
  );
}

function TelaSobre({ root }: { root: string | null }) {
  const [versao, setVersao] = useState("");
  useEffect(() => {
    getVersion().then(setVersao).catch(() => {});
  }, []);
  const dados = [
    ["Versão", versao],
    ["Gerado em", new Date(__GERADO_EM__).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })],
    ["Pasta aberta", root ?? "nenhuma"],
    ["Kanban, daily e anotações", "~/.config/ignis"],
  ];
  return (
    <Cartao className="config-cartao">
      {dados.map(([nome, valor]) => (
        <div key={nome} className="config-linha">
          <span>{nome}</span>
          <span className="config-valor">{valor}</span>
        </div>
      ))}
    </Cartao>
  );
}
