import { useEffect, useRef, useState } from "react";
import {
  PRINCIPAL,
  avisoDoQuePassaNaFrente,
  cancelarLogin,
  carregarContas,
  emailValido,
  entradaAgora,
  entrarEAcompanhar,
  esquecerOLogin,
  esquecerORecadoSolto,
  mandarCodigo,
  nomeDaConta,
  removerConta,
  usarConta,
  useContas,
  useEntrada,
  useRecadoSolto,
  type Conta,
} from "./contasClaude";
import { Botao, BotaoIcone, Campo, Cartao, Chip, Icone, ItemLista, Lista, useConfirmacao, type NomeDeIcone } from "./ui";
import "./TelaContasClaude.css";

const AVISO = "Vale para os próximos pedidos. Um terminal já aberto continua na conta em que abriu.";

/** O plano e o login, na segunda linha de cada conta. */
const situacao = (c: Conta): string => {
  const login = c.conectada === null ? "login ainda não conferido" : c.conectada ? "conectada" : "Desconectada";
  return c.plano ? `${c.plano} · ${login}` : login;
};

const icone = (c: Conta): NomeDeIcone => (c.conectada === null ? "info" : c.conectada ? "ok" : "aviso");

/** Seção "Contas do Claude": as assinaturas deste computador, qual está em uso e o login de cada uma. */
export function TelaContasClaude() {
  const contas = useContas();
  // O login em andamento é do app, não desta tela: sair da seção e voltar o encontra onde estava.
  const entrada = useEntrada();
  const [erro, setErro] = useState("");
  const [recado, setRecado] = useState("");
  // O que o app contou sozinho (a limpeza ao abrir, um login cancelado que deixou outra conta na
  // pasta): fica na tela até a pessoa fazer outra coisa aqui.
  const recadoSolto = useRecadoSolto();
  const [conferindo, setConferindo] = useState(false);
  const [ocupada, setOcupada] = useState("");
  const [email, setEmail] = useState("");
  const [erroEmail, setErroEmail] = useState("");
  const [codigo, setCodigo] = useState("");
  const [mandando, setMandando] = useState(false);
  // O que o cartão do login respondeu: endereço copiado, falha ao copiar, erro ao enviar o
  // código. Fica separado do recado da seção porque aparece lá embaixo, junto do cartão.
  const [doCartao, setDoCartao] = useState({ recado: "", erro: "" });
  const { confirmar, dialogo } = useConfirmacao();

  const entrando = entrada.conta;
  const temLogin = entrando !== null;
  // O cartão já saiu, mas o login anterior ainda está sendo encerrado: começar outro agora só
  // traria "Já há um login em andamento".
  const cancelando = entrada.cancelando;
  const cartaoDoLogin = useRef<HTMLElement>(null);
  const campoDoCodigo = useRef<HTMLInputElement>(null);
  const botaoAdicionar = useRef<HTMLButtonElement>(null);
  /** Por conta, o botão de entrar e o de remover: é para eles que o foco volta depois de agir. */
  const botoesDaConta = useRef<Record<string, { entrar?: HTMLButtonElement | null; remover?: HTMLButtonElement | null }>>({});
  const voltarParaAdicionar = useRef(false);
  /** Quem recebe o foco quando a linha termina de trabalhar; lido só na hora, porque o botão
   *  pode ter acabado de nascer. */
  const focarDepois = useRef<(() => HTMLElement | null | undefined) | null>(null);

  // Ao abrir a seção, o cadastro é lido de novo. Quando ele está no disco e não abre, a lista
  // chegaria vazia e a seção pareceria uma instalação nova, com as contas sumidas: em vez disso a
  // pessoa lê o que houve e onde olhar.
  useEffect(() => {
    void carregarContas().catch((e: unknown) => setErro(String(e)));
  }, []);

  // O botão que receberia o foco ainda está desativado enquanto `ocupada` vale: pedir o foco
  // ali não faz nada e o teclado volta para o começo da página. Então ele é pedido depois.
  useEffect(() => {
    if (ocupada || !focarDepois.current) return;
    const achar = focarDepois.current;
    focarDepois.current = null;
    achar()?.focus();
  }, [ocupada]);

  // Numa janela baixa o cartão do login nasce fora da vista, e quem clicou acha que nada aconteceu.
  useEffect(() => {
    if (!temLogin) {
      // O cartão sai da tela levando junto o que estava com o foco — no fim do login, o campo do
      // código. Sem isto o teclado recomeça do alto da página. Só quando o foco ficou perdido:
      // se a pessoa já clicou em outra coisa, ele fica onde ela pôs.
      const perdido = !document.activeElement || document.activeElement === document.body;
      // Enquanto o login anterior é encerrado, "Adicionar conta" está desativado e não recebe
      // foco: ele é pedido de novo quando o botão volta a valer.
      if ((voltarParaAdicionar.current || perdido) && !cancelando) {
        botaoAdicionar.current?.focus();
        voltarParaAdicionar.current = false;
      }
      setDoCartao({ recado: "", erro: "" });
      return;
    }
    cartaoDoLogin.current?.scrollIntoView({ block: "nearest" });
    campoDoCodigo.current?.focus();
  }, [temLogin, cancelando]);

  const avisar = (e: unknown) => {
    setRecado("");
    setErro(String(e));
  };

  /** Começo de qualquer ação: o que estava escrito na tela era da ação anterior. */
  const limpar = () => {
    setErro("");
    setRecado("");
    esquecerORecadoSolto();
    setDoCartao({ recado: "", erro: "" });
    esquecerOLogin();
  };

  const usar = async (c: Conta) => {
    limpar();
    setOcupada(c.id);
    try {
      await usarConta(c.id);
      setRecado(`Agora o IGNIS usa ${nomeDaConta(c)}. ${AVISO}`);
      // O botão "Usar" sai da linha ao ser clicado: sem isto o foco cairia no corpo da página.
      focarDepois.current = () => botoesDaConta.current[c.id]?.entrar;
    } catch (e) {
      avisar(e);
    } finally {
      setOcupada("");
    }
  };

  const conferir = async () => {
    limpar();
    setConferindo(true);
    try {
      // Abrir e conferir é também quando o IGNIS limpa o login que sobrou de uma tentativa que
      // não terminou. Quando sobrar algo para a pessoa fazer, o recado vem junto.
      const { recado } = await carregarContas(true);
      if (recado) setRecado(recado);
    } catch (e) {
      avisar(e);
    } finally {
      setConferindo(false);
    }
  };

  const remover = async (c: Conta) => {
    const sim = await confirmar({
      titulo: "Remover conta?",
      texto: `O IGNIS sai de ${nomeDaConta(c)} e esquece o login neste computador. Se ela estiver em uso, o IGNIS volta para a conta principal. Os bots fixados nela passam a usar a conta em uso. As conversas continuam.`,
      rotuloConfirmar: "Remover",
      perigo: true,
    });
    if (!sim) {
      botoesDaConta.current[c.id]?.remover?.focus();
      return;
    }
    limpar();
    setOcupada(c.id);
    try {
      const { recado } = await removerConta(c.id);
      if (recado) setRecado(recado);
      // A linha inteira sai da lista: o foco iria para o corpo da página.
      focarDepois.current = () => botaoAdicionar.current;
    } catch (e) {
      avisar(e);
    } finally {
      setOcupada("");
    }
  };

  /** Começa o login no navegador: `id` vazio cria uma conta nova. */
  const entrar = async (id: string) => {
    const quero = id ? "" : email.trim();
    if (!emailValido(quero)) {
      setErroEmail("Escreva um e-mail como nome@exemplo.com, ou deixe em branco.");
      return;
    }
    // O login da principal é o do Claude Code deste computador: entrar de novo aqui troca também
    // o do terminal, e quem só queria consertar a conta do IGNIS precisa saber disso antes.
    if (id === PRINCIPAL) {
      const sim = await confirmar({
        titulo: "Entrar de novo na conta principal?",
        texto:
          "A conta principal é o login do Claude Code deste computador, o mesmo do seu terminal. Entrando de novo, o terminal passa a usar a conta em que você entrar agora. As outras contas do IGNIS não mudam.",
        rotuloConfirmar: "Entrar de novo",
      });
      if (!sim) {
        botoesDaConta.current[id]?.entrar?.focus();
        return;
      }
    }
    limpar();
    setErroEmail("");
    setCodigo("");
    await entrarEAcompanhar(id, quero);
    if (!entradaAgora().erro) setEmail("");
  };

  const cancelar = async () => {
    voltarParaAdicionar.current = true;
    try {
      await cancelarLogin();
    } catch (e) {
      avisar(e);
    }
  };

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(entrada.endereco);
      setDoCartao({ recado: "Endereço copiado. Cole no navegador em que você quer entrar.", erro: "" });
    } catch {
      // O que o navegador responde aqui é sempre em inglês e só fala de permissão da área de
      // transferência: o caminho que resolve é selecionar o endereço na mão.
      setDoCartao({ recado: "", erro: "Não consegui copiar. Selecione o endereço acima e copie com ⌘C (ou Ctrl+C)." });
    }
  };

  const enviarCodigo = async () => {
    setDoCartao({ recado: "", erro: "" });
    setMandando(true);
    try {
      await mandarCodigo(codigo.trim());
      setCodigo("");
    } catch (e) {
      setDoCartao({ recado: "", erro: String(e) });
    } finally {
      setMandando(false);
    }
  };

  return (
    <>
      <p className="ui-nota">Cada conta do Claude tem o login e o consumo dela. As conversas são as mesmas. {AVISO}</p>
      {avisoDoQuePassaNaFrente(contas).map((paragrafo, i) => (
        <p key={paragrafo} className="ui-nota ui-nota-erro" role={i === 0 ? "alert" : undefined}>
          {paragrafo}
        </p>
      ))}
      {erro && (
        <p className="ui-nota ui-nota-erro" role="alert">
          {erro}
        </p>
      )}
      {(recado || recadoSolto) && (
        <p className="ui-nota" role="status">
          {recado || recadoSolto}
        </p>
      )}
      <Cartao className="contas-cartao">
        <Lista>
          {contas.contas.map((c) => {
            const atual = c.id === contas.emUso;
            const nome = nomeDaConta(c);
            const semLogin = c.conectada === false;
            const botoes = (botoesDaConta.current[c.id] ??= {});
            return (
              <ItemLista
                key={c.id}
                titulo={nome}
                sub={situacao(c)}
                subComErro={semLogin}
                inicio={<Icone nome={icone(c)} />}
                fim={
                  <>
                    {atual ? (
                      <Chip texto="Em uso" tom="destaque" />
                    ) : (
                      // Sem login, "Usar" só levaria a uma parada no primeiro pedido: o caminho é entrar.
                      !semLogin && (
                        <Botao tamanho="p" desativado={!!ocupada || conferindo} onClick={() => void usar(c)}>
                          Usar
                        </Botao>
                      )
                    )}
                    <Botao
                      ref={(b) => void (botoes.entrar = b)}
                      tamanho="p"
                      variante={semLogin ? "primario" : "padrao"}
                      desativado={temLogin || cancelando || !!ocupada}
                      onClick={() => void entrar(c.id)}
                    >
                      {semLogin ? "Entrar" : "Entrar de novo"}
                    </Botao>
                    <BotaoIcone
                      ref={(b) => void (botoes.remover = b)}
                      tamanho="p"
                      rotulo={`Remover ${nome}`}
                      dica={c.id === PRINCIPAL ? "A conta principal é a do próprio computador e não sai daqui." : undefined}
                      desativado={c.id === PRINCIPAL || !!ocupada || temLogin}
                      icone={<Icone nome="excluir" />}
                      onClick={() => void remover(c)}
                    />
                  </>
                }
              />
            );
          })}
        </Lista>
      </Cartao>
      {!temLogin ? (
        <>
          <h3 className="section-title">Adicionar uma conta</h3>
          <p className="ui-nota">O Claude abre no navegador. Entre na conta que quiser e volte para cá.</p>
          <Campo
            className="contas-email"
            rotulo="E-mail da conta (opcional)"
            type="email"
            autoComplete="off"
            spellCheck={false}
            placeholder="nome@exemplo.com"
            value={email}
            ajuda="Só para o navegador já começar na conta certa."
            erro={erroEmail || undefined}
            onChange={(e) => {
              setEmail(e.target.value);
              setErroEmail("");
            }}
          />
          <div className="config-acoes">
            <Botao
              ref={botaoAdicionar}
              variante="primario"
              desativado={!!ocupada || conferindo || cancelando}
              onClick={() => void entrar("")}
            >
              {cancelando ? "Cancelando…" : "Adicionar conta"}
            </Botao>
            <Botao desativado={conferindo || !!ocupada || cancelando} onClick={() => void conferir()}>
              {conferindo ? "Conferindo…" : "Conferir o login de todas"}
            </Botao>
          </div>
          {conferindo && (
            <p className="ui-nota" role="status">
              Perguntando ao Claude o login de cada conta. Demora alguns segundos.
            </p>
          )}
          {cancelando && (
            <p className="ui-nota" role="status">
              Encerrando o login no Claude Code. Demora alguns segundos; depois dá para começar outro.
            </p>
          )}
        </>
      ) : (
        <>
          <h3 className="section-title">{entrando ? "Entrando de novo" : "Entrando numa conta nova"}</h3>
          <p className="ui-nota">
            Entre no navegador com a conta que quer usar aqui. Se ele abrir em outra conta, copie o endereço e abra numa
            janela anônima. Se aparecer um código, cole aqui embaixo.
          </p>
          <Cartao className="contas-login" ref={cartaoDoLogin}>
            <p className="contas-endereco" role="status">
              {entrada.endereco || "Abrindo o navegador…"}
            </p>
            <div className="config-acoes">
              <Botao variante="primario" desativado={!entrada.endereco} onClick={() => void copiar()}>
                Copiar endereço
              </Botao>
              <Botao onClick={() => void cancelar()}>Cancelar</Botao>
            </div>
            <div className="contas-codigo-linha">
              <Campo
                ref={campoDoCodigo}
                className="contas-codigo"
                rotulo="Código do navegador"
                autoComplete="off"
                spellCheck={false}
                value={codigo}
                onChange={(e) => setCodigo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && codigo.trim() && !mandando) void enviarCodigo();
                }}
              />
              <Botao desativado={!codigo.trim() || mandando} onClick={() => void enviarCodigo()}>
                {mandando ? "Enviando…" : "Enviar o código"}
              </Botao>
            </div>
          </Cartao>
        </>
      )}
      {/* O que o login deixou fica aqui embaixo, junto do cartão: no alto da seção, numa janela
          baixa, ninguém vê. Sai da tela no clique seguinte. */}
      {doCartao.erro && (
        <p className="ui-nota ui-nota-erro" role="alert">
          {doCartao.erro}
        </p>
      )}
      {doCartao.recado && (
        <p className="ui-nota" role="status">
          {doCartao.recado}
        </p>
      )}
      {entrada.erro && (
        <p className="ui-nota ui-nota-erro" role="alert">
          {entrada.erro}
        </p>
      )}
      {entrada.recado && (
        <p className="ui-nota" role="status">
          {entrada.recado}
        </p>
      )}
      {dialogo}
    </>
  );
}
