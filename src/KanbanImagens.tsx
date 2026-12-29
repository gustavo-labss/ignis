// Imagens das tarefas do Kanban: o botão de anexar e as miniaturas, das guardadas e das que ainda vão ser.
import { useEffect, useState } from "react";
import { CHAVE_DO_KANBAN, nomeDoCaminho, TIPOS_ACEITOS } from "./anexos";
import { Miniaturas } from "./AnexosNaTela";
import { lerImagemDoCard } from "./board";
import { anexar, removerAnexo, type Rascunho } from "./rascunhos";
import { BotaoDeArquivo, Icone } from "./ui";

export const chaveDaNova = (coluna: string) => `${CHAVE_DO_KANBAN}nova:${coluna}`;
export const chaveDoCard = (id: string) => `${CHAVE_DO_KANBAN}card:${id}`;

export function BotaoAnexarImagem({ chave, desativado }: { chave: string; desativado: boolean }) {
  return (
    <BotaoDeArquivo
      rotulo="Anexar imagem"
      dica="Anexar imagem (ou cole com Ctrl+V)"
      tamanho="p"
      desativado={desativado}
      icone={<Icone nome="anexo" />}
      aceita={TIPOS_ACEITOS.join(",")}
      onArquivos={(a) => void anexar(chave, a)}
    />
  );
}

/** O conteúdo das imagens guardadas. A que não abre (veio de outro computador) fica sem. */
function useGuardadas(caminhos: string[]) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const lista = caminhos.join("\n");
  useEffect(() => {
    for (const c of lista ? lista.split("\n") : []) {
      lerImagemDoCard(c).then(
        (url) => setUrls((u) => ({ ...u, [c]: url })),
        () => {},
      );
    }
  }, [lista]);
  return urls;
}

type Props = {
  chave: string;
  rascunho: Rascunho;
  /** Caminhos que o cartão já tem. */
  guardadas?: string[];
  onTirarGuardada?: (indice: number) => void;
};

export function ImagensDaTarefa({ chave, rascunho, guardadas = [], onTirarGuardada }: Props) {
  const urls = useGuardadas(guardadas);
  // Chave negativa é a guardada; as do rascunho começam em 1.
  const todas = [...guardadas.map((c, i) => ({ chave: -i - 1, nome: nomeDoCaminho(c), url: urls[c] ?? "" })), ...rascunho.anexos];
  return (
    <>
      {rascunho.aviso && (
        <p className="error kb-aviso" role="alert">
          {rascunho.aviso}
        </p>
      )}
      <Miniaturas
        bot={chave}
        anexos={todas}
        travado={rascunho.enviando}
        onRemover={(n) => (n < 0 ? onTirarGuardada?.(-n - 1) : removerAnexo(chave, n))}
      />
    </>
  );
}
