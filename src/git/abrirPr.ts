import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";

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
