// Detalhe de um pull request: estado, autor, branches e arquivos.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Botao, Icone } from "../ui";
import { ArquivosAlterados } from "./ArquivosAlterados";
import { Painel } from "./Painel";
import { PR_ESTADO, estadoDoPr, type ArquivoDoPr, type Pr, type Selecao } from "./tipos";

export function DetalhePr({ pr, onEscolher, onFechar }: { pr: Pr; onEscolher: (s: Selecao) => void; onFechar: () => void }) {
  const [files, setFiles] = useState<ArquivoDoPr[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let vale = true;
    setFiles(null);
    setErro(null);
    invoke<string>("pr_detail", { number: pr.number })
      .then((raw) => vale && setFiles((JSON.parse(raw) as { files?: ArquivoDoPr[] }).files ?? []))
      .catch((e) => vale && setErro(String(e)));
    return () => {
      vale = false;
    };
  }, [pr.number]);

  const estado = estadoDoPr(pr);
  const branch = (nome: string) => (
    <Botao variante="fantasma" tamanho="p" className="git-link" title={nome} onClick={() => onEscolher({ tipo: "branch", nome })}>
      <span className="ui-corte">{nome}</span>
    </Botao>
  );

  return (
    <Painel
      titulo="Pull request"
      onFechar={onFechar}
      rodape={
        <Botao variante="primario" bloco icone={<Icone nome="abrir-externo" />} onClick={() => void openUrl(pr.url)}>
          Abrir no navegador
        </Botao>
      }
    >
      <h3 className="git-titulo">
        #{pr.number} {pr.title}
      </h3>
      <dl className="git-dados">
        <dt>Estado</dt>
        <dd className={`git-pr ${estado}`}>{PR_ESTADO[estado].texto}</dd>
        <dt>Autor</dt>
        <dd>{pr.author?.login ?? "desconhecido"}</dd>
        <dt>Origem</dt>
        <dd>{pr.headRefName ? branch(pr.headRefName) : "branch já apagada"}</dd>
        {pr.baseRefName && (
          <>
            <dt>Destino</dt>
            <dd>{branch(pr.baseRefName)}</dd>
          </>
        )}
      </dl>
      {erro ? (
        <p className="ui-nota ui-nota-erro" title={erro}>
          Não consegui ler os arquivos.
        </p>
      ) : !files ? (
        <p className="ui-nota">Carregando…</p>
      ) : files.length === 0 ? (
        <p className="ui-nota">Nenhum arquivo listado.</p>
      ) : (
        <ArquivosAlterados arquivos={files.map((f) => ({ path: f.path, added: f.additions, removed: f.deletions }))} />
      )}
    </Painel>
  );
}
