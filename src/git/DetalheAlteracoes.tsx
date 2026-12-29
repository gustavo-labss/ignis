// Detalhe das alterações: o que entra no commit, a mensagem e o botão. O que foi digitado fica na tela de Git,
// para não se perder ao olhar outra coisa.
import { Botao, Campo, CaixaDeMarcar, Dica, useMais } from "../ui";
import { nomeDoArquivo, pastaDoArquivo } from "./ArquivosAlterados";
import { Painel } from "./Painel";
import { letraDe, type StatusDoGit } from "./status";

export type Commit = {
  mensagem: string;
  /** Arquivos desmarcados: um novo na lista já entra marcado. */
  fora: ReadonlySet<string>;
};

type Props = {
  situacao: StatusDoGit | null;
  commit: Commit;
  onMudar: (c: Commit) => void;
  ocupado: boolean;
  erro: string | null;
  onCommit: () => void;
  onFechar: () => void;
};

export function DetalheAlteracoes({ situacao, commit, onMudar, ocupado, erro, onCommit, onFechar }: Props) {
  const arquivos = situacao?.files ?? [];
  const [vistos, mais] = useMais(arquivos, 50);
  const marcados = arquivos.filter((f) => !commit.fora.has(f.path)).length;
  const marcar = (paths: string[], entra: boolean) => {
    const fora = new Set(commit.fora);
    for (const p of paths) {
      if (entra) fora.delete(p);
      else fora.add(p);
    }
    onMudar({ ...commit, fora });
  };

  return (
    <Painel
      titulo="Alterações"
      onFechar={onFechar}
      rodape={
        arquivos.length > 0 && (
          <>
            <Campo
              multilinha
              rows={3}
              rotulo="Mensagem do commit"
              placeholder="feat: o que mudou"
              value={commit.mensagem}
              onChange={(e) => onMudar({ ...commit, mensagem: e.target.value })}
            />
            <Botao variante="primario" bloco desativado={ocupado || !marcados || !commit.mensagem.trim()} onClick={onCommit}>
              <span className="ui-corte">{ocupado ? "Fazendo commit…" : `Fazer commit em ${situacao!.branch}`}</span>
            </Botao>
            {erro && <p className="ui-nota ui-nota-erro">{erro}</p>}
          </>
        )
      }
    >
      {!situacao ? (
        <p className="ui-nota">Lendo o Git…</p>
      ) : (
        <>
          <p className="ui-nota">
            {situacao.branch}: {situacao.sync}
          </p>
          {arquivos.length === 0 ? (
            <p className="ui-nota">Nada alterado. Sua cópia está igual ao último commit.</p>
          ) : (
            <>
              <CaixaDeMarcar
                className="git-marcar-tudo"
                rotulo={`${marcados} de ${arquivos.length} no commit`}
                checked={marcados === arquivos.length}
                meio={marcados > 0 && marcados < arquivos.length}
                onChange={(e) =>
                  marcar(
                    arquivos.map((f) => f.path),
                    e.target.checked,
                  )
                }
              />
              <ul className="git-arquivos">
                {vistos.map((f) => (
                  <li key={f.path + f.code}>
                    <CaixaDeMarcar rotulo={`Incluir ${f.path} no commit`} rotuloOculto checked={!commit.fora.has(f.path)} onChange={(e) => marcar([f.path], e.target.checked)} />
                    <span className={`git-letra ${letraDe(f.code)}`}>{letraDe(f.code)}</span>
                    <Dica texto={f.path} soCortado focavel bloco>
                      <span className="git-arquivo-nome">
                        <span className="ui-corte">{nomeDoArquivo(f.path)}</span>
                        <small className="ui-corte">{pastaDoArquivo(f.path)}</small>
                      </span>
                    </Dica>
                  </li>
                ))}
              </ul>
              {mais}
            </>
          )}
        </>
      )}
    </Painel>
  );
}
