import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  comAPasta,
  ondeEsta,
  pastaDaConta,
  prefsQueFaltam,
  resumoDaExportacao,
  resumoDaRestauracao,
  semOLiberado,
  type Barrado,
  type Fora,
  type Relatorio,
  type Restauro,
} from "./espelho";
import { aplicarPrefs, prefsDaqui } from "./prefsDaConta";
import { gravarPendencias, mexerNosDados, useSincronia } from "./sincronia";
import { Botao, Cartao, ItemLista, Lista, useConfirmacao, useMais } from "./ui";

const CHAVE = "ignis.repositorio-dos-dados";

/** O repositório dos dados: a oferta de criar, exportar de novo, restaurar e o que ficou de fora. */
export function TelaEspelho({ onMudou }: { onMudou: () => void }) {
  const conta = useSincronia().info?.conta?.id ?? "sem-conta";
  const [guardado, setGuardado] = useState(() => localStorage.getItem(CHAVE));
  const pasta = pastaDaConta(guardado, conta);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ erro: boolean; texto: string } | null>(null);
  const [barrados, setBarrados] = useState<Barrado[]>([]);
  const [fora, setFora] = useState<Fora[]>([]);
  const { confirmar, dialogo } = useConfirmacao();

  // Uma coisa por vez, e o que der errado aparece na tela.
  const rodar = async (tarefa: () => Promise<void>) => {
    setOcupado(true);
    try {
      await tarefa();
    } catch (e) {
      setAviso({ erro: true, texto: String(e) });
    } finally {
      setOcupado(false);
    }
  };

  const escolher = async () => {
    const escolha = await open({ directory: true });
    return typeof escolha === "string" ? escolha : null;
  };

  /** Sem `destino`, o Rust usa a pasta padrão, dentro dos dados do IGNIS. */
  const exportar = async (destino: string | null) => {
    await gravarPendencias();
    const r = await invoke<Relatorio>("espelho_exportar", { pasta: destino, preferencias: prefsDaqui() });
    const novo = comAPasta(localStorage.getItem(CHAVE), conta, r.pasta);
    localStorage.setItem(CHAVE, novo);
    setGuardado(novo);
    setBarrados(r.barrados);
    setFora(r.fora);
    setAviso(r.aviso ? { erro: true, texto: `${resumoDaExportacao(r)} ${r.aviso}` } : { erro: false, texto: resumoDaExportacao(r) });
  };

  const exportarEmOutra = () =>
    rodar(async () => {
      const destino = await escolher();
      if (destino) await exportar(destino);
    });

  const restaurar = () =>
    rodar(async () => {
      const origem = await escolher();
      if (!origem) return;
      const ok = await confirmar({
        titulo: "Restaurar desta pasta?",
        texto: "Entra só o que não existe neste computador. Nada é substituído nem apagado.",
        detalhes: [origem],
        rotuloConfirmar: "Restaurar",
      });
      if (!ok) return;
      const r = await mexerNosDados(async () => {
        const r = await invoke<Restauro>("espelho_restaurar", { pasta: origem });
        aplicarPrefs(prefsQueFaltam(r.preferencias, prefsDaqui()));
        return r;
      });
      onMudou();
      setBarrados([]);
      setFora(r.fora);
      setAviso({ erro: false, texto: resumoDaRestauracao(r) });
    });

  const liberar = (b: Barrado) =>
    rodar(async () => {
      const ok = await confirmar({
        titulo: "Não é senha nem dado pessoal?",
        texto: "Esta linha passa a ir para o repositório. Se ela mudar, é conferida de novo.",
        detalhes: [`${b.arquivo}, ${ondeEsta(b)}: ${b.trecho}`],
        rotuloConfirmar: "Pode ir",
      });
      if (!ok) return;
      await invoke("espelho_liberar", { arquivo: b.arquivo, marca: b.marca });
      setBarrados((lista) => semOLiberado(lista, b));
      setAviso({ erro: false, texto: "Liberado. Exporte de novo para incluir." });
    });

  return (
    <>
      <h3 className="section-title">Repositório dos dados</h3>
      {pasta ? (
        <p className="ui-nota">Em {pasta}. Exportar atualiza os arquivos .md e registra no Git deste computador. Nada é enviado.</p>
      ) : (
        <p className="ui-nota">
          Quer criar um repositório Git com os seus dados? Bots, memórias, skills, cards e anotações viram arquivos .md numa pasta deste
          computador. Senhas e conversas ficam de fora, e nada é enviado.
        </p>
      )}
      <div className="config-acoes">
        <Botao desativado={ocupado} onClick={() => rodar(() => exportar(pasta))}>
          {pasta ? "Exportar tudo" : "Criar o repositório"}
        </Botao>
        <Botao desativado={ocupado} onClick={exportarEmOutra}>
          {pasta ? "Exportar para outra pasta" : "Criar em outra pasta"}
        </Botao>
        <Botao desativado={ocupado} onClick={restaurar}>
          Restaurar de uma pasta
        </Botao>
      </div>
      {aviso && (
        <p className={aviso.erro ? "ui-nota ui-nota-erro" : "ui-nota"} role={aviso.erro ? "alert" : "status"}>
          {aviso.texto}
        </p>
      )}
      <Barrados lista={barrados} ocupado={ocupado} onLiberar={liberar} />
      <DeFora lista={fora} />
      {dialogo}
    </>
  );
}

function Barrados({ lista, ocupado, onLiberar }: { lista: Barrado[]; ocupado: boolean; onLiberar: (b: Barrado) => void }) {
  const [vistos, mais] = useMais(lista, 8);
  if (!lista.length) return null;
  return (
    <>
      <p className="ui-nota ui-nota-erro">Estes arquivos ficaram de fora porque parecem ter senha ou dado pessoal. Corrija ou libere a linha.</p>
      <Cartao>
        <Lista>
          {vistos.map((b) => (
            <ItemLista
              key={`${b.arquivo} ${b.linha} ${b.marca}`}
              titulo={`${b.arquivo}, ${ondeEsta(b)}`}
              sub={`${b.tipo}: ${b.trecho}`}
              fim={
                <Botao tamanho="p" desativado={ocupado} onClick={() => onLiberar(b)}>
                  Não é segredo
                </Botao>
              }
            />
          ))}
        </Lista>
        {mais}
      </Cartao>
    </>
  );
}

function DeFora({ lista }: { lista: Fora[] }) {
  const [vistos, mais] = useMais(lista, 8);
  if (!lista.length) return null;
  return (
    <>
      <p className="ui-nota">Também ficaram de fora:</p>
      <Cartao>
        <Lista>
          {vistos.map((f) => (
            <ItemLista key={`${f.arquivo} ${f.motivo}`} titulo={f.arquivo} sub={f.motivo} />
          ))}
        </Lista>
        {mais}
      </Cartao>
    </>
  );
}
