// Telas de "lista à esquerda, detalhe à direita" (Bots, Anotações, Configurações): a largura da
// lista é do usuário, e fica lembrada. Mora aqui para a ligação em cada tela ser de duas linhas.
import { Divisoria } from "./ui";
import { LISTA, gradeDaLista, useLarguras } from "./larguras";

/**
 * @param onde nome da tela, para guardar a largura; `automatica` é o que vale sem escolha,
 * sempre uma variável do CSS da tela, para a medida continuar morando no CSS.
 */
export function useLarguraDaLista(onde: string, min: number, max: number, automatica: string, oQue = "da lista") {
  const largura = useLarguras(onde, [LISTA], min, max);
  return {
    /** Vai no elemento da grade. */
    estilo: { gridTemplateColumns: gradeDaLista(largura.larguras, automatica, min) },
    /** Vai logo depois da lista, como irmã dela. */
    alca: (
      <Divisoria
        rotulo={`Largura ${oQue}`}
        largura={largura.larguras[LISTA]}
        min={min}
        max={max}
        onMudar={(px) => largura.ajustar(LISTA, px)}
        onSoltar={(px) => largura.guardar(LISTA, px)}
        onAuto={() => largura.automatico(LISTA)}
      />
    ),
  };
}
