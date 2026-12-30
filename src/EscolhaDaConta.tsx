// A escolha da conta do IGNIS, na tela de boas-vindas e na dos bots sem pasta.
// Usar sem conta é uma escolha como a outra: ninguém fica preso numa tela de login.
import { useEffect, useRef, useState } from "react";
import { FormularioConta } from "./FormularioConta";
import { useSincronia } from "./sincronia";
import { Botao, Cartao, TextoCortavel } from "./ui";

const SEM_CONTA = "ignis.semConta";
const jaEscolheu = () => {
  try {
    return localStorage.getItem(SEM_CONTA) === "1";
  } catch {
    return true;
  }
};

type Props = {
  /** Na tela dos bots a escolha vem num cartão com título; nas boas-vindas, solta. */
  cartao?: boolean;
  /** O formulário abriu ou fechou: quem mostra a escolha pode dar lugar a ele. */
  onFormulario?: (aberto: boolean) => void;
};

/** Na primeira vez, pergunta se a pessoa quer uma conta. */
export function EscolhaDaConta({ cartao, onFormulario }: Props) {
  const { info } = useSincronia();
  const [escolheu, setEscolheu] = useState(jaEscolheu);
  // Nas boas-vindas o formulário já vem aberto na primeira vez; no cartão, quem abre é o botão.
  const [aberta, setAberta] = useState(() => !cartao && !jaEscolheu());
  // Só o formulário aberto por clique recebe o foco: ao abrir o app, ninguém tira o foco de ninguém.
  const [focar, setFocar] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);
  const avisar = useRef(onFormulario);
  avisar.current = onFormulario;
  useEffect(() => {
    avisar.current?.(aberta);
  }, [aberta]);
  useEffect(() => {
    if (aberta && focar) caixa.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [aberta, focar]);

  const usarSemConta = () => {
    try {
      localStorage.setItem(SEM_CONTA, "1");
    } catch {
      // Pergunta de novo na próxima vez.
    }
    setEscolheu(true);
    setAberta(false);
  };

  if (!info?.nuvem) return null;
  if (info.conta)
    return (
      <p className="muted">
        <TextoCortavel texto={`Você está em ${info.conta.email}.`} />
      </p>
    );

  if (aberta) {
    const formulario = (
      <div className="welcome-conta" ref={caixa}>
        <FormularioConta />
        <Botao bloco onClick={usarSemConta}>
          Usar sem conta
        </Botao>
      </div>
    );
    return cartao ? <Cartao titulo="Conta do IGNIS">{formulario}</Cartao> : formulario;
  }

  if (cartao && !escolheu)
    return (
      <Cartao titulo="Conta do IGNIS">
        <p className="muted">Opcional. Guarda seus bots, anotações e tarefas e leva para outro computador. Não é a conta do Claude.</p>
        <div className="config-acoes">
          <Botao
            tamanho="m"
            onClick={() => {
              setFocar(true);
              setAberta(true);
            }}
          >
            Entrar ou criar conta
          </Botao>
          <Botao tamanho="m" variante="fantasma" onClick={usarSemConta}>
            Usar sem conta
          </Botao>
        </div>
      </Cartao>
    );

  return (
    <Botao
      tamanho="p"
      variante="fantasma"
      onClick={() => {
        setFocar(true);
        setAberta(true);
      }}
    >
      Entrar numa conta
    </Botao>
  );
}
