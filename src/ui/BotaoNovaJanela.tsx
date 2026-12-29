import { BotaoIcone } from "./BotaoIcone";
import type { Tamanho } from "./Botao";
import { Icone } from "./Icone";

/** Leva a tela para a janela dela. Não aparece onde isso não faz sentido (ela já está na janela dela). */
export function BotaoNovaJanela({ onClick, rotulo = "Abrir em outra janela", tamanho = "p" }: { onClick?: () => void; rotulo?: string; tamanho?: Tamanho }) {
  return onClick ? <BotaoIcone rotulo={rotulo} tamanho={tamanho} icone={<Icone nome="abrir-externo" />} onClick={onClick} /> : null;
}
