// Registro das telas que abrem no meio como aba do dock central, fora os ícones fixos do menu principal.
//
// Para registrar uma tela nova, acrescente uma entrada em
// `TELAS` com id, título, ícone e `montar`; a aba no dock, o voltar e o fechar já vêm prontos.
import type { ReactNode } from "react";
import { Configuracoes, ehSecao } from "./Configuracoes";
import { TelaConsumo } from "./consumo/Consumo";
import { Icone } from "./ui";

/** O que a janela principal empresta a uma tela do registro. */
export type ContextoDaTela = {
  /** Pasta aberta, ou `null` sem nenhuma. */
  root: string | null;
  /** Muda quando a pasta é relida. */
  versao: number;
  /** Que parte da tela mostrar (a seção, nas Configurações); vazio para a inicial. */
  parte: string;
  onParte: (parte: string) => void;
  onStatus: (msg: string) => void;
  /** Fecha a aba desta tela: o × , o Delete e o "Fechar" do menu. */
  onFechar: () => void;
  /** Sai desta tela e volta para a de antes, mantendo a aba aberta (o botão "Voltar"). */
  onVoltar: () => void;
  /**
   * A tela avisa que tem (ou deixou de ter) alteração que se perde ao fechar: a aba ganha o ponto e
   * fechar passa a perguntar. Mande a frase do que se perde, `true` para a frase padrão, `false` quando salvar.
   */
  onNaoSalvo: (aviso: string | boolean) => void;
  /** Relê a pasta aberta. */
  recarregar: () => void;
  /** Entraram anotações ou dailies por importação. */
  onImportou: () => void;
};

export type TelaDoRegistro = {
  id: string;
  titulo: string;
  icone: ReactNode;
  montar: (contexto: ContextoDaTela) => ReactNode;
};

const TELAS = [
  {
    id: "config",
    titulo: "Configurações",
    icone: <Icone nome="ajustes" />,
    montar: (c: ContextoDaTela) => (
      <Configuracoes
        secao={ehSecao(c.parte) ? c.parte : "temas"}
        onSecao={c.onParte}
        onVoltar={c.onVoltar}
        root={c.root}
        version={c.versao}
        onPerfis={c.recarregar}
        onImportou={c.onImportou}
        onNaoSalvo={c.onNaoSalvo}
      />
    ),
  },
  {
    id: "consumo",
    titulo: "Consumo do Claude",
    icone: <Icone nome="grafico" />,
    montar: (c: ContextoDaTela) => <TelaConsumo onStatus={c.onStatus} />,
  },
] as const satisfies readonly TelaDoRegistro[];

/** Id de uma tela do registro. */
export type TelaRegistradaId = (typeof TELAS)[number]["id"];

export const TELAS_DO_REGISTRO: readonly TelaDoRegistro[] = TELAS;

export const ehTelaRegistrada = (id: string): id is TelaRegistradaId => TELAS.some((t) => t.id === id);

export const telaRegistrada = (id: string): TelaDoRegistro | null => TELAS_DO_REGISTRO.find((t) => t.id === id) ?? null;
