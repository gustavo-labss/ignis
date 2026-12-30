// O cartão em digitação que nasce no topo da coluna quando se aperta o + do título dela.
// Fica num arquivo só dele porque é a única parte do Kanban com estado próprio (texto, imagens
// coladas e o aviso de que falta o título); o quadro só diz em que coluna ele está aberto.
import { useEffect, useRef, useState } from "react";
import { useColarESoltar } from "./AnexosNaTela";
import { gravarImagemDoCard } from "./board";
import type { Card } from "./board";
import { BotaoAnexarImagem, ImagensDaTarefa, chaveDaNova } from "./KanbanImagens";
import * as prioridade from "./prioridade";
import { guardarAnexos, mudarRascunho, useRascunhoDoBot } from "./rascunhos";
import { Botao, Campo, Seletor } from "./ui";

type Props = {
  /** A coluna em que o cartão vai nascer; também é a chave das imagens coladas. */
  coluna: string;
  rotuloDaColuna: string;
  onCriar: (titulo: string, anexos: string[], prioridade: Pick<Card, "prioridade">) => void;
  onFechar: () => void;
  /** Avisa o quadro quando há algo escrito ou colado aqui, para o + de outra coluna não o apagar. */
  onConteudo?: (tem: boolean) => void;
  /** Muda de número quando o quadro quer trazer o cursor de volta para este cartão. */
  foco?: number;
};

/** Há algo aqui que se perderia ao fechar: o que foi digitado ou o que foi colado. */
export const temConteudo = (titulo: string, anexos: readonly unknown[]) => !!titulo.trim() || anexos.length > 0;

/**
 * O que o + de uma coluna faz quando já existe um cartão em digitação em outra. Trocar de coluna
 * jogaria fora o escrito e as imagens coladas, então, havendo rascunho, só o cursor volta para ele.
 */
export const aoApertarOMais = (criando: string | null, coluna: string, temRascunho: boolean): "focar" | "trocar" =>
  criando && criando !== coluna && temRascunho ? "focar" : "trocar";

export function NovoCartao({ coluna, rotuloDaColuna, onCriar, onFechar, onConteudo, foco = 0 }: Props) {
  const [titulo, setTitulo] = useState("");
  const [qual, setQual] = useState(prioridade.SEM);
  const chave = chaveDaNova(coluna);
  const rascunho = useRascunhoDoBot(chave);
  const { area, soltando } = useColarESoltar(chave, !rascunho.enviando);
  const caixa = useRef<HTMLFormElement>(null);
  // Fechou sem criar: o que foi colado e não guardado é descartado.
  useEffect(() => () => mudarRascunho(chave, { anexos: [], aviso: "" }), [chave]);
  // Clicar fora fecha só o que está vazio: o que foi escrito ou colado continua esperando.
  const vazio = useRef(true);
  const temAlgo = temConteudo(titulo, rascunho.anexos);
  vazio.current = !temAlgo;
  useEffect(() => {
    onConteudo?.(temAlgo);
  }, [temAlgo, onConteudo]);
  useEffect(() => () => onConteudo?.(false), [onConteudo]);
  // O + de outra coluna não troca o cartão em digitação: ele traz o cursor de volta para cá.
  useEffect(() => {
    if (foco) caixa.current?.querySelector("input")?.focus();
  }, [foco]);
  useEffect(() => {
    const fora = (e: PointerEvent) => {
      if (vazio.current && !caixa.current?.contains(e.target as Node)) onFechar();
    };
    document.addEventListener("pointerdown", fora);
    return () => document.removeEventListener("pointerdown", fora);
  }, [onFechar]);

  const criar = async () => {
    if (!titulo.trim()) {
      mudarRascunho(chave, { aviso: "Escreva o nome da tarefa e aperte Enter." });
      return;
    }
    // Primeiro as imagens: se uma falhar, o texto e as miniaturas continuam aqui.
    const anexos = await guardarAnexos(chave, gravarImagemDoCard);
    if (!anexos) return;
    onCriar(titulo.trim(), anexos, prioridade.escolhida(qual));
  };

  return (
    <form
      ref={caixa}
      className={`kb-card kb-novo${soltando ? " soltando" : ""}`}
      {...area}
      onSubmit={(e) => {
        e.preventDefault();
        void criar();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !rascunho.enviando) onFechar();
      }}
    >
      <Campo
        rotulo={`Nova tarefa em ${rotuloDaColuna}`}
        rotuloOculto
        autoFocus
        value={titulo}
        readOnly={rascunho.enviando}
        onChange={(e) => setTitulo(e.target.value)}
        placeholder="Nova tarefa"
      />
      <ImagensDaTarefa chave={chave} rascunho={rascunho} />
      <Seletor
        rotulo="Prioridade"
        rotuloOculto
        opcoes={prioridade.OPCOES}
        value={qual}
        disabled={rascunho.enviando}
        onChange={(e) => setQual(e.target.value)}
      />
      <div className="kb-novo-acoes">
        <BotaoAnexarImagem chave={chave} desativado={rascunho.enviando} />
        <span className="espaco" />
        <Botao tamanho="p" variante="fantasma" onClick={onFechar} desativado={rascunho.enviando}>
          Cancelar
        </Botao>
        <Botao tamanho="p" variante="primario" type="submit" desativado={rascunho.enviando}>
          Criar
        </Botao>
      </div>
    </form>
  );
}
