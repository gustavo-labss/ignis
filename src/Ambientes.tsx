import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { MenuSegmentado } from "./ui";

/** Ambiente do repositório (`git_envs`): dev, release/homologação ou main/produção. */
export type Ambiente = { id: string; label: string; name: string };

const DESCRICAO: Record<string, string> = { dev: "desenvolvimento", release: "homologação", main: "produção" };
export const descricaoDoAmbiente = (id: string) => DESCRICAO[id] ?? "";

/** Escolha do ambiente. `todos` acrescenta a opção que mostra os três juntos. */
export function MenuAmbientes({
  ambientes,
  valor,
  todos,
  onMudar,
}: {
  ambientes: Ambiente[];
  valor: string;
  todos?: boolean;
  onMudar: (id: string) => void;
}) {
  const itens = [...(todos ? [{ id: "todos", rotulo: "Todos" }] : []), ...ambientes.map((a) => ({ id: a.id, rotulo: a.label }))];
  return (
    <div className="menu-ambientes">
      <MenuSegmentado rotulo="Ambiente" itens={itens} valor={valor} onMudar={onMudar} />
    </div>
  );
}

/** Abre no navegador o PR da branch ou, sem PR conhecido, a página dela no servidor. */
export async function abrirPrDaBranch(repo: string, branch: string, onStatus: (msg: string) => void) {
  try {
    const link = await invoke<{ url: string; number: number | null }>("pr_link", { repo, branch });
    await openUrl(link.url);
    onStatus(link.number ? `PR ${link.number} aberto no navegador.` : `Não achei um PR concluído de ${branch}. Abri a branch no servidor.`);
  } catch (e) {
    onStatus(String(e));
  }
}
