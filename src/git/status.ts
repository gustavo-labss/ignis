// Lê a saída de `git status --short --branch`: branch, o que falta enviar e os arquivos. Sem imports, para os testes.

/** Caminhos de uma linha do status: um, ou dois quando foi renomeado. O git põe aspas se houver espaço. */
const caminhos = (texto: string) =>
  texto.split(" -> ").map((c) => (/^".*"$/.test(c) ? c.slice(1, -1).replace(/\\(["\\])/g, "$1") : c));

export function parseGitStatus(text: string) {
  const lines = text.split("\n");
  const header = lines[0]?.startsWith("## ") ? lines[0].slice(3).trim() : "";
  const body = lines[0]?.startsWith("## ") ? lines.slice(1) : lines;

  const bracket = header.indexOf(" [");
  const track = bracket >= 0 ? header.slice(bracket + 2, -1) : "";
  const names = bracket >= 0 ? header.slice(0, bracket) : header;
  const dots = names.indexOf("...");
  let branch = dots >= 0 ? names.slice(0, dots) : names;
  const upstream = dots >= 0 ? names.slice(dots + 3) : null;
  if (branch.startsWith("No commits yet on ")) branch = branch.slice("No commits yet on ".length);

  const ahead = Number(track.match(/ahead (\d+)/)?.[1] ?? 0);
  const behind = Number(track.match(/behind (\d+)/)?.[1] ?? 0);
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
  // Sem branch o git escreve exatamente "HEAD (no branch)". Comparar o começo tratava
  // "HEADER-novo" como HEAD solto: o painel mandava branch nenhuma e o commit era recusado.
  const solto = branch === "HEAD (no branch)";
  let sync: string;
  if (solto) sync = "sem branch (HEAD solto)";
  else if (!upstream) sync = "branch ainda não enviada ao servidor";
  else if (track.includes("gone")) sync = `a branch remota ${upstream} foi apagada`;
  else if (ahead && behind) sync = `${ahead} ${plural(ahead, "commit", "commits")} à frente e ${behind} atrás de ${upstream}`;
  else if (ahead) sync = `${ahead} ${plural(ahead, "commit", "commits")} à frente de ${upstream}`;
  else if (behind) sync = `${behind} ${plural(behind, "commit", "commits")} atrás de ${upstream}`;
  else sync = `em dia com ${upstream}`;

  const files = body
    .filter((l) => l.trim().length > 0)
    .map((l) => ({ code: l.slice(0, 2), path: caminhos(l.slice(3).replace(/\r$/, "")).slice(-1)[0], caminhos: caminhos(l.slice(3).replace(/\r$/, "")) }));

  // Há o que enviar: commits à frente ou uma branch que ainda não existe no servidor.
  const enviar = !solto && !!branch && !header.startsWith("No commits") && (ahead > 0 || !upstream || track.includes("gone"));

  return { branch: branch || "(sem branch)", atual: solto || !branch ? null : branch, sync, upstream, ahead, enviar, files };
}

export type StatusDoGit = ReturnType<typeof parseGitStatus>;

/**
 * Só o nome da branch atual, da primeira linha de `git status --branch` ("## main...origin/main").
 * `null` quando não há cabeçalho de branch nenhum.
 */
export function nomeDaBranch(raw: string): string | null {
  const first = raw.split("\n")[0] ?? "";
  if (!first.startsWith("## ")) return null;
  const body = first.slice(3).replace(/\r$/, "");
  if (body.startsWith("No commits yet on ")) return body.slice("No commits yet on ".length).trim();
  // Sem branch o git escreve exatamente "HEAD (no branch)"; "HEADER-novo" é branch como outra qualquer.
  if (body.trim() === "HEAD (no branch)") return "HEAD (sem branch)";
  return body.split(/\.\.\.| \[/)[0].trim() || null;
}

/** A letra do arquivo: A entrou, D saiu, M mudou (conflito e renomeado ficam em M). */
export function letraDe(code: string): "M" | "A" | "D" {
  if (code === "??" || code.includes("A")) return "A";
  if (code.includes("D")) return "D";
  return "M";
}
