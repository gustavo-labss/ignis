import { useCallback, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { isoDate } from "./board";
import type { ArquivoMd, Colecao, Recebido } from "./colecoes";
import { Botao } from "./ui";

const MD = [{ name: "Markdown", extensions: ["md"] }];
const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function resumo(r: Record<Recebido, number>): string {
  const partes = [
    r.novo && contar(r.novo, "novo", "novos"),
    r.juntado && contar(r.juntado, "juntado ao que já havia", "juntados ao que já havia"),
    r.igual && contar(r.igual, "já existia igual", "já existiam iguais"),
    r.ignorado && contar(r.ignorado, "ignorado", "ignorados"),
  ].filter(Boolean);
  return partes.length ? `Importado: ${partes.join(", ")}.` : "Nenhum arquivo .md encontrado.";
}

/** Exportar (um ou todos) e importar os .md de uma coleção, com o aviso do resultado. */
export function useTroca(colecao: Colecao, onMudou: () => void) {
  const [aviso, setAviso] = useState<{ erro: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  // Só uma troca por vez; o que ela devolver vira o aviso (null = a pessoa cancelou).
  const rodar = useCallback(async (tarefa: () => Promise<string | null>) => {
    setOcupado(true);
    try {
      const texto = await tarefa();
      if (texto) setAviso({ erro: false, texto });
    } catch (e) {
      setAviso({ erro: true, texto: String(e) });
    } finally {
      setOcupado(false);
    }
  }, []);

  const exportarUm = (item: ArquivoMd) =>
    rodar(async () => {
      const path = await save({ defaultPath: `${item.nome.split("/").pop()}.md`, filters: MD });
      return path && `Exportado para ${await invoke<string>("md_export_one", { path, text: item.texto })}`;
    });

  const exportarTudo = () =>
    rodar(async () => {
      const files = (await colecao.listar()).map(({ nome, texto }) => ({ nome, texto }));
      if (!files.length) return "Não há nada para exportar.";
      const folder = await open({ directory: true });
      if (typeof folder !== "string") return null;
      const agora = new Date();
      const hora = agora.toTimeString().slice(0, 5).replace(":", "h");
      const pasta = await invoke<string>("md_export_all", { folder, name: `Icarus ${colecao.nome} ${isoDate(agora)} ${hora}`, files });
      return `${contar(files.length, "arquivo exportado", "arquivos exportados")} para ${pasta}`;
    });

  const importar = (pasta: boolean) =>
    rodar(async () => {
      const escolha = await open(pasta ? { directory: true } : { multiple: true, filters: MD });
      if (!escolha) return null;
      const arquivos = await invoke<ArquivoMd[]>("md_import", { paths: [escolha].flat() });
      const total: Record<Recebido, number> = { novo: 0, juntado: 0, igual: 0, ignorado: 0 };
      try {
        // Um por vez: cada um confere o que já existe, inclusive o que acabou de entrar.
        for (const a of arquivos) total[await colecao.receber(a)]++;
      } finally {
        onMudou();
      }
      return resumo(total);
    });

  const botoes = (
    <>
      <Botao desativado={ocupado} onClick={() => importar(false)}>
        Importar arquivos
      </Botao>
      <Botao desativado={ocupado} onClick={() => importar(true)}>
        Importar pasta
      </Botao>
      <Botao desativado={ocupado} onClick={exportarTudo}>
        Exportar tudo
      </Botao>
    </>
  );
  const nota = aviso && (
    <p className={aviso.erro ? "ui-nota ui-nota-erro" : "ui-nota"} role={aviso.erro ? "alert" : "status"}>
      {aviso.texto}
    </p>
  );
  return { botoes, nota, exportarUm, ocupado };
}
