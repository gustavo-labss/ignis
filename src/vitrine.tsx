// Vitrine dos componentes novos. Serve só para a foto de entrega da etapa 2 fase A:
// os mesmos componentes lado a lado no tema IGNIS e em outro tema, para mostrar que a cor
// sai toda do tema. Não entra no aplicativo (tem página própria, vitrine.html).
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { applyTheme, BUILTIN_THEMES, makeCustom, onAccent, parseThemeJson, type Theme } from "./themes";
// Tema claro de teste, no mesmo formato do botão "importar tema" do aplicativo: nenhum tema
// pronto tem fundo claro, e é só com fundo claro que aparece a gravura da marca.
import temaClaroJson from "../vitrine/tema-claro.json?raw";
import { IGNIS } from "./temaIgnis";
import { Marca, NomeIgnis, Planeta } from "./Marca";
import { CaixaDeMarcar, Liga } from "./ui/CaixaDeMarcar";
import { Confirmacao } from "./ui/Confirmacao";
import { EstadoDaTela } from "./ui/EstadoDaTela";
import { FaixaDeTitulo } from "./ui/FaixaDeTitulo";
import { Icone } from "./ui/Icone";
import { LinhaDeAjuste } from "./ui/LinhaDeAjuste";
import { ListaDetalhe } from "./ui/ListaDetalhe";
import { Seletor } from "./ui/Seletor";
import { TituloDeSecao } from "./ui/TituloDeSecao";
import { comAlteracoes, lerGrafo, pontaDe } from "./git/historico";
import { Grafo } from "./git/Grafo";
import "./letra.css";
import "./neo.css";
import "./ui/escala.css";
import "./ui/ui.css";
import "./ui/escala-ignis.css";
import "./ui/ignis.css";
import "./vitrine.css";

const COM_MODAL = new URLSearchParams(location.search).has("modal");

/** Mesmo nome de variável que applyTheme usa, só que num pedaço da tela e não na raiz. */
function variaveis(tema: Theme): Record<string, string> {
  const fora: Record<string, string> = {};
  for (const [chave, valor] of Object.entries(tema.colors)) {
    const nome =
      "--" +
      chave
        .replace(/([a-z])([A-Z])/g, "$1-$2")
        .replace(/([a-z])(\d)/g, "$1-$2")
        .toLowerCase();
    fora[nome] = valor;
  }
  const n = parseInt(tema.colors.bg2.slice(1), 16);
  fora["--bg2-rgb"] = `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
  fora["--on-accent"] = onAccent(tema.colors.accent);
  return fora;
}

const ARQUIVOS = [
  { id: "a", titulo: "App.tsx", sub: "modificado", inicio: <Icone nome="arquivo" /> },
  { id: "b", titulo: "temaIgnis.ts", sub: "novo", inicio: <Icone nome="arquivo" /> },
  { id: "c", titulo: "ui/Icone.tsx", sub: "novo", inicio: <Icone nome="arquivo" /> },
];

function Painel({ tema, claro, modal }: { tema: Theme; claro: boolean; modal?: boolean }) {
  const [escolhido, setEscolhido] = useState("b");
  const [marcado, setMarcado] = useState(true);
  const [ligado, setLigado] = useState(true);
  return (
    <div className="painel" style={{ ...variaveis(tema), background: tema.colors.bg1, color: tema.colors.text }}>
      <FaixaDeTitulo
        titulo="IGNIS"
        sub={tema.name}
        inicio={<Planeta tamanho={22} fundo={claro ? "claro" : "escuro"} />}
        acoes={<NomeIgnis altura={13} />}
      />
      <div className="corpo">
        <TituloDeSecao titulo="Lista e detalhe" descricao="setas movem, Home e End vão às pontas">
          <ListaDetalhe
            rotulo="Arquivos alterados"
            itens={ARQUIVOS}
            escolhido={escolhido}
            aoEscolher={setEscolhido}
          >
            <EstadoDaTela
              variante="carregando"
              titulo="Lendo o arquivo"
              texto="Isto some assim que o conteúdo chega."
              progresso={0.6}
            />
          </ListaDetalhe>
        </TituloDeSecao>

        <TituloDeSecao titulo="Ajustes" miuda>
          <LinhaDeAjuste titulo="Salvar ao sair do campo" descricao="vale para todos os editores abertos">
            {({ idTitulo }) => (
              <Liga
                rotulo="Salvar ao sair do campo"
                rotuloOculto
                aria-labelledby={idTitulo}
                checked={ligado}
                onChange={(e) => setLigado(e.currentTarget.checked)}
              />
            )}
          </LinhaDeAjuste>
          <LinhaDeAjuste titulo="Tamanho do texto" aviso="vale na próxima abertura">
            {({ idTitulo }) => (
              <Seletor
                rotulo="Tamanho do texto"
                rotuloOculto
                aria-labelledby={idTitulo}
                defaultValue="13"
                opcoes={[
                  { valor: "12", rotulo: "12 px" },
                  { valor: "13", rotulo: "13 px" },
                  { valor: "15", rotulo: "15 px" },
                ]}
              />
            )}
          </LinhaDeAjuste>
          <LinhaDeAjuste titulo="Incluir arquivos sem acompanhamento">
            {({ idTitulo }) => (
              <CaixaDeMarcar
                rotulo="Incluir arquivos sem acompanhamento"
                rotuloOculto
                aria-labelledby={idTitulo}
                checked={marcado}
                onChange={(e) => setMarcado(e.currentTarget.checked)}
              />
            )}
          </LinhaDeAjuste>
        </TituloDeSecao>

        <TituloDeSecao titulo="Marcar" miuda>
          <div className="linha">
            <CaixaDeMarcar rotulo="Marcada" defaultChecked />
            <CaixaDeMarcar rotulo="Em parte" meio />
            <CaixaDeMarcar rotulo="Desligada" />
            <CaixaDeMarcar rotulo="Travada" disabled />
          </div>
          <div className="linha">
            <Liga rotulo="Ligado" defaultChecked />
            <Liga rotulo="Desligado" />
          </div>
        </TituloDeSecao>

        <TituloDeSecao titulo="Ícones" miuda>
          <div className="linha icones">
            {(["pasta", "arquivo", "git-branches", "buscar", "ajustes", "painel", "aplicar", "seta-direita"] as const).map(
              (n) => (
                <Icone key={n} nome={n} rotulo={n} />
              ),
            )}
          </div>
        </TituloDeSecao>

        <TituloDeSecao titulo="Estado da tela" miuda>
          <div className="dois">
            <EstadoDaTela variante="vazio" icone="pasta" titulo="Nada por aqui" texto="Nenhuma alteração para mostrar." />
            <EstadoDaTela variante="erro" icone="erro" titulo="Não deu" texto="O comando voltou com erro 128." />
          </div>
        </TituloDeSecao>

        <TituloDeSecao titulo="Confirmação" miuda>
          <Confirmacao
            aberto={!!modal && COM_MODAL}
            titulo="Descartar as alterações?"
            texto="As alterações destes arquivos voltam ao último commit."
            detalhes={["App.tsx", "temaIgnis.ts"]}
            rotuloConfirmar="Descartar"
            perigo
            aoConfirmar={() => {}}
            aoCancelar={() => {}}
          />
        </TituloDeSecao>

        <div className="linha marca">
          <Marca tamanho={22} fundo={claro ? "claro" : "escuro"} />
          {[16, 22, 32, 64].map((t) => (
            <Planeta key={t} tamanho={t} fundo={claro ? "claro" : "escuro"} rotulo={`planeta ${t} px`} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** O grafo de Git com dados inventados: duas branches em andamento, uma juntada, tags e alterações sem commit. */
const HISTORICO = comAlteracoes(
  lerGrafo(
    [
      ["c9", "c7", "HEAD -> feat/carrinho", "feat: carrinho em uma tela"],
      ["c8", "c6", "origin/fix/frete-zerado", "fix: frete zerado no checkout"],
      ["c7", "c5", "origin/feat/carrinho", "refactor: junta resumo e pagamento"],
      ["c6", "c5 c4", "main, origin/main, origin/HEAD, release, tag: v0.3.0", "Merge pull request #4 from loja/feat/aviso"],
      ["c4", "c3", "feat/aviso-de-estoque-com-um-nome-bem-comprido", "feat: avisa quando o produto volta"],
      ["c5", "c3", "develop", "feat: busca de produtos"],
      ["c3", "c2", "tag: v0.2.0", "feat: filtro por categoria"],
      ["c2", "c1", "", "feat: lista de desejos"],
      ["c1", "", "", "Primeiro commit"],
    ]
      .map(([sha, pais, enfeites, assunto], i) => [sha, pais, enfeites, i % 2 ? "Bruno Reis" : "Ana Lima", new Date(Date.now() - i * 5 * 3600000).toISOString(), assunto].join("\x1f"))
      .join("\n"),
  ),
  4,
);

function VitrineDoGrafo() {
  const [escolhido, setEscolhido] = useState<string | null>("c7");
  return (
    <div className="vitrine-grafo">
      <Grafo
        commits={HISTORICO}
        principal={pontaDe(HISTORICO, "main")}
        escolhido={escolhido}
        onEscolher={setEscolhido}
        onAbrirEtiqueta={(_, sha) => setEscolhido(sha)}
        opcoes={(c) => [{ texto: "Copiar SHA", onEscolher: () => void navigator.clipboard.writeText(c.sha) }]}
      />
    </div>
  );
}

const OUTRO = BUILTIN_THEMES.find((t) => t.id === "oceano") ?? BUILTIN_THEMES[0];

const lido = parseThemeJson(temaClaroJson);
if (!lido.ok) throw new Error(`Tema claro de teste: ${lido.error}`);
const CLARO = makeCustom(lido.name, lido.colors, "claro-de-teste");

applyTheme(IGNIS);

createRoot(document.getElementById("raiz")!).render(
  <StrictMode>
    <div className="vitrine">
      <Painel tema={IGNIS} claro={false} modal />
      <Painel tema={OUTRO} claro={false} />
      <Painel tema={CLARO} claro />
    </div>
    <VitrineDoGrafo />
  </StrictMode>,
);
