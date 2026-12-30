// O envio de quando o app está fechando, sem tela nenhuma: ele repete enquanto o usuário escreve durante
// o próprio envio. Quem mostra as janelas é ModalDeEnvio; aqui fica só a decisão, para poder ser provada.
import { liberarJanelas } from "./entreJanelas";
import { antesDeFechar, oQueNaoGravou, sincronia, sincronizar } from "./sincronia";

/** Quantas vezes o envio recomeça por causa do que foi escrito durante o próprio envio. */
export const VEZES = 3;

/** O que fazer quando o envio termina. `fechar`: pode fechar; as outras são janelas. */
export type Passo =
  | { tela: "fechar" }
  | { tela: "pergunta" }
  | { tela: "falha"; mensagem: string; entrar: boolean }
  | { tela: "disco"; motivos: string[] };

/**
 * Envia e, se algo ficou de fora, envia de novo. Um envio que já estava em curso juntou os arquivos antes
 * da última mudança: sem esta volta, a última palavra escrita ficaria só neste computador.
 * `ativo` diz se esta tentativa ainda vale (o usuário pode ter voltado ao IGNIS ou fechado). Com ela
 * abandonada, devolve `null` e ninguém mexe na tela.
 */
export async function enviarAteAcabar(ativo: () => boolean, vez = 1): Promise<Passo | null> {
  const ok = await sincronizar();
  if (!ativo()) return null;
  if (!ok) {
    const { mensagem, entrar, pergunta } = sincronia();
    return pergunta ? { tela: "pergunta" } : { tela: "falha", mensagem: mensagem || "Não consegui enviar.", entrar };
  }
  // As janelas separadas também gravam o que falta: `antesDeFechar` só conhece as telas desta janela.
  await liberarJanelas("gravar");
  const plano = await antesDeFechar();
  if (!ativo()) return null;
  if (plano === "disco") return { tela: "disco", motivos: oQueNaoGravou() };
  if (plano === "pergunta") return { tela: "pergunta" };
  // No limite para de insistir na conta: o resto já está gravado aqui e vai na próxima abertura.
  if (plano === "enviar" && vez < VEZES) return enviarAteAcabar(ativo, vez + 1);
  return { tela: "fechar" };
}
