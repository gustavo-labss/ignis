// Arquivos com o quanto entrou e saiu em cada um: usado no Detalhe da branch e do PR.
import { Dica, useMais } from "../ui";

export type Linhas = { path: string; added?: number; removed?: number };

export const nomeDoArquivo = (p: string) => p.split("/").pop() ?? p;
export const pastaDoArquivo = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");

/** Verde o que entrou, vermelho o que saiu, na proporção da escala. */
function Barra({ added, removed, escala, total }: { added: number; removed: number; escala: number; total?: boolean }) {
  const largura = (n: number) => `${(n / Math.max(1, escala)) * 100}%`;
  return (
    <span className={total ? "git-barrinha total" : "git-barrinha"} aria-hidden="true">
      <i style={{ width: largura(added) }} />
      <i style={{ width: largura(removed) }} />
    </span>
  );
}

export function ArquivosAlterados({ arquivos }: { arquivos: Linhas[] }) {
  const [vistos, mais] = useMais(arquivos, 30);
  const contados = arquivos.every((f) => f.added !== undefined && f.removed !== undefined);
  const soma = arquivos.reduce((s, f) => ({ added: s.added + (f.added ?? 0), removed: s.removed + (f.removed ?? 0) }), { added: 0, removed: 0 });
  const escala = arquivos.reduce((m, f) => Math.max(m, (f.added ?? 0) + (f.removed ?? 0)), 0);
  const quantos = `${arquivos.length} ${arquivos.length === 1 ? "arquivo" : "arquivos"}`;
  return (
    <>
      <div className="git-totais">
        {contados && (
          <>
            <b className="git-ok">+{soma.added}</b>
            <b className="git-saiu">−{soma.removed}</b>
          </>
        )}
        <span>{quantos}</span>
      </div>
      {contados && <Barra {...soma} escala={soma.added + soma.removed} total />}
      <ul className="git-arquivos">
        {vistos.map((f) => (
          <li key={f.path}>
            <Dica texto={f.path} soCortado focavel bloco>
              <span className="git-arquivo-nome">
                <span className="ui-corte">{nomeDoArquivo(f.path)}</span>
                <small className="ui-corte">{pastaDoArquivo(f.path)}</small>
              </span>
            </Dica>
            {contados && (
              <>
                <Barra added={f.added!} removed={f.removed!} escala={escala} />
                <span className="git-numeros">
                  <b className="git-ok">+{f.added}</b> <b className="git-saiu">−{f.removed}</b>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
      {mais}
    </>
  );
}
