// Pede o nome de uma branch nova e cria a worktree dela, ao lado do repositório.
import { useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Botao, Campo, Modal } from "../ui";

export function NovaWorktree({ onFechar, onCriada }: { onFechar: () => void; onCriada: () => void }) {
  const [branch, setBranch] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const criar = async (e: FormEvent) => {
    e.preventDefault();
    const nome = branch.trim();
    if (!nome || ocupado) return;
    setOcupado(true);
    setErro(null);
    try {
      await invoke<string>("git_worktree_add", { branch: nome });
      onCriada();
      onFechar();
    } catch (err) {
      setErro(String(err));
      setOcupado(false);
    }
  };

  return (
    <Modal aberto titulo="Nova worktree" largura="p" onFechar={() => !ocupado && onFechar()}>
      <form className="git-nova-worktree" onSubmit={criar}>
        <Campo
          rotulo="Nome da branch nova"
          placeholder="ex.: feat/login"
          autoFocus
          value={branch}
          onChange={(e) => setBranch(e.target.value)}
          disabled={ocupado}
          erro={erro ?? undefined}
          ajuda="Sai da branch principal, numa pasta ao lado do repositório."
        />
        <div className="git-botoes">
          <Botao onClick={onFechar} desativado={ocupado}>
            Cancelar
          </Botao>
          <Botao type="submit" variante="primario" desativado={ocupado || !branch.trim()}>
            {ocupado ? "Criando…" : "Criar"}
          </Botao>
        </div>
      </form>
    </Modal>
  );
}
