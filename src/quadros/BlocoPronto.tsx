// O bloco de uma automação pronta: qual é, a pasta quando ela usa uma e o que ela achou.
import { open } from "@tauri-apps/plugin-dialog";
import { Botao, Icone, Seletor } from "../ui";
import { Etapa, Moldura, Resposta, type Estado, type Props } from "./Blocos";
import { PRONTAS, type BlocoPronto as Pronto, type Pronta } from "./modelo";
import { DAS_PRONTAS } from "./prontas";

export function BlocoPronto({ b, estado, resultado, ...resto }: Props & { b: Pronto; estado: Estado }) {
  const escolher = async () => {
    const pasta = await open({ directory: true });
    if (typeof pasta === "string") resto.acoes.mudar({ ...b, pasta: pasta.replace(/\\/g, "/") });
  };
  return (
    <Moldura tipo="pronta" estado={estado}>
      <Seletor rotulo="O que faz" rotuloOculto opcoes={PRONTAS.map((p) => ({ valor: p, rotulo: DAS_PRONTAS[p].nome }))} value={b.qual} onChange={(e) => resto.acoes.mudar({ ...b, qual: e.target.value as Pronta, pasta: "" })} />
      <p className="q-explica">{DAS_PRONTAS[b.qual].explica}</p>
      {b.qual !== "chamado" && (
        <>
          <p className="q-explica">{b.pasta || (b.qual === "copia" ? "Guarda as 15 últimas na pasta do IGNIS." : "Sem pasta a mais.")}</p>
          <Botao bloco tamanho="p" icone={<Icone nome="pasta" />} onClick={() => void escolher()}>
            {b.qual === "copia" ? "Guardar em outra pasta" : "Olhar mais uma pasta"}
          </Botao>
          {b.pasta && (
            <Botao bloco tamanho="p" variante="fantasma" onClick={() => resto.acoes.mudar({ ...b, pasta: "" })}>
              Voltar ao padrão
            </Botao>
          )}
        </>
      )}
      {resultado && <Resposta r={resultado} />}
      <Etapa b={b} {...resto} />
    </Moldura>
  );
}
