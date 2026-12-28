import { useCallback, useEffect, useState, type FormEvent } from "react";
import { criarConta, emailConfirmado, entrarNaConta, redefinirSenha, reenviarConfirmacao, usarConta } from "./sincronia";
import { Botao, Campo, MenuSegmentado } from "./ui";
import "./Conta.css";

type Modo = "entrar" | "criar";
const MODOS: { id: Modo; rotulo: string }[] = [
  { id: "entrar", rotulo: "Entrar" },
  { id: "criar", rotulo: "Criar conta" },
];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const senhaServe = (s: string) => s.length >= 8 && /\p{L}/u.test(s) && /\d/.test(s);
/** De quanto em quanto tempo se confere se o email já foi confirmado. */
const CONFERIR = 5_000;

type Props = {
  /** Email já conhecido, quando é só entrar de novo. */
  email?: string;
  onPronto?: () => void;
};

/** Entrar ou criar conta, confirmar o email e escolher o que fazer com o que já está neste computador. */
export function FormularioConta({ email: conhecido = "", onPronto }: Props) {
  const [modo, setModo] = useState<Modo>("entrar");
  const [passo, setPasso] = useState<"dados" | "confirmar" | "escolher">("dados");
  const [email, setEmail] = useState(conhecido);
  const [senha, setSenha] = useState("");
  const [repetida, setRepetida] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  // Só reclama de um campo depois da primeira tentativa, para não acusar erro em quem ainda está escrevendo.
  const [tentou, setTentou] = useState(false);

  const fazer = async (tarefa: () => Promise<void>) => {
    setOcupado(true);
    setErro("");
    setAviso("");
    try {
      await tarefa();
    } catch (e) {
      setErro(String(e) === "SEM_REDE" ? "Sem internet. Confira a conexão e tente de novo." : String(e));
    } finally {
      setOcupado(false);
    }
  };

  const usar = useCallback(
    async (levar: boolean | null) => {
      if (await usarConta(levar)) {
        setErro("");
        setAviso("");
        setPasso("escolher");
      } else onPronto?.();
    },
    [onPronto],
  );

  const erros = {
    email: !EMAIL.test(email.trim()) ? "Escreva um email válido." : "",
    senha: modo === "criar" ? (senhaServe(senha) ? "" : "Pelo menos 8 caracteres, com letras e números.") : senha ? "" : "Escreva sua senha.",
    repetida: modo === "criar" && repetida !== senha ? "As senhas não são iguais." : "",
  };
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    setTentou(true);
    if (ocupado || Object.values(erros).some(Boolean)) return;
    void fazer(async () => {
      if (modo === "criar") await criarConta(email, senha);
      const confirmado = modo === "entrar" && (await entrarNaConta(email, senha));
      setSenha("");
      setRepetida("");
      if (confirmado) await usar(null);
      else setPasso("confirmar");
    });
  };
  const esqueci = () => {
    if (erros.email) return setErro("Escreva seu email acima e clique de novo.");
    void fazer(async () => {
      await redefinirSenha(email);
      setAviso(`Se houver uma conta com ${email.trim()}, o link para trocar a senha chega em instantes. Olhe também o spam.`);
    });
  };

  // Confirmado pelo link do email, segue sozinho.
  useEffect(() => {
    if (passo !== "confirmar") return;
    let vivo = true;
    const t = window.setInterval(() => {
      emailConfirmado()
        .then(async (sim) => {
          if (sim && vivo) await usar(null);
        })
        .catch(() => {});
    }, CONFERIR);
    return () => {
      vivo = false;
      window.clearInterval(t);
    };
  }, [passo, usar]);

  const recados = (
    <>
      {erro && (
        <p className="ui-nota ui-nota-erro" role="alert">
          {erro}
        </p>
      )}
      {aviso && (
        <p className="ui-nota" role="status">
          {aviso}
        </p>
      )}
    </>
  );

  if (passo === "confirmar") {
    return (
      <div className="conta-form">
        <b>Confirme seu email</b>
        <p>
          Enviamos um link para <b>{email.trim()}</b>. Abra o link e volte aqui: a entrada continua sozinha. Se não chegar, olhe o spam.
        </p>
        {recados}
        <div className="conta-acoes">
          <Botao
            variante="primario"
            desativado={ocupado}
            onClick={() =>
              void fazer(async () => {
                if (await emailConfirmado()) await usar(null);
                else setErro("O email ainda não foi confirmado.");
              })
            }
          >
            Já confirmei
          </Botao>
          <Botao
            desativado={ocupado}
            onClick={() =>
              void fazer(async () => {
                await reenviarConfirmacao();
                setAviso("Link enviado de novo.");
              })
            }
          >
            Enviar de novo
          </Botao>
          <Botao variante="fantasma" desativado={ocupado} onClick={() => setPasso("dados")}>
            Usar outro email
          </Botao>
        </div>
      </div>
    );
  }

  if (passo === "escolher") {
    return (
      <div className="conta-form">
        <b>Já há coisas neste computador</b>
        <p>São as anotações, tarefas, skills e bots feitos aqui sem conta. O que fazer com eles?</p>
        {recados}
        <div className="conta-acoes">
          <Botao variante="primario" desativado={ocupado} onClick={() => void fazer(() => usar(true))}>
            Levar para a minha conta
          </Botao>
          <Botao desativado={ocupado} onClick={() => void fazer(() => usar(false))}>
            Deixar separado
          </Botao>
        </div>
        <p className="ui-nota">Separado, eles ficam guardados e voltam quando você sair da conta. Escolha isso se forem de outra pessoa.</p>
      </div>
    );
  }

  return (
    <form className="conta-form" onSubmit={enviar} noValidate>
      {!conhecido && (
        <MenuSegmentado
          rotulo="Conta"
          itens={MODOS}
          valor={modo}
          onMudar={(m) => {
            setModo(m);
            setTentou(false);
            setErro("");
            setAviso("");
          }}
          esticar
        />
      )}
      <Campo rotulo="Email" type="email" autoComplete="username" value={email} readOnly={!!conhecido} erro={(tentou && erros.email) || undefined} onChange={(e) => setEmail(e.target.value)} />
      <Campo
        rotulo="Senha"
        type="password"
        autoComplete={modo === "criar" ? "new-password" : "current-password"}
        value={senha}
        ajuda={modo === "criar" ? "Pelo menos 8 caracteres, com letras e números." : undefined}
        erro={(tentou && erros.senha) || undefined}
        onChange={(e) => setSenha(e.target.value)}
      />
      {modo === "criar" && (
        <Campo rotulo="Repita a senha" type="password" autoComplete="new-password" value={repetida} erro={(tentou && erros.repetida) || undefined} onChange={(e) => setRepetida(e.target.value)} />
      )}
      {recados}
      <div className="conta-acoes">
        <Botao type="submit" variante="primario" desativado={ocupado}>
          {ocupado ? "Aguarde…" : modo === "criar" ? "Criar conta" : "Entrar"}
        </Botao>
        {modo === "entrar" && (
          <Botao variante="fantasma" desativado={ocupado} onClick={esqueci}>
            Esqueci a senha
          </Botao>
        )}
      </div>
    </form>
  );
}
