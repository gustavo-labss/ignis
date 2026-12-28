import { invoke } from "@tauri-apps/api/core";
import { detectEol, withEol } from "./platform";

/** `content` e `saved` usam sempre \n; `disco` é o texto exato lido do arquivo, com a quebra de linha dele. */
export type Aberto = { path: string; name: string; content: string; saved: string; disco: string };
export type Conflito = "alterado" | "apagado";
export type EscolhaConflito = "minha" | "disco" | "cancelar";

export type Gravacao =
  | { tipo: "salvo"; conteudo: string; disco: string }
  /** O usuário ficou com o disco; `null` quando o arquivo não existe mais. */
  | { tipo: "disco"; conteudo: string | null }
  | { tipo: "cancelado" }
  | { tipo: "erro"; mensagem: string };

export const naoSalvos = <T extends Aberto>(files: T[]): T[] => files.filter((f) => f.content !== f.saved);

/** Reconhece os erros de conflito de `write_file` (veja `gravar` no Rust). */
function conflitoDe(erro: unknown): Conflito | null {
  if (erro === "conflito:alterado") return "alterado";
  if (erro === "conflito:apagado") return "apagado";
  return null;
}

/**
 * Salva sem passar por cima do disco: se ele mudou desde a leitura, pergunta o que fazer.
 * `denovo` avisa que o disco mudou outra vez enquanto a pergunta anterior estava na tela.
 */
export async function gravarArquivo(
  file: Aberto,
  perguntar: (conflito: Conflito, denovo: boolean) => Promise<EscolhaConflito>,
): Promise<Gravacao> {
  const { path } = file;
  // Um arquivo com quebras do Windows (CRLF) continua assim depois de salvo.
  const content = withEol(file.content, detectEol(file.disco));
  const lerDisco = () => invoke<string>("read_file", { path });
  // A versão do disco que autoriza a gravação; `null` quando o arquivo não deve existir.
  let expected: string | null = file.disco;
  try {
    for (let denovo = false; ; denovo = true) {
      try {
        await invoke("write_file", { path, content, expected });
        return { tipo: "salvo", conteudo: file.content, disco: content };
      } catch (e) {
        const conflito = conflitoDe(e);
        if (!conflito) throw e;
        // Lida antes de perguntar: "Manter a minha versão" só substitui o que existia na hora da pergunta.
        const visto: string | null = conflito === "apagado" ? null : await lerDisco();
        const escolha = await perguntar(conflito, denovo);
        if (escolha === "cancelar") return { tipo: "cancelado" };
        if (escolha === "disco") {
          return { tipo: "disco", conteudo: await lerDisco().catch((erro) => {
            if (conflito === "apagado") return null;
            throw erro;
          }) };
        }
        expected = visto;
      }
    }
  } catch (e) {
    return { tipo: "erro", mensagem: String(e) };
  }
}
