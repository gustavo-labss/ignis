import { useCallback, useEffect, useState } from "react";
import { COLECOES, type Colecao, type ItemMd } from "./colecoes";
import { TelaEspelho } from "./TelaEspelho";
import { Botao, Cartao, ItemLista, Lista, useMais } from "./ui";
import { useTroca } from "./useTroca";

/** Seção "Exportar e importar": anotações e dailies, com os mesmos botões. */
export function TelaTroca({ onMudou }: { onMudou: () => void }) {
  return (
    <>
      <TelaEspelho onMudou={onMudou} />
      <h3 className="section-title">Anotações e daily</h3>
      <p className="ui-nota">
        Tudo em arquivos .md. Exportar cria uma pasta nova. Importar soma ao que você já tem, sem apagar: um dia da daily que já existe é
        juntado, e um texto igual não entra de novo.
      </p>
      {[COLECOES.notas, COLECOES.daily].map((c) => (
        <Bloco key={c.id} colecao={c} onMudou={onMudou} />
      ))}
    </>
  );
}

function Bloco({ colecao, onMudou }: { colecao: Colecao; onMudou: () => void }) {
  const [itens, setItens] = useState<ItemMd[] | null>(null);
  const reler = useCallback(() => void colecao.listar().then(setItens).catch(() => setItens([])), [colecao]);
  useEffect(reler, [reler]);
  const { botoes, nota, exportarUm, ocupado } = useTroca(colecao, () => {
    reler();
    onMudou();
  });
  const [vistos, mais] = useMais(itens ?? [], 8);
  return (
    <>
      <h3 className="section-title">
        {colecao.nome} · {itens?.length ?? "…"}
      </h3>
      <div className="config-acoes">{botoes}</div>
      {nota}
      {vistos.length > 0 && (
        <Cartao>
          <Lista>
            {vistos.map((i) => (
              <ItemLista
                key={i.nome}
                titulo={i.titulo}
                sub={i.sub}
                fim={
                  <Botao tamanho="p" desativado={ocupado} onClick={() => exportarUm(i)}>
                    Exportar
                  </Botao>
                }
              />
            ))}
          </Lista>
          {mais}
        </Cartao>
      )}
    </>
  );
}
