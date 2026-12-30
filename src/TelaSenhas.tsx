import { useEffect, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Botao, BotaoIcone, Campo, Cartao, Icone, ItemLista, Lista, useConfirmacao } from "./ui";

/** O nome é o da variável: o que se digita já vira maiúscula, com _ no lugar de espaço e traço. */
const comoVariavel = (texto: string) => texto.toUpperCase().replace(/[\s-]/g, "_");

/** Guardar, trocar e apagar senhas. O valor só vai, nunca volta. */
export function TelaSenhas() {
  const [nomes, setNomes] = useState<string[] | null>(null);
  const [nome, setNome] = useState("");
  const [valor, setValor] = useState("");
  const [erro, setErro] = useState("");
  const [gravando, setGravando] = useState(false);
  const { confirmar, dialogo } = useConfirmacao();

  const reler = () =>
    invoke<string[]>("senhas_listar")
      .then(setNomes)
      .catch((e) => setErro(String(e)));
  useEffect(() => {
    reler();
  }, []);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!nome || !valor || gravando) return;
    const troca = { titulo: `Trocar ${nome}?`, texto: "A senha guardada com esse nome é substituída.", rotuloConfirmar: "Trocar", perigo: true };
    if (nomes?.includes(nome) && !(await confirmar(troca))) return;
    setGravando(true);
    try {
      await invoke("senha_guardar", { nome, valor });
      setNome("");
      setValor("");
      setErro("");
      await reler();
    } catch (falha) {
      setErro(String(falha));
    } finally {
      setGravando(false);
    }
  };

  const apagar = async (alvo: string) => {
    const pedido = { titulo: `Apagar ${alvo}?`, texto: "A senha sai do cofre do sistema e não dá para recuperar.", rotuloConfirmar: "Apagar", perigo: true };
    if (!(await confirmar(pedido))) return;
    try {
      await invoke("senha_apagar", { nome: alvo });
      setErro("");
      await reler();
    } catch (falha) {
      setErro(String(falha));
    }
  };

  return (
    <>
      <p className="ui-nota">
        Ficam no cofre do sistema, só neste computador. Depois de guardada, a senha não aparece de novo. Os bots ainda não recebem
        estas senhas.
      </p>
      <form className="config-senha" onSubmit={guardar}>
        <Campo rotulo="Nome da variável" placeholder="BANCO_SENHA" maxLength={64} spellCheck={false} autoComplete="off" value={nome} onChange={(e) => setNome(comoVariavel(e.target.value))} />
        <Campo rotulo="Senha" type="password" autoComplete="new-password" value={valor} onChange={(e) => setValor(e.target.value)} />
        <Botao type="submit" variante="primario" desativado={!nome || !valor || gravando}>
          Guardar
        </Botao>
      </form>
      {erro && (
        <p className="ui-nota ui-nota-erro" role="alert">
          {erro}
        </p>
      )}
      <h3 className="section-title">Guardadas</h3>
      {nomes?.length === 0 && <p className="ui-nota">Nenhuma senha guardada.</p>}
      {!!nomes?.length && (
        <Cartao>
          <Lista>
            {nomes.map((n) => (
              <ItemLista key={n} titulo={n} fim={<BotaoIcone tamanho="p" rotulo={`Apagar ${n}`} icone={<Icone nome="excluir" />} onClick={() => apagar(n)} />} />
            ))}
          </Lista>
        </Cartao>
      )}
      {dialogo}
    </>
  );
}
