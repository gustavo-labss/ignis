import { useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { MOD } from "./platform";
import { UsageCard } from "./UsagePanel";
import { GitPainel } from "./GitPainel";
import { Botao, Campo, Dica } from "./ui";

type ActiveFile = { path: string; name: string; content: string };

type GitProps = {
  root: string;
  /** Falso quando outra tela cobre o painel. */
  visivel: boolean;
  /** Escolha do repositório, quando a pasta tem mais de um. */
  seletor: ReactNode;
  version: number;
  onStatus: (msg: string) => void;
  onMudou: () => void;
};

/** Git do repositório em uso: a pasta aberta ou uma dentro dela. Pull requests ficam no Grafo. */
export function PainelGitVista({ root, visivel, seletor, version, onStatus, onMudou }: GitProps) {
  return (
    <div className="panel-body" role="tabpanel" aria-label="Git">
      {seletor}
      <GitPainel ativo={visivel} root={root} version={version} onStatus={onStatus} onMudou={onMudou} />
    </div>
  );
}

export function PainelClaudeVista(props: { root: string; activeFile: ActiveFile | null; onStatus: (msg: string) => void }) {
  return (
    <div className="panel-body" role="tabpanel" aria-label="Claude">
      <ClaudeView {...props} />
    </div>
  );
}

/** Marca do Claude nas barras: estrela de quatro pontas no traço do conjunto. */
export function ClaudeIcon({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3c.6 4.6 2.4 6.4 9 9-6.6 2.6-8.4 4.4-9 9-.6-4.6-2.4-6.4-9-9 6.6-2.6 8.4-4.4 9-9z" />
    </svg>
  );
}

const CLAUDE_HINT =
  "Sem API: o texto é copiado e você cola no terminal do Claude Code, que usa o seu plano.";

function ClaudeView({
  activeFile,
  onStatus,
}: {
  root: string;
  activeFile: ActiveFile | null;
  onStatus: (msg: string) => void;
}) {
  const [includeFile, setIncludeFile] = useState(true);
  const [includeDiff, setIncludeDiff] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);

  const copyForTerminal = async () => {
    const question = prompt.trim();
    if (!question || busy) return;
    setBusy(true);
    try {
      // O contexto vai junto com a pergunta, pronto para colar no terminal do Claude Code.
      const parts: string[] = [];
      if (includeFile && activeFile) {
        parts.push(`Arquivo aberto: ${activeFile.path}\n\`\`\`\n${activeFile.content}\n\`\`\``);
      }
      if (includeDiff) {
        const diff = await invoke<string>("git_diff", { path: null });
        if (diff.trim()) {
          parts.push(`Diff atual (git):\n\`\`\`diff\n${diff.slice(0, 60000)}\n\`\`\``);
        }
      }
      const text = [...parts, question].join("\n\n");
      await navigator.clipboard.writeText(text);
      setPrompt("");
      onStatus(`Copiado. Cole no terminal do Claude Code (${MOD}+V).`);
    } catch (e) {
      onStatus(String(e));
    } finally {
      setBusy(false);
    }
  };

  const temTexto = prompt.trim().length > 0;
  const arquivo = activeFile?.name;

  return (
    <div className="claude-vista">
      <UsageCard />
      <p className="ui-nota">{CLAUDE_HINT}</p>

      <div className="claude-opcoes">
        <label>
          <input
            type="checkbox"
            checked={includeFile}
            onChange={(e) => setIncludeFile(e.target.checked)}
          />
          <span className="claude-opcao-texto">
            Incluir arquivo aberto
            {arquivo && (
              <Dica texto={arquivo} soCortado focavel bloco>
                <span className="ui-corte ui-nota">{arquivo}</span>
              </Dica>
            )}
          </span>
        </label>
        <label>
          <input
            type="checkbox"
            checked={includeDiff}
            onChange={(e) => setIncludeDiff(e.target.checked)}
          />
          <span className="claude-opcao-texto">Incluir diff do Git</span>
        </label>
      </div>

      <Campo
        multilinha
        rows={4}
        rotulo="Pergunta para o Claude Code"
        rotuloOculto
        placeholder={`Pergunta… (${MOD}+Enter copia)`}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") copyForTerminal();
        }}
      />
      <Botao
        variante="primario"
        bloco
        onClick={copyForTerminal}
        desativado={busy || !temTexto}
        dica={temTexto ? "Copia o texto para você colar no terminal" : "Escreva a pergunta primeiro"}
      >
        Copiar para o terminal
      </Botao>
    </div>
  );
}
