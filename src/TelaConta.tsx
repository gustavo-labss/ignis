import { useEffect, useState } from "react";
import { FormularioConta } from "./FormularioConta";
import { usePendencias } from "./pendencias";
import { configurarNuvem, excluirConta, lerConta, limparAvisos, sairDaConta, sincronizar, useSincronia, verSaida, type Fora } from "./sincronia";
import { tempoRelativo } from "./tempo";
import { situacaoDaConta } from "./textosDoEnvio";
import { Botao, Campo, Cartao } from "./ui";

const VAI =
  "Anotações, dailies, kanban, skills, bots com função, memória e conversas, tipos de projeto, tema, menus e preferências. As imagens das tarefas e das conversas vão junto e abrem no outro computador.";
const NAO_VAI = "O código dos projetos, a pasta de cada bot, os logins do Chrome deles e qualquer senha ficam só neste computador.";
/** B7 da revisão de segurança: a sincronização nunca apaga imagem, e quem usa precisa saber disso. */
const IMAGENS_FICAM = "Imagens que você remove do IGNIS continuam guardadas na sua conta: um computador que ficou dias sem abrir ainda pode precisar delas. Elas só saem quando você exclui a conta.";

/** Seção "Conta": entrar, o estado da sincronização, sair e excluir. */
export function TelaConta() {
  const { info, entrar } = useSincronia();
  useEffect(() => void lerConta().catch(() => {}), []);
  if (!info) return null;
  if (info.conta) return <ContaAberta email={info.conta.email} computador={info.computador} deNovo={entrar} />;
  return (
    <>
      <p className="ui-nota">Com uma conta, suas coisas ficam guardadas na nuvem e iguais em todos os seus computadores. Sem conta, tudo funciona do mesmo jeito, só neste.</p>
      {info.nuvem ? (
        <Cartao className="conta-cartao">
          <FormularioConta />
        </Cartao>
      ) : null}
      {!info.embutida && <Nuvem pronta={info.nuvem} />}
      <OQueVai />
    </>
  );
}

function OQueVai() {
  return (
    <>
      <h3 className="section-title">O que vai para a conta</h3>
      <p className="ui-nota">{VAI}</p>
      <p className="ui-nota">{NAO_VAI}</p>
      <p className="ui-nota">{IMAGENS_FICAM}</p>
    </>
  );
}

/** Tela 5 do spec 002: o que não coube na conta, pelo nome que o usuário conhece. */
function NaoViajou({ fora }: { fora: Fora[] }) {
  const comoResolver = (f: Fora) =>
    f.motivo === "grande"
      ? `"${f.nome}" passa do limite de tamanho. Ele continua neste computador; reduza ou divida para enviar.`
      : `"${f.nome}" não é texto legível. Salve de novo como texto (UTF-8).`;
  return (
    <div className="conta-avisos">
      <ul>
        {fora.map((f) => (
          <li key={`${f.tipo}-${f.nome}`}>{comoResolver(f)}</li>
        ))}
      </ul>
    </div>
  );
}

function ContaAberta({ email, computador, deNovo }: { email: string; computador: string; deNovo: boolean }) {
  const { fase, mensagem, ultima, avisos, pergunta, fora } = useSincronia();
  // "Suas mudanças estão salvas neste computador" só pode aparecer quando for verdade.
  const naoSalvos = usePendencias();
  const [, setAgora] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setAgora((n) => n + 1), 30_000);
    return () => window.clearInterval(t);
  }, []);
  const [saindo, setSaindo] = useState(false);
  const [erro, setErro] = useState("");
  const situacao = situacaoDaConta({
    pergunta: !!pergunta,
    fase,
    mensagem,
    quando: ultima ? tempoRelativo(new Date(ultima).toISOString()) : null,
    fora: fora.length,
    avisos: avisos.length,
    naoSalvos,
  });

  const sair = async () => {
    setSaindo(true);
    setErro("");
    try {
      await sairDaConta();
    } catch (e) {
      setErro(String(e));
      setSaindo(false);
    }
  };

  return (
    <>
      <Cartao className="conta-cartao">
        <div className="conta-linha">
          <span>
            <b>{email}</b>
            <span className={fase === "erro" ? "ui-nota ui-nota-erro" : "ui-nota"} role="status">
              {situacao}
            </span>
          </span>
          {!deNovo &&
            (pergunta ? (
              <Botao variante="primario" onClick={verSaida}>
                Ver a pergunta
              </Botao>
            ) : (
              <Botao desativado={fase === "sincronizando"} onClick={() => void sincronizar()}>
                Sincronizar agora
              </Botao>
            ))}
        </div>
        {deNovo && <FormularioConta email={email} />}
        {fora.length > 0 && <NaoViajou fora={fora} />}
        {avisos.length > 0 && (
          <div className="conta-avisos">
            <ul>
              {avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
            <Botao tamanho="p" onClick={limparAvisos}>
              Entendi
            </Botao>
          </div>
        )}
      </Cartao>
      <p className="ui-nota">Sincroniza sozinho enquanto o IGNIS está aberto e ao fechar. Este computador aparece como {computador}.</p>
      <OQueVai />
      <h3 className="section-title">Sair</h3>
      <p className="ui-nota">As coisas da conta saem da tela, ficam guardadas neste computador e voltam quando você entrar. Dá para continuar usando sem conta.</p>
      {erro && (
        <p className="ui-nota ui-nota-erro" role="alert">
          {erro}
        </p>
      )}
      <div className="config-acoes">
        <Botao desativado={saindo} onClick={() => void sair()}>
          {saindo ? "Saindo…" : "Sair da conta"}
        </Botao>
      </div>
      <Excluir />
    </>
  );
}

function Excluir() {
  const [aberto, setAberto] = useState(false);
  const [senha, setSenha] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const excluir = async () => {
    setOcupado(true);
    setErro("");
    try {
      await excluirConta(senha);
    } catch (e) {
      setErro(String(e) === "SEM_REDE" ? "Sem internet." : String(e));
      setOcupado(false);
    }
  };
  return (
    <>
      <h3 className="section-title">Excluir a conta</h3>
      <p className="ui-nota">Apaga a conta e tudo o que há dela na nuvem, de vez. O que está neste computador continua aqui.</p>
      {aberto && <Campo rotulo="Sua senha, para confirmar" type="password" autoComplete="current-password" value={senha} erro={erro || undefined} onChange={(e) => setSenha(e.target.value)} />}
      <div className="config-acoes">
        {aberto ? (
          <>
            <Botao variante="perigo" desativado={ocupado || !senha} onClick={() => void excluir()}>
              {ocupado ? "Excluindo…" : "Excluir de vez"}
            </Botao>
            <Botao desativado={ocupado} onClick={() => setAberto(false)}>
              Cancelar
            </Botao>
          </>
        ) : (
          <Botao variante="perigo" onClick={() => setAberto(true)}>
            Excluir a conta
          </Botao>
        )}
      </div>
    </>
  );
}

/** Só aparece quando o IGNIS foi compilado sem uma nuvem dentro. */
function Nuvem({ pronta }: { pronta: boolean }) {
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState("");
  const guardar = (t: string) =>
    configurarNuvem(t).then(
      () => {
        setTexto("");
        setErro("");
      },
      (e) => setErro(String(e)),
    );
  return (
    <>
      <h3 className="section-title">Nuvem</h3>
      {pronta ? (
        <div className="config-acoes">
          <Botao tamanho="p" onClick={() => void guardar("")}>
            Trocar a configuração da nuvem
          </Botao>
        </div>
      ) : (
        <>
          <p className="ui-nota">Este IGNIS ainda não tem uma nuvem. Cole aqui o trecho firebaseConfig do seu projeto no Firebase.</p>
          <Campo multilinha rows={6} className="config-json" rotulo="Configuração do Firebase" rotuloOculto placeholder={'apiKey: "…",\nprojectId: "…"'} value={texto} erro={erro || undefined} onChange={(e) => setTexto(e.target.value)} />
          <div className="config-acoes">
            <Botao desativado={!texto.trim()} onClick={() => void guardar(texto)}>
              Usar esta nuvem
            </Botao>
          </div>
        </>
      )}
    </>
  );
}
