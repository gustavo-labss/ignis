import { useEffect, useRef, useState } from "react";
import {
  PRINCIPAL,
  cancelarEntrada,
  carregarContas,
  emailValido,
  entrarNaConta,
  mandarCodigo,
  nomeDaConta,
  ouvirEndereco,
  removerConta,
  usarConta,
  useContas,
  type Conta,
} from "./contasClaude";
import { Botao, BotaoIcone, Campo, Cartao, Chip, Icone, ItemLista, Lista, useConfirmacao, type NomeDeIcone } from "./ui";
import "./TelaContasClaude.css";

const AVISO = "Vale para os próximos pedidos. Um terminal já aberto continua na conta em que abriu.";

/** O plano e o login, na segunda linha de cada conta. */
const situacao = (c: Conta): string => {
  const login = c.conectada === null ? "login ainda não conferido" : c.conectada ? "conectada" : "sem login";
  return c.plano ? `${c.plano} · ${login}` : login;
};

const icone = (c: Conta): NomeDeIcone => (c.conectada === null ? "info" : c.conectada ? "ok" : "aviso");

/** Seção "Contas do Claude": as assinaturas deste computador, qual está em uso e o login de cada uma. */
export function TelaContasClaude() {
  const contas = useContas();
  const [erro, setErro] = useState("");
  const [recado, setRecado] = useState("");
  const [conferindo, setConferindo] = useState(false);
  const [ocupada, setOcupada] = useState("");
  const [email, setEmail] = useState("");
  const [erroEmail, setErroEmail] = useState("");
  /** Login em andamento: o id da conta, ou "" quando é uma conta nova. */
  const [entrando, setEntrando] = useState<string | null>(null);
  const [endereco, setEndereco] = useState("");
  const [codigo, setCodigo] = useState("");
  const [mandando, setMandando] = useState(false);
  const cancelado = useRef(false);
  const { confirmar, dialogo } = useConfirmacao();

  // A lista já chega pronta e acompanhada desde a abertura da janela (`acompanharContas`);
  // aqui só falta o endereço do login, que é desta tela.
  useEffect(() => {
    const parada = ouvirEndereco(setEndereco);
    return () => void parada.then((parar) => parar());
  }, []);

  const avisar = (e: unknown) => {
    setRecado("");
    setErro(String(e));
  };

  const usar = async (c: Conta) => {
    setErro("");
    setOcupada(c.id);
    try {
      await usarConta(c.id);
      setRecado(`Agora o IGNIS usa ${nomeDaConta(c)}. ${AVISO}`);
    } catch (e) {
      avisar(e);
    } finally {
      setOcupada("");
    }
  };

  const conferir = async () => {
    setErro("");
    setRecado("");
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
      titulo: "Remover esta conta",
      texto: `O IGNIS sai de ${nomeDaConta(c)} e esquece o login dela neste computador. Quem estava nela passa a usar a conta principal.`,
      rotuloConfirmar: "Remover",
      perigo: true,
    });
    if (!sim) return;
    setErro("");
    setRecado("");
    setOcupada(c.id);
    try {
      const { recado } = await removerConta(c.id);
      if (recado) setRecado(recado);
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
    setErro("");
    setRecado("");
    setErroEmail("");
    setEndereco("");
    setCodigo("");
    cancelado.current = false;
    setEntrando(id);
    try {
      const conta = await entrarNaConta(id, quero);
      setEmail("");
      setRecado(`Pronto: ${nomeDaConta(conta)} entrou. Escolha "Usar" para o IGNIS passar a trabalhar com ela.`);
      await carregarContas().catch(() => {});
    } catch (e) {
      if (!cancelado.current) avisar(e);
    } finally {
      setEntrando(null);
      setEndereco("");
    }
  };

  const cancelar = async () => {
    cancelado.current = true;
    try {
      await cancelarEntrada();
    } catch (e) {
      avisar(e);
    }
    setEntrando(null);
  };

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(endereco);
      setRecado("Endereço copiado. Cole no navegador em que você quer entrar.");
    } catch (e) {
      avisar(e);
    }
  };

  const enviarCodigo = async () => {
    setErro("");
    setMandando(true);
    try {
      await mandarCodigo(codigo.trim());
      setCodigo("");
    } catch (e) {
      avisar(e);
    } finally {
      setMandando(false);
    }
  };

  return (
    <>
      <p className="ui-nota">
        Cada conta do Claude tem o login e o histórico dela. O IGNIS usa a que você escolher aqui. {AVISO}
      </p>
      {!!contas.avisos?.length && (
        <p className="ui-nota ui-nota-erro" role="alert">
          O arquivo settings.json do Claude vale para todas as contas e traz {contas.avisos.join(", ")}. Nas contas
          que você criou aqui o IGNIS não deixa isso passar na frente; na conta principal continua valendo, e com
          ele o gasto pode não ir para a assinatura dela.
        </p>
      )}
      {erro && (
        <p className="ui-nota ui-nota-erro" role="alert">
          {erro}
        </p>
      )}
      {recado && (
        <p className="ui-nota" role="status">
          {recado}
        </p>
      )}
      <Cartao className="contas-cartao">
        <Lista>
          {contas.contas.map((c) => {
            const atual = c.id === contas.emUso;
            const nome = nomeDaConta(c);
            return (
              <ItemLista
                key={c.id}
                titulo={nome}
                sub={situacao(c)}
                inicio={<Icone nome={icone(c)} />}
                fim={
                  <>
                    {atual ? (
                      <Chip texto="Em uso" tom="destaque" />
                    ) : (
                      <Botao tamanho="p" desativado={!!ocupada || conferindo} onClick={() => void usar(c)}>
                        Usar
                      </Botao>
                    )}
                    <Botao tamanho="p" desativado={entrando !== null || !!ocupada} onClick={() => void entrar(c.id)}>
                      Entrar de novo
                    </Botao>
                    <BotaoIcone
                      tamanho="p"
                      rotulo={`Remover ${nome}`}
                      dica={c.id === PRINCIPAL ? "A conta principal é a do próprio computador e não sai daqui." : undefined}
                      desativado={c.id === PRINCIPAL || !!ocupada || entrando !== null}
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
      {entrando === null ? (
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
            <Botao variante="primario" desativado={!!ocupada || conferindo} onClick={() => void entrar("")}>
              Adicionar conta
            </Botao>
            <Botao desativado={conferindo || !!ocupada} onClick={() => void conferir()}>
              {conferindo ? "Conferindo…" : "Conferir o login de todas"}
            </Botao>
          </div>
          {conferindo && (
            <p className="ui-nota" role="status">
              Perguntando ao Claude o login de cada conta. Demora alguns segundos.
            </p>
          )}
        </>
      ) : (
        <>
          <h3 className="section-title">{entrando ? "Entrando de novo" : "Entrando numa conta nova"}</h3>
          <p className="ui-nota">Abra o endereço no navegador e entre. Se ele mostrar um código, cole aqui embaixo.</p>
          <Cartao className="contas-login">
            <p className="contas-endereco">{endereco || "Preparando o endereço…"}</p>
            <div className="config-acoes">
              <Botao variante="primario" desativado={!endereco} onClick={() => void copiar()}>
                Copiar endereço
              </Botao>
              <Botao onClick={() => void cancelar()}>Cancelar</Botao>
            </div>
            <div className="contas-codigo-linha">
              <Campo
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
      {dialogo}
    </>
  );
}
