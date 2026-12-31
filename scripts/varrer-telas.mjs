// Abre cada tela do IGNIS com backend simulado (dados de exemplo, bem longos), captura em 1440x900,
// 1100x700 e 900x560 e lista os elementos com scrollWidth > clientWidth ou scrollHeight > clientHeight,
// o que sai da janela e as medidas de alinhamento (topo das colunas, "Abrir pasta", tela cheia do Git).
//
// Uso:  npm run build && node scripts/varrer-telas.mjs [pasta-das-capturas] [parte-do-nome-da-tela]
//       npm run telas            tira os prints em .provas/telas
//       npm run telas -- bots    só as telas com "bots" no nome; várias partes: "bots,git"
// Cada tela é [nome, roteiro, cenário, janela, tamanhos]: o cenário escolhe os dados (vários, separados por
// vírgula), a janela escolhe qual das janelas do IGNIS, e os tamanhos limitam a quais fotos ela entra.
// Usa o Chrome ou o Edge já instalado (ou o de CHROME=/caminho); não instala nada.
import { execSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { acharChrome } from "./lib/chrome.mjs";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SAIDA = resolve(process.argv[2] ?? join(tmpdir(), "ignis-capturas"));
const SO = process.argv[3] ?? "";
/** TEMA=ignis: fotografa tudo com um tema escolhido, como quem já tinha o seu antes. */
const TEMA = process.env.TEMA ?? "";
/** QUADROS=60: além da foto, grava uma rajada de fotos de cada tela, para montar um vídeo curto do movimento. */
const QUADROS = Number(process.env.QUADROS ?? 0);
/** MEDIR=10000: antes da foto, completa a tela até 30 losangos e mede quadros por segundo e CPU por esse tempo. */
const MEDIR = Number(process.env.MEDIR ?? 0);
/** AMOSTRA=1: põe por cima da tela as quatro peças em todos os estados, para fotografar. */
const AMOSTRA = process.env.AMOSTRA === "1";
/** PECA=5: fotografa tudo com a peça escolhida nas Configurações, em vez da padrão. */
const PECA = process.env.PECA ?? "";
/** BOTS=8: quantos losangos a tela tem na medida (com MEDIR). O padrão é a tela cheia, 30. */
const BOTS = Number(process.env.BOTS ?? 30);
/** PARADA=1: confere que o desenho para com a janela escondida e com a peça fora da tela. */
const PARADA = process.env.PARADA === "1";
/** VAIVEM=1: põe as Folhas indo e voltando de fechada para trabalhando, no grande e no pequeno. */
const VAIVEM = process.env.VAIVEM === "1";
/** A primeira porta livre a partir desta: uma varredura anterior que não saiu limpa não atrapalha esta. */
const portaLivre = (porta) =>
  new Promise((pronto) => {
    const tomada = createServer();
    tomada.once("error", () => pronto(portaLivre(porta + 1)));
    tomada.once("listening", () => tomada.close(() => pronto(porta)));
    tomada.listen(porta, "127.0.0.1");
  });
const PORTA_APP = await portaLivre(Number(process.env.PORTA ?? 4178));
const PORTA_CDP = await portaLivre(PORTA_APP + 5155);
const CHROME = acharChrome();
const TAMANHOS = (process.env.TAMANHOS ? process.env.TAMANHOS.split(" ") : ["1440x900", "1100x700", "900x560"]).map(
  (t) => t.split("x").map(Number),
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- backend simulado (roda dentro da página) ----------
function instalarSimulacao() {
  const raiz = "/Exemplo/projeto-de-demonstracao-com-um-nome-de-pasta-bem-comprido";
  const longa = "feat/autenticacao-com-provedores-externos-e-renovacao-automatica-de-sessao";
  const h = (n) => n.toString(16).padStart(40, "0").replace(/^0{8}/, "a1b2c3d4");
  const quando = "2026-01-15T10:05:00-03:00";
  const linha = (n, pais, refs, assunto) =>
    [h(n), pais.map(h).join(" "), refs, "Pessoa de Exemplo com Sobrenome Comprido", quando, assunto].join("\x1f");
  const raw = [
    linha(1, [2, 6], "HEAD -> main, origin/main, tag: v2.0.0-candidata-para-revisao", "Merge pull request #12 from exemplo/feat/relatorios-exportaveis"),
    linha(6, [2], "origin/feat/relatorios-exportaveis, feat/relatorios-exportaveis", "Gera relatórios exportáveis em CSV e PDF com os filtros que a pessoa escolheu na tela"),
    linha(4, [3], "", "Acrescenta o provedor externo e os testes de retorno com erro"),
    linha(3, [2], `origin/${longa}, ${longa}`, "Renova a sessão sozinha quando o token está perto de expirar, sem perder o que foi digitado"),
    linha(5, [2], "origin/fix/porta-por-ambiente, fix/porta-por-ambiente", "Lê a porta pela variável PORT"),
    linha(2, [7], "", "Documenta requisitos, instalação passo a passo e um exemplo de teste para quem chega agora"),
    linha(7, [8], "", "Adiciona rota /health"),
    linha(8, [], "tag: v1.0.0", "Primeiro commit"),
  ].join("\n");
  const pr = (number, title, headRefName, state, isDraft) => ({
    number, title, headRefName, baseRefName: "main", state, isDraft,
    author: { login: "pessoa-de-exemplo-com-login-comprido" }, url: `https://example.com/pr/${number}`,
  });
  const prs = [
    pr(14, "Renovação automática de sessão e entrada por provedores externos, com testes de erro", longa, "OPEN", false),
    pr(13, "Lê a porta pela variável PORT", "fix/porta-por-ambiente", "OPEN", true),
    pr(12, "Relatórios exportáveis em CSV e PDF", "feat/relatorios-exportaveis", "MERGED", false),
  ];
  const arquivos = [
    "src/componentes/autenticacao/provedores-externos/FormularioDeEntradaComProvedor.tsx",
    "src/servicos/renovacao-automatica-de-sessao.ts",
    "package.json",
  ];
  const worktrees = [
    { path: raiz, name: "projeto-de-demonstracao", branch: "main", head: "a1b2c3d", detached: false, bare: false, locked: false, prunable: false, is_current: true, changes: 2, ahead_of_main: 0, terminals: ["1"] },
    { path: `${raiz}-wt-1`, name: "wt-feat-autenticacao-com-provedores-externos", branch: longa, head: "b2c3d4e", detached: false, bare: false, locked: false, prunable: false, is_current: false, changes: 12, ahead_of_main: 2, terminals: ["2", "3"] },
    { path: `${raiz}-wt-2`, name: "wt-fix-porta", branch: "fix/porta-por-ambiente", head: "c3d4e5f", detached: false, bare: false, locked: true, prunable: false, is_current: false, changes: 0, ahead_of_main: 1, terminals: [] },
  ];
  const status = [`## ${longa}...origin/${longa} [ahead 2]`, ` M ${arquivos[0]}`, `A  ${arquivos[1]}`, "?? notas-de-reuniao-sobre-o-fluxo-de-entrada.md", " D antigo.js"].join("\n");
  const diff = `diff --git a/${arquivos[0]} b/${arquivos[0]}\n--- a/${arquivos[0]}\n+++ b/${arquivos[0]}\n@@ -1,3 +1,4 @@\n import React from "react";\n-const antigo = true;\n+const novoValorComUmNomeBemExplicativoParaVerComoALinhaSeComporta = "entrada por provedor externo";\n+export default novoValorComUmNomeBemExplicativoParaVerComoALinhaSeComporta;\n`;
  const usoEm = (dias) => Math.floor(Date.now() / 1000) + dias * 86400;
  // Duas contas do Claude, com o bot b1 fixado na segunda. ?cenario=uma-conta deixa só a principal.
  const contas = {
    emUso: "principal",
    contas: [
      { id: "principal", email: "pessoa.de.exemplo.com.nome.comprido@exemplo.com.br", plano: "Max 20x", conectada: true },
      { id: "c2", email: "segunda.conta.de.exemplo@exemplo.com.br", plano: "Pro", conectada: false },
    ],
    bots: { b1: "c2" },
    avisos: [],
  };
  const respostas = {
    startup_folder: raiz,
    current_workspace: raiz,
    janela_recados: [],
    open_workspace: raiz,
    "plugin:dialog|open": raiz,
    git_graph: raw,
    pr_list: JSON.stringify(prs),
    pr_detail: JSON.stringify({ ...prs[0], files: arquivos.map((path) => ({ path, additions: 80, deletions: 10 })) }),
    git_worktree_details: [{ path: `${raiz}-wt-1`, changes: 12, base: "main", ahead: 2 }],
    git_worktrees: worktrees,
    git_status: status,
    git_diff: diff,
    git_branch_diffs: arquivos.map((path) => ({ branch: longa, path, added: 120, removed: 14 })),
    git_repos: [{ path: raiz, name: "projeto-de-demonstracao", worktree: false }, { path: `${raiz}/front`, name: "front", worktree: false }],
    git_envs: [{ id: "dev", label: "dev", name: "develop" }, { id: "main", label: "main", name: "main" }],
    git_env_tree: { date: quando, author: "Pessoa de Exemplo", subject: "Merge pull request #12", total: 4, children: [
      { name: longa, date: quando, author: "Pessoa de Exemplo com Sobrenome Comprido", subject: "Renova a sessão sozinha", ahead: 2, state: "aberta", local: true, remote: true, pr: 14 },
      { name: "fix/porta-por-ambiente", date: quando, author: "Outra Pessoa", subject: "Lê a porta pela variável PORT", ahead: 1, state: "aberta", local: true, remote: true, pr: 13 },
      { name: "feat/relatorios-exportaveis", date: quando, author: "Pessoa de Exemplo", subject: "Gera relatórios em CSV e PDF", ahead: 0, state: "juntada", local: false, remote: true, pr: 12 },
      { name: "teste/rascunho", date: quando, author: "Outra Pessoa", subject: "Primeiro commit", ahead: 0, state: "igual", local: true, remote: false, pr: null },
    ] },
    project_tasks: [],
    navegador_estado: "Chrome",
    conta_estado: { computador: "PC-DE-EXEMPLO", conta: null, nuvem: true, email: "" },
    skills_list: ["/Exemplo/skills", [{ nome: "revisar-mudancas", texto: "---\nname: revisar-mudancas\n---\n\nRevise o que mudou e aponte riscos." }]],
    notes_list: ["Ideias para a próxima versão, com um título bem comprido", "Lista de pedidos da agência", "Assuntos da próxima reunião"].map((t, i) => ({
      id: `n${i}`, text: `${t}\n\n- primeiro item\n- segundo item, que segue por mais de uma linha para mostrar a quebra`, archived: false, changed: usoEm(-i) * 1000,
    })),
    daily_dates: [0, 1, 2, 3, 4, 5].map((d) => new Date(Date.now() - d * 86400000).toLocaleDateString("sv")),
    board_read: JSON.stringify({ version: 1, cards: ["Corrigir a agência que some ao salvar", "Gerar o relatório", "Página de login", "Qual provedor usar na entrada?"].map((title, i) => ({
      id: `c${i}`, title, description: "Descrição de exemplo", anexos: i ? undefined : [`${raiz}/anexos-kanban/1767000000000-0-tela-de-cadastro.png`], kind: ["bug", "feature", "docs", "feature"][i], branch: "", project: "projeto-de-demonstracao", column: ["todo", "doing", "done", "doing"][i],
    })) }),
    // O c3 parou esperando resposta. Dúvida e prioridade moram num arquivo à parte (ver src/marcas.ts).
    duvidas_read: JSON.stringify({ versao: 1, cards: [{ id: "c0", prioridade: "P1" }, { id: "c1", prioridade: "P3" }, { id: "c3", duvida: true, prioridade: "P2" }] }),
    bots_list: ["/Exemplo/bots", ["CTO", "Dev", "DBA", "QA"].map((n, i) => ({
      id: `b${i}`, memoria: "Usa tabulação no código.\nOs testes rodam com npm test.",
      bot: `---\nversao: 2\nnome: ${n} projeto-de-demonstracao\nacesso: tudo\npapel: ${["Orquestrador", "Desenvolvedor", "Banco de dados", "Revisor e auditor"][i]}\ngrupo: projeto-de-demonstracao\npasta: ${raiz}\norigem: projeto-de-demonstracao\n${i ? "" : "coordena: sim\n"}---\n\nConduz a equipe do projeto.\n`,
      // A mais nova foi com imagens anexadas, no formato de src/anexos.ts.
      historico: i === 2 ? JSON.stringify([{ em: Date.now() - 3600000, pedido: "Atualize as dependências.", texto: "O Claude Code saiu com erro (código 1): API Error: 500 Internal server error", ok: false, ms: 4000, gatilho: "" }]) : i ? "[]" : JSON.stringify([1, 2, 3].map((k) => ({ em: Date.now() - k * 3600000, pedido: "Corrija a agência que some ao salvar" + (k === 1 ? `\n\nImagens anexadas a esta mensagem (abra cada uma com a ferramenta Read):\n${raiz}/anexos/1767000000000-0-tela-de-cadastro-da-agencia-com-nome.png\n${raiz}/anexos/1767000000000-1-erro.png` : ""), texto: "Feito. Mudei `Agencia.java` e o teste passou.\n\n- validação no servidor\n- mensagem na tela", ok: true, ms: 184000, gatilho: "" }))),
      estado: "{}",
    }))],
    quadros_list: [
      { id: "q1", texto: JSON.stringify({ versao: 1, nome: "Pegar o próximo card", tipo: "automacao", ligada: true, computador: "PC-DE-EXEMPLO", em: 3, itens: [
        { id: "g", tipo: "gatilho", x: 0, y: 0, quando: "dias-uteis", hora: "09:00", cada: 4 },
        { id: "a", tipo: "agente", x: 410, y: 0, bot: "b0", pedido: "Se já houver um card em andamento, não comece outro. Se não houver, pegue o próximo da fila." },
        { id: "c", tipo: "condicao", x: 820, y: 0, campo: "iniciou", operador: "igual", valor: "sim" },
        { id: "s", tipo: "saida", x: 1230, y: -40, destino: "aviso", titulo: "Card {card}", texto: "O time começou o card {card}." },
        { id: "n", tipo: "nota", x: 1230, y: 340, w: 200, h: 110, cor: "amarelo", texto: "Avisar também no grupo?" },
      ], ligacoes: [{ id: "l1", de: "g", porta: "", para: "a" }, { id: "l2", de: "a", porta: "", para: "c" }, { id: "l3", de: "c", porta: "sim", para: "s" }] }) },
      { id: "q2", texto: JSON.stringify({ versao: 1, nome: "Resumo do dia", tipo: "automacao", em: 2, itens: [
        { id: "g", tipo: "gatilho", x: 0, y: 0, quando: "todo-dia", hora: "18:00" }, { id: "a", tipo: "agente", x: 410, y: 0, bot: "b3", pedido: "Resuma os commits de hoje." }, { id: "s", tipo: "saida", x: 820, y: 0, destino: "anotacao", texto: "{resultado}" },
      ], ligacoes: [{ id: "l1", de: "g", para: "a" }, { id: "l2", de: "a", para: "s" }] }) },
      { id: "q3", texto: JSON.stringify({ versao: 1, nome: "Rascunho da tela de login", tipo: "desenho", em: 1, itens: [
        { id: "r", tipo: "retangulo", x: 0, y: 0, w: 300, h: 360, cor: "tinta", texto: "" }, { id: "r2", tipo: "retangulo", x: 40, y: 90, w: 220, h: 44, cor: "azul", texto: "Email" }, { id: "r3", tipo: "retangulo", x: 40, y: 150, w: 220, h: 44, cor: "azul", texto: "Senha" },
        { id: "e", tipo: "elipse", x: 420, y: 60, w: 170, h: 90, cor: "verde", texto: "Entrou" }, { id: "d", tipo: "losango", x: 410, y: 230, w: 190, h: 120, cor: "laranja", texto: "Senha certa?" },
        { id: "f", tipo: "seta", x: 310, y: 290, dx: 90, dy: 0, cor: "tinta" }, { id: "f2", tipo: "seta", x: 505, y: 222, dx: 0, dy: -62, cor: "verde" }, { id: "t", tipo: "texto", x: 40, y: 30, cor: "tinta", texto: "Entrar no sistema" },
        { id: "p", tipo: "lapis", x: 60, y: 270, cor: "vermelho", pontos: [0, 0, 20, -14, 44, 8, 70, -12, 96, 10, 124, -8, 150, 6, 176, -4] }, { id: "m", tipo: "marca", x: 40, y: 42, cor: "amarelo", pontos: [0, 0, 130, 0] },
      ], ligacoes: [] }) },
    ].map((q) => q),
    kanban_anexo_gravar: `${raiz}/anexos-kanban/1767000000000-1-tela.png`,
    // Um quadrado de uma cor, no lugar da imagem guardada.
    kanban_anexo_ler: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='8'%3E%3Crect width='8' height='8' fill='teal'/%3E%3C/svg%3E",
    claude_version: "2.1.0 (Claude Code)",
    // Como o IGNIS grava: o uso num JSON com rate_limits, e o histórico em JSONL, uma amostra por linha.
    claude_usage: JSON.stringify({ rate_limits: { five_hour: { used_percentage: 38, resets_at: usoEm(0.1) }, seven_day: { used_percentage: 71, resets_at: usoEm(3) } }, updated_at: usoEm(0) }),
    claude_usage_history: Array.from({ length: 84 }, (_, i) => {
      const t = Math.floor(Date.now() / 1000) - (83 - i) * 2 * 3600;
      return JSON.stringify({ t, five_hour: 20 + ((i * 7) % 60), seven_day: Math.min(95, 20 + i) });
    }).join("\n"),
    contas_claude_listar: contas,
    contas_claude_usar: contas,
    contas_claude_do_bot: contas,
    contas_claude_remover: contas,
    list_dir: [
      { name: "componentes-de-interface-compartilhados-entre-as-telas", path: `${raiz}/componentes`, is_dir: true },
      { name: "FormularioDeEntradaComProvedorExternoERenovacaoDeSessao.tsx", path: `${raiz}/Formulario.tsx`, is_dir: false },
      { name: "server.js", path: `${raiz}/server.js`, is_dir: false },
      { name: "package.json", path: `${raiz}/package.json`, is_dir: false },
      { name: "README.md", path: `${raiz}/README.md`, is_dir: false },
    ],
    profiles_read: { usuario: "", padrao: '[\n  { "id": "node", "nome": "Node" }\n]\n', caminho: `${raiz}/.ignis/perfis.json` },
    read_file: 'const http = require("http");\n\nconst porta = process.env.PORT || 3000;\nhttp.createServer((req, res) => res.end("ok")).listen(porta);\n',
  };
  localStorage.clear();
  localStorage.setItem("ignis.semConta", "1");
  localStorage.setItem("ignis.quadros.resultados", JSON.stringify({ q1: { g: { ok: true, texto: "", em: 1 }, a: { ok: true, texto: "Já existe um card em andamento, então não comecei outro.\n\niniciou: não\ncard: 14161 em andamento", em: 1 }, c: { ok: true, texto: "", porta: "nao", em: 1 } } }));
  // ?tema=claro: o tema de papel da vitrine, para ver as telas fora do escuro de todos os embutidos.
  // ?tema=<id de um tema pronto> (ignis, vscode, …): como quem já tinha escolhido tema antes do
  // preto e branco chegar. Sem ?tema, vale o padrão de agora.
  const temaPedido = new URLSearchParams(location.search).get("tema");
  if (temaPedido === "claro" && window.__TEMA_CLARO) {
    const claro = { id: "claro-de-teste", name: window.__TEMA_CLARO.name, builtin: false, colors: window.__TEMA_CLARO.colors };
    localStorage.setItem("ignis.temas.v1", JSON.stringify({ active: claro.id, custom: [claro], padrao: 4 }));
    localStorage.setItem("ignis.temaPadrao", "1");
  } else if (temaPedido) {
    localStorage.setItem("ignis.temas.v1", JSON.stringify({ active: temaPedido, custom: [], padrao: 4 }));
    localStorage.setItem("ignis.temaPadrao", "1");
  }
  // ?peca=5|6A|6B|6C: como quem escolheu outra peça em Configurações > Layout. Sem isso, a padrão.
  const pecaPedida = new URLSearchParams(location.search).get("peca");
  if (pecaPedida) localStorage.setItem("ignis.preferencias", JSON.stringify({ iconeDosBots: pecaPedida }));
  // Uma tela na janela dela: ?janela=tela-kanban.
  const janela = new URLSearchParams(location.search).get("janela") ?? "main";
  if (janela === "tela-editor") {
    const arquivo = (name, extra = "") => ({ path: `${raiz}/${name}`, name, content: respostas.read_file + extra, saved: respostas.read_file, disco: respostas.read_file });
    respostas.janela_recados = [{ tipo: "receber", ativo: `${raiz}/server.js`, arquivos: [arquivo("server.js", "\n// ainda não salvo\n"), arquivo("package.json")] }];
  }
  // Cenários pela URL: ?cenario=sem-git (pasta sem repositório), ?cenario=vazio (sem pasta aberta) e os
  // de baixo. Vale mais de um, separados por vírgula: ?cenario=vazio,bot-sem-pasta,fila.
  const escolhidos = new Set((new URLSearchParams(location.search).get("cenario") ?? "").split(",").filter(Boolean));
  const cenario = (nome) => escolhidos.has(nome);
  const listaDeBots = respostas.bots_list[1];
  const umBot = (id, nome, papel, extra = "") => ({
    id, memoria: "", historico: "[]", estado: "{}",
    bot: `---\nversao: 2\nnome: ${nome}\nacesso: tudo\npapel: ${papel}\n${extra}---\n\nFaz a parte dele no projeto.\n`,
  });
  // Nenhuma pasta aberta, nesta janela e nas outras.
  if (cenario("vazio")) {
    respostas.startup_folder = null;
    respostas.current_workspace = null;
  }
  // Primeiro uso: ninguém escolheu conta ainda e só existe a Ignis.
  if (cenario("primeiro-uso")) {
    localStorage.removeItem("ignis.semConta");
    listaDeBots.length = 0;
  }
  // Já entrou numa conta, com e-mail comprido.
  if (cenario("com-conta"))
    respostas.conta_estado = { ...respostas.conta_estado, conta: { id: "c1", email: "pessoa.de.exemplo.com.nome.bem.comprido@empresa-de-exemplo-com-dominio-longo.com.br" } };
  // Dois bots sem pasta própria, no alto da lista: um de nome comprido e um de nome curto.
  if (cenario("bot-sem-pasta"))
    listaDeBots.unshift(umBot("b9", "Revisor dos contratos e dos relatórios da agência", "Revisor"), umBot("b8", "Resumo do dia", "Relatórios"));
  // ?cenario=bots-duvida: o Dev perguntou alguma coisa e espera resposta; os outros, não. É a lista
  // com e sem os três pontinhos ao lado do nome, lado a lado.
  if (cenario("bots-duvida")) listaDeBots[1].estado = JSON.stringify({ pergunta: { em: Date.now() - 6 * 60000, texto: "Posso fazer o push da branch de correção?" } });
  // Lista comprida: o botão de abrir pasta tem de ficar preso no alto.
  if (cenario("muitos-bots"))
    for (let i = 1; i <= 16; i++) listaDeBots.push(umBot(`m${i}`, `Bot de exemplo número ${i}`, "Ajudante", "grupo: outros-exemplos\n"));
  // As barras, quando a pessoa mudou de lugar o que vem onde.
  const barras = (principal, esquerda, direita) =>
    localStorage.setItem("ignis.barras", JSON.stringify({
      itens: { principal, esquerda, direita },
      aberta: { esquerda: esquerda[0], direita: null },
      conhecidos: ["editor", "terminals", "graph", "kanban", "notas", "bots", "quadros", "arquivos", "claude"],
    }));
  // Os Bots fora do menu principal: sem pasta, a tela de abertura passa a ser a de boas-vindas.
  if (cenario("bots-no-lado")) barras(["editor", "terminals", "graph", "kanban", "notas", "quadros"], ["arquivos", "bots"], ["claude"]);
  // Kanban e Anotações na barra da esquerda: abertos por ela, viram páginas com aba no dock.
  if (cenario("paginas")) barras(["editor", "terminals", "graph", "bots", "quadros"], ["arquivos", "kanban", "notas"], ["claude"]);
  // Quase tudo na barra da esquerda: aberto por ela, cada um vira uma aba, e o menu principal enche.
  if (cenario("barra-cheia")) barras(["editor", "bots"], ["arquivos", "kanban", "notas", "quadros", "graph", "terminals"], ["claude"]);
  // ?cenario=fila: mensagens esperando no primeiro bot sem pasta própria, ou no CTO. A primeira sai sozinha
  // e fica rodando, sem resposta; sem pasta nenhuma, a fila inteira espera.
  // ?cenario=uma-conta: como fica antes de o usuário acrescentar a segunda conta do Claude.
  if (cenario("uma-conta")) {
    for (const cmd of ["contas_claude_listar", "contas_claude_usar", "contas_claude_do_bot", "contas_claude_remover"]) {
      respostas[cmd] = { emUso: "principal", contas: [contas.contas[0]], bots: {} };
    }
  }
  // ?cenario=chave-por-cima: o settings.json de todas as contas traz o que passa na frente do login.
  if (cenario("chave-por-cima")) {
    for (const cmd of ["contas_claude_listar", "contas_claude_usar", "contas_claude_do_bot", "contas_claude_remover"]) {
      // Uma parte está no arquivo da pessoa e outra no ambiente em que o IGNIS abriu: a saída é outra.
      respostas[cmd] = { ...contas, avisos: ["apiKeyHelper", "ANTHROPIC_API_KEY"], avisosDoAmbiente: ["ANTHROPIC_BASE_URL"] };
    }
  }
  // ?cenario=claude-conta-comprida: o bot fixado na conta de nome mais comprido, para ver o seletor cheio.
  if (cenario("claude-conta-comprida")) {
    for (const cmd of ["contas_claude_listar", "contas_claude_usar", "contas_claude_do_bot", "contas_claude_remover"]) {
      respostas[cmd] = { ...contas, bots: { b1: "principal" } };
    }
  }
  // No limite do plano, a segunda conta está logada: é ela que o "Continuar com" oferece.
  if (cenario("limite")) {
    for (const cmd of ["contas_claude_listar", "contas_claude_usar", "contas_claude_do_bot", "contas_claude_remover"]) {
      respostas[cmd] = { ...contas, contas: contas.contas.map((c) => ({ ...c, conectada: true })) };
    }
  }
  if (cenario("fila")) {
    const imagem = `\n\nImagens anexadas a esta mensagem (abra cada uma com a ferramenta Read):\n${raiz}/anexos/1767000000000-0-erro.png`;
    const alvo = listaDeBots.find((b) => !/\npasta: /.test(b.bot)) ?? listaDeBots[0];
    alvo.estado = JSON.stringify({ fila: [
      { id: "f0", em: 1, texto: "Corrija a agência que some ao salvar" },
      { id: "f1", em: 2, texto: "Depois confira também o relatório de atendimentos, que está saindo com a data errada quando o filtro pega o mês inteiro" + imagem },
      { id: "f2", em: 3, texto: "Travei no teste de gravação: falta a massa de dados.", urgente: true, de: { id: "b1", nome: "Dev projeto-de-demonstracao" } },
      { id: "f3", em: 4, texto: "Revisão pronta.", retida: true, de: { id: "b3", nome: "QA projeto-de-demonstracao" } },
    ] });
    respostas.bot_anexo_gravar = `${raiz}/anexos/1767000000000-0-tela.png`;
  }
  // A janela só dos bots não lê o disco: ela pede tudo à principal e recebe a lista pronta por ela
  // (src/ponte.ts). Aqui não há janela principal, então a simulação responde no lugar dela.
  const lojaDaJanela = () => ({
    pasta: respostas.current_workspace ?? "",
    rodando: {},
    bots: listaDeBots.map((a) => {
      const campo = (nome) => (a.bot.match(new RegExp(`^${nome}: (.*)$`, "m")) ?? [])[1] ?? "";
      return {
        id: a.id, memoria: a.memoria, historico: JSON.parse(a.historico), estado: JSON.parse(a.estado),
        config: {
          nome: campo("nome"), papel: campo("papel"), grupo: campo("grupo"), pasta: campo("pasta"), origem: campo("origem"),
          funcao: a.bot.split("---\n")[2]?.trim() ?? "", acesso: campo("acesso") || "tudo", skills: [], gatilho: "manual",
          hora: "09:00", cada: 4, computador: "", modelo: "sonnet", esforco: "alto", forma: "nuvem", cor: 3,
          fixado: false, coordena: campo("coordena") === "sim", navegador: false, retomar: false,
        },
      };
    }),
  });
  // ?cenario=marcas-quebradas: o arquivo de marcas acabou no meio. O quadro abre, com aviso.
  if (cenario("marcas-quebradas")) respostas.duvidas_read = respostas.duvidas_read.slice(0, 60);
  // ?cenario=duvida-de-outro-projeto: a única dúvida esperando é de outro projeto.
  if (cenario("duvida-de-outro-projeto")) {
    const quadro = JSON.parse(respostas.board_read);
    // Os outros cartões são do projeto aberto, para o filtro deixar só a dúvida de fora.
    for (const c of quadro.cards) c.project = c.id === "c3" ? "site-da-agencia" : raiz.split("/").pop();
    respostas.board_read = JSON.stringify(quadro);
  }
  // ?cenario=fila-erro e fila-desistida: a que falhou, antes e depois de o IGNIS parar de tentar.
  // ?cenario=fila-plano: a mesma fila parada pelo limite do plano, que não tenta de novo sozinha.
  if (cenario("fila-erro") || cenario("fila-desistida") || cenario("fila-plano")) {
    const vezes = cenario("fila-desistida") ? 3 : 1;
    respostas.bots_list[1][0].estado = JSON.stringify({ pausada: cenario("fila-plano") ? "plano" : "erro", pergunta: vezes === 3 ? { em: 5, texto: "Posso fazer o push da branch de correção?" } : undefined, fila: [
      { id: "f0", em: 1, texto: "Corrija a agência que some ao salvar", interrompida: true, falhas: { erro: cenario("fila-plano") ? "limite do plano" : "sem rede", iguais: cenario("fila-plano") ? 0 : vezes, total: vezes, em: Date.now() } },
      ...(vezes === 3 ? [{ id: "f3", em: 4, texto: "Revisão pronta.", retida: true, cadeia: { id: "x", n: 81 }, de: { id: "b3", nome: "QA projeto-de-demonstracao" } }] : []),
    ] });
  }
  // ?cenario=vigia: o CTO travado e retomado pelo vigia, o Dev esperando você e mais três paradas.
  // vigia-parado é o mesmo com o "Parar tudo" ligado; vigia-vazio, nada pendente e o vigia parado.
  if (cenario("vigia") || cenario("vigia-parado") || cenario("vigia-vazio")) {
    // Intervalo curto para a conferência do vigia caber na foto; o resto é o padrão.
    localStorage.setItem("ignis.vigia", JSON.stringify({ ligado: true, intervaloMin: 0.3, suspenso: !cenario("vigia") }));
    const hora = 3600000;
    if (!cenario("vigia-vazio")) {
      respostas.bots_list[1][0].estado = JSON.stringify({ fila: [{ id: "f0", em: Date.now() - 14 * 60000, texto: "Corrija a agência que some ao salvar" }] });
      respostas.bots_list[1][1].estado = JSON.stringify({ pergunta: { em: Date.now() - 6 * 60000, texto: "Posso fazer o push da branch de correção?" } });
      respostas.bots_list[1][2].estado = JSON.stringify({ pausada: "fechou", fila: [
        { id: "f1", em: Date.now() - 30 * hora, texto: "Reindexe as tabelas de atendimento", interrompida: true },
        { id: "f2", em: Date.now() - 28 * hora, texto: "Confira o plano de consulta do relatório de horas" },
      ] });
      respostas.bots_list[1][3].estado = JSON.stringify({ pausada: "plano", fila: [{ id: "f3", em: Date.now() - 2 * hora, texto: "Revise o relatório de horas e aponte os erros", de: { id: "b0", nome: "CTO projeto-de-demonstracao" } }] });
    }
    // O sinal que o Rust daria: o CTO está há 12 minutos sem avançar, no mesmo passo.
    respostas.bot_sinais = { b0: { semAvanco: 12 * 60000, passo: "Bash: npm run build" } };
  }
  // ?cenario=conta-*: com a conta aberta, para as telas de envio ao fechar (spec 002).
  if ([...escolhidos].some((c) => c.startsWith("conta-"))) {
    respostas.conta_estado = { computador: "PC-DE-EXEMPLO", conta: { id: "u1", email: "pessoa@exemplo.com" }, nuvem: true, embutida: true, email: "pessoa@exemplo.com" };
    respostas.sync_pendente = true;
    respostas.sync_juntar = { mudou: [], enviar: true, prefs: {}, avisos: [], tirar: null, fora: [] };
  }
  if (cenario("conta-pergunta"))
    respostas.sync_juntar.tirar = { chave: "k1", total: 12, grupos: [
      { tipo: "anotacao", nomes: ["Ideias para a próxima versão, com um título bem comprido", "Lista de pedidos da agência", "Assuntos da próxima reunião", "Rascunho do contrato", "Contas do mês", "Telefones úteis", "Senhas antigas"] },
      { tipo: "tarefa", nomes: ["Corrigir a agência que some ao salvar", "Gerar o relatório", "Página de login"] },
      { tipo: "bot", nomes: ["DBA projeto-de-demonstracao", "QA projeto-de-demonstracao"] },
    ] };
  // ?cenario=conta-disco: o disco recusa o que o usuário escreve, e fechar precisa avisar antes.
  // ?cenario=conta-falha-disco: os dois ao mesmo tempo, o envio e o disco, para a tela do envio não
  // dizer que está tudo salvo aqui quando não está.
  if (cenario("conta-disco")) respostas.sync_pendente = false;
  // ?cenario=conta-atualizar: há versão nova, e o envio ao atualizar fala em atualizar, não em fechar.
  if (cenario("conta-atualizar")) {
    respostas.atualizacao_ver = 13;
    respostas.atualizacao_baixar = 13;
    respostas["plugin:dialog|message"] = "Yes"; // o "sim" da confirmação do atualizar
  }
  if (cenario("conta-fora"))
    respostas.sync_juntar.fora = [
      { tipo: "imagem", nome: "gravacao-da-tela-de-cadastro-da-agencia.png", motivo: "grande" },
      { tipo: "anotacao", nome: "notas-antigas-da-reuniao.md", motivo: "ilegivel" },
    ];
  // ?cenario=conta-avisos: o envio terminou, mas duas imagens ficaram pelo caminho: o aviso fica ao lado
  // da nuvem até o "Entendi" da Conta, com o texto inteiro lá dentro.
  if (cenario("conta-avisos"))
    respostas.sync_enviar = [
      "não consegui ler a imagem gravacao-da-tela-de-cadastro-da-agencia.png: Permission denied (os error 13)",
      "A nuvem não aceitou a imagem anexos-kanban/3-1-relatorio-do-mes.png: A nuvem respondeu 400: a imagem é grande demais. Ela continua neste computador e vai de novo na próxima sincronização.",
    ];
  let parar = () => {};
  const semGit = (cmd) => cenario("sem-git") && /^git_/.test(cmd);
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
  // Os avisos do Rust: __emitir("term-data", ...) entrega a quem estiver ouvindo, como o app faria.
  const chamadas = [];
  const ouvintes = {};
  window.__emitir = (event, payload) => (ouvintes[event] ?? []).forEach((n) => chamadas[n - 1]({ event, id: n, payload }));
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: janela }, currentWebview: { label: janela } },
    transformCallback: (f) => chamadas.push(f),
    unregisterCallback: () => {},
    invoke: async (cmd, args) => {
      if (cmd === "plugin:event|listen") (ouvintes[args.event] ??= []).push(args.handler);
      // Pedido de outra janela à principal: a simulação devolve a lista de bots e dá o pedido por feito.
      if (cmd === "plugin:event|emit_to" && args.event === "ponte-pedido") {
        setTimeout(() => {
          window.__emitir("ponte-bots", lojaDaJanela());
          window.__emitir("ponte-resposta", { n: args.payload.n });
        }, 30);
        return null;
      }
      if (semGit(cmd)) throw "fatal: not a git repository (or any of the parent directories): .git";
      if (cmd === "janela_recados") return respostas.janela_recados.splice(0);
      // Toda pasta de bot existe aqui, quantos bots forem.
      if (cmd === "pastas_existem") return args.pastas.map(() => true);
      if (cmd === "board_read" && args.name === "kanban-marcas.json") return respostas.duvidas_read;
      // ?cenario=equipe: o CTO passa o trabalho ao Dev, que fica rodando; a conversa segue livre.
      if (cmd === "bot_run" && cenario("equipe")) {
        if (args.job.id !== "b0") return new Promise(() => {});
        return { texto: `Passei a correção ao Dev.\n\n<delegar para="Dev projeto-de-demonstracao">Corrija a agência que some ao salvar.</delegar>`, sessao: "s1", negados: [] };
      }
      if (cmd === "bot_run" && (cenario("fila") || cenario("conta-bots") || ["vigia", "vigia-parado", "vigia-vazio"].some(cenario))) return new Promise((_, falhar) => (parar = () => falhar("Parado por você")));
      // O envio que não termina, o que falha por falta de internet e o que pede para entrar de novo.
      if (cmd === "sync_buscar" && (cenario("conta-enviando") || cenario("conta-atualizar"))) return new Promise(() => {});
      if (cmd === "sync_buscar" && (cenario("conta-falha") || cenario("conta-falha-disco"))) throw "SEM_REDE";
      if (cmd === "sync_buscar" && cenario("conta-sessao")) throw "ENTRAR";
      if (cmd === "note_save" && (cenario("conta-disco") || cenario("conta-falha-disco"))) throw "não há espaço no disco";
      // ?cenario=limite: o plano da conta em uso acabou no meio do trabalho.
      // A hora de voltar é sempre daqui a duas horas: a foto mostra o recado com hora, que é o
      // caso de quem acabou de esbarrar no limite.
      if (cmd === "bot_run" && cenario("limite")) throw `Claude AI usage limit reached|${Math.floor(Date.now() / 1000) + 7200}`;
      if (cmd === "bot_stop") parar();
      // ?cenario=contas-ilegiveis: o contas.json está no disco e não abre. A lista não vem, e a
      // seção precisa dizer o que houve em vez de parecer uma instalação nova.
      if (cmd === "contas_claude_listar" && cenario("contas-ilegiveis")) {
        throw "Não consegui ler a lista de contas do Claude. Confira quem pode ler o arquivo contas.json, dentro de contas-claude na pasta de dados do IGNIS, e tente de novo.";
      }
      // O login de uma conta do Claude só termina no navegador: aqui ele fica esperando, como de verdade.
      if (cmd === "contas_claude_entrar") {
        setTimeout(() => window.__emitir("contas-claude-endereco", "https://claude.ai/oauth/authorize?code=1&client_id=ignis-exemplo"), 200);
        return new Promise(() => {});
      }
      return cmd in respostas ? respostas[cmd] : cmd.startsWith("plugin:event") ? 1 : null;
    },
  };
}

// ---------- varredura (roda dentro da página) ----------
function varrer() {
  const nome = (e) => {
    const classes = typeof e.className === "string" ? e.className.trim().split(/\s+/).slice(0, 3).join(".") : "";
    return `${e.tagName.toLowerCase()}${classes ? "." + classes : ""}`;
  };
  const achados = [];
  const vistos = new Set();
  const anotar = (tipo, e, extra = "") => {
    const chave = `${tipo}|${nome(e)}`;
    if (vistos.has(chave)) return;
    vistos.add(chave);
    achados.push(`${tipo}  ${nome(e)}  ${extra}${(e.textContent ?? "").trim().slice(0, 60)}`);
  };
  for (const e of document.querySelectorAll("body *")) {
    if (e.closest(".cm-editor, .xterm, .ui-seg-reguas, .ui-so-leitor, svg")) continue;
    if (e.clientWidth === 0 || e.clientHeight === 0 || getComputedStyle(e).visibility === "hidden") continue;
    const w = e.scrollWidth - e.clientWidth;
    const a = e.scrollHeight - e.clientHeight;
    if (w <= 1 && a <= 1) continue;
    const s = getComputedStyle(e);
    const rola = (w > 1 && /auto|scroll/.test(s.overflowX)) || (a > 1 && /auto|scroll/.test(s.overflowY));
    const reticencias = s.textOverflow === "ellipsis" && w > 0; // 1 px já desenha as reticências
    const corta = reticencias || (w > 1 && /hidden|clip/.test(s.overflowX)) || (a > 1 && /hidden|clip/.test(s.overflowY));
    const medida = `(+${Math.max(0, w)}x +${Math.max(0, a)}y) `;
    if (corta) anotar(e.closest(".ui-dica-ancora") ? "CORTE com Dica" : "CORTE SEM DICA", e, medida);
    else if (rola) anotar("rolagem", e, medida);
    else if (w > 1) anotar("vaza de lado", e, `${medida}em ${e.parentElement?.className} `);
  }
  // Rótulos da interface em mais de uma linha.
  for (const e of document.querySelectorAll("button, [role=tab], .ui-chip, .pane-title, .section-title, .statusbar, h1, h2")) {
    if (e.clientWidth === 0 || e.closest(".ui-seg-reguas, .ui-item, .theme-card, .wt-card")) continue;
    const andar = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n = andar.nextNode(); n; n = andar.nextNode()) {
      if (!n.textContent.trim() || n.parentElement.closest(".ui-so-leitor")) continue;
      const faixa = document.createRange();
      faixa.selectNodeContents(n);
      const topos = new Set([...faixa.getClientRects()].map((r) => Math.round(r.top)));
      if (topos.size > 1) anotar("QUEBRA DE LINHA", e);
    }
  }
  // Nada pode sair pela direita da janela (fora de áreas com rolagem própria).
  for (const e of document.querySelectorAll(".app *")) {
    const r = e.getBoundingClientRect();
    if (!r.width || r.right <= innerWidth + 1 || e.closest(".cm-editor, .xterm, svg, .ui-so-leitor")) continue;
    let p = e.parentElement;
    while (p && !/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) p = p.parentElement;
    if (!p || p.getBoundingClientRect().right > innerWidth + 1) anotar("FORA DA JANELA", e);
  }
  // Medidas de alinhamento, em px.
  const caixa = (sel, texto) => {
    const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length && (!texto || x.textContent.trim() === texto));
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return `x${Math.round(r.left)} cy${Math.round(r.top + r.height / 2)} ${Math.round(r.width)}x${Math.round(r.height)}`;
  };
  // Centro vertical de cada item da faixa e dos três cabeçalhos: dentro de cada linha, no máximo 1 px.
  const linhaDe = (rotulo, itens) => {
    const vistos = [];
    for (const [n, sel] of itens) {
      const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length);
      if (!e) continue;
      const r = e.getBoundingClientRect();
      vistos.push([n, r.top + r.height / 2]);
    }
    if (!vistos.length) return;
    const ys = vistos.map((v) => v[1]);
    const dif = Math.max(...ys) - Math.min(...ys);
    achados.push(`eixo  ${rotulo}  dif=${dif.toFixed(1)}  ${vistos.map(([n, y]) => `${n}=${y.toFixed(1)}`).join(" ")}`);
  };
  linhaDe("faixa", [
    ["logo", ".topbar ignis-losango"], ["IGNIS", ".topbar .brand"], ["abrirPasta", ".topbar-inicio .ui-botao"],
    ["pasta", ".root-name"], ["branch", ".root-branch .ui-chip, .root-branch-icone"], ["menu", ".view-switch [role=tablist]"],
  ]);
  linhaDe("cabecalhos", [
    ["arquivosTitulo", ".sidebar-top .pane-title"], ["recolherEsq", ".sidebar-top button"],
    ["abasArquivo", ".view:not(.hidden) .abas-trilho"], ["abasTerminal", ".view:not(.hidden) .term-bar [role=tablist]"],
    ["menuDireita", ".panel-top [role=tablist]"], ["recolherDir", ".panel-top button[aria-expanded]"],
  ]);
  const naFaixa = [...document.querySelectorAll(".topbar ignis-losango, .brand, .topbar-inicio .ui-botao, .root-name, .root-branch, .view-switch [role=tablist]")]
    .filter((e) => e.getClientRects().length && !e.matches(".brand"))
    .map((e) => e.getBoundingClientRect())
    .sort((a, b) => a.left - b.left);
  const marca = document.querySelector(".brand")?.getBoundingClientRect();
  if (marca && naFaixa.length > 1) {
    const vaos = naFaixa.slice(1).map((r, i) => r.left - (i === 0 ? marca.right : naFaixa[i].right));
    const rotulos = [...document.querySelectorAll(".root-name .ui-corte, .root-branch .ui-corte")].map((e) => `${e.textContent.slice(0, 8)}=${e.clientWidth}px`);
    achados.push(`faixa  vaoMin=${Math.min(...vaos).toFixed(1)}  ${rotulos.join(" ")}  abas=${[...document.querySelectorAll(".view-switch [role=tablist] [role=tab]")].map((e) => e.textContent.trim()).join("|")}`);
  }
  // Bordas visíveis que sobraram (o visual novo usa sombra, não linha).
  for (const e of document.querySelectorAll("body *")) {
    if (!e.getClientRects().length || e.closest(".cm-editor, .xterm")) continue;
    const c = getComputedStyle(e);
    const lados = ["Top", "Right", "Bottom", "Left"].filter((l) => parseFloat(c[`border${l}Width`]) > 0 && c[`border${l}Style`] !== "none" && !/, 0\)$|transparent/.test(c[`border${l}Color`]));
    if (lados.length) achados.push(`borda  ${e.tagName.toLowerCase()}.${[...e.classList].join(".")}  ${lados.join("+")}`);
  }
  const medidas = {
    colunas: document.querySelector(".workspace:not(.hidden)")?.style.gridTemplateColumns,
    topoEsquerda: caixa(".sidebar-top button"),
    topoDireita: caixa(".panel-top button[aria-expanded]"),
    telaCheia: caixa(".git-barra button[aria-label='Tela cheia']"),
  };
  for (const [chave, v] of Object.entries(medidas)) if (v) achados.push(`medida  ${chave}  ${v}`);
  const botao = [...document.querySelectorAll(".topbar button")].find((b) => b.textContent.trim() === "Abrir pasta");
  if (botao) {
    const faixa = document.createRange();
    faixa.selectNodeContents(botao);
    const t = faixa.getBoundingClientRect();
    const b = botao.getBoundingClientRect();
    achados.push(`medida  abrirPasta  folgas e${(t.left - b.left).toFixed(1)} d${(b.right - t.right).toFixed(1)} c${(t.top - b.top).toFixed(1)} b${(b.bottom - t.bottom).toFixed(1)}`);
  }
  return achados;
}

// ---------- roteiro ----------
// Outra cópia do projeto varrendo ao mesmo tempo usaria as mesmas portas, e as fotos sairiam
// do app e do Chrome dela. Então: conferir antes e mandar trocar a porta.
//
// Conferir só em 127.0.0.1 não bastava: "localhost" tem dois endereços, e o vite preview da outra cópia
// costuma atender no de IPv6 (::1). A porta parecia livre aqui, o preview de lá continuava de pé, e o
// "localhost" das fotos caía nele. Então: conferir os dois endereços, prender este preview em 127.0.0.1 e
// falar com ele por 127.0.0.1, nunca por "localhost".
const livre = (porta, endereco) =>
  new Promise((pronto) => {
    const teste = createServer();
    teste.once("error", (e) => pronto(e.code === "EAFNOSUPPORT" || e.code === "EADDRNOTAVAIL"));
    teste.once("listening", () => teste.close(() => pronto(true)));
    teste.listen(porta, endereco);
  });
for (const porta of [PORTA_APP, PORTA_CDP]) {
  for (const endereco of ["127.0.0.1", "::1"]) {
    if (!(await livre(porta, endereco))) {
      console.error(`A porta ${porta} está ocupada em ${endereco} (outra varredura?). Rode com PORTA=<outra> para não misturar as telas.`);
      process.exit(1);
    }
  }
}

// O Vite direto, e não pelo npx: assim encerrar() fecha o servidor, e não só quem o chamou.
const preview = spawn(process.execPath, [join(RAIZ, "node_modules", "vite", "bin", "vite.js"), "preview", "--host", "127.0.0.1", "--port", String(PORTA_APP), "--strictPort", ...(process.env.DIST ? ["--outDir", process.env.DIST] : [])], { cwd: RAIZ, stdio: "ignore" });
// Com a porta ocupada por outra cópia, o --strictPort derruba este servidor e as fotos sairiam
// do app alheio que já estava na porta. Melhor parar na hora e dizer qual porta trocar.
let previewCaiu = false;
preview.on("exit", () => (previewCaiu = true));
const perfil = mkdtempSync(join(tmpdir(), "ignis-chrome-"));
// Sem janela o Chrome não acha placa de vídeo e desliga o WebGL: o losango cairia sempre na
// reserva parada e a foto não mostraria as peças. O SwiftShader desenha por software, na CPU.
// Com GPU=1 ele tenta a placa de verdade (Metal, no Mac). Serve para medir o custo real; para as
// fotos o SwiftShader é melhor, porque sai igual em qualquer máquina.
// SEM_WEBGL=1 desliga o WebGL de vez: é o computador que não tem, e aí a foto mostra a reserva
// em SVG, que é o que esse usuário vê.
const VIDEO =
  process.env.SEM_WEBGL === "1"
    ? ["--disable-webgl", "--disable-webgl2"]
    : process.env.GPU === "1"
      ? ["--use-gl=angle", "--use-angle=metal"]
      : ["--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader"];
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORTA_CDP}`, `--user-data-dir=${perfil}`, ...VIDEO, ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []), "about:blank"], { stdio: "ignore" });
/**
 * Segundos de CPU gastos pelo navegador inteiro desde que ele abriu: o processo principal e todos os
 * filhos. O Performance.getMetrics só enxerga a aba, e o desenho por software mora no processo de
 * vídeo — sem isto a conta daria quase zero numa tela que está queimando um núcleo.
 */
const cpuDoNavegador = () => {
  const pais = new Map();
  const tempos = new Map();
  for (const linha of execSync("ps -Ao pid=,ppid=,cputime=").toString().trim().split("\n")) {
    const [pid, ppid, relogio] = linha.trim().split(/\s+/);
    pais.set(Number(pid), Number(ppid));
    // "MM:SS.cc" ou "HH:MM:SS": da direita para a esquerda, cada campo vale 60 vezes o anterior.
    const campos = relogio.split(":").map(Number).reverse();
    tempos.set(Number(pid), campos.reduce((total, campo, i) => total + campo * 60 ** i, 0));
  }
  const familia = new Set([chrome.pid]);
  // A lista do ps não vem em ordem de parentesco; repetir até parar de crescer acha os netos.
  for (let mudou = true; mudou; ) {
    mudou = false;
    for (const [pid, ppid] of pais) {
      if (familia.has(ppid) && !familia.has(pid)) {
        familia.add(pid);
        mudou = true;
      }
    }
  }
  let total = 0;
  for (const pid of familia) total += tempos.get(pid) ?? 0;
  return total;
};
const encerrar = () => {
  // Pelo nome só: um Chrome sem janela que fica vivo depois de uma varredura interrompida responde
  // na porta e a varredura seguinte acaba fotografando a tela dele.
  for (const quem of [preview, chrome]) {
    quem.kill();
    quem.kill("SIGKILL");
  }
  try {
    rmSync(perfil, { recursive: true, force: true });
  } catch {
    /* o perfil é temporário: se ainda estiver preso, o sistema o apaga depois. */
  }
};
process.on("exit", encerrar);
process.on("SIGINT", () => process.exit(130));

try {
  let pagina;
  for (let i = 0; i < 50 && !pagina; i++) {
    await sleep(200);
    if (previewCaiu) throw new Error(`O vite preview caiu (porta ${PORTA_APP}). Rode com PORTA=<outra>.`);
    try {
      const alvos = await (await fetch(`http://127.0.0.1:${PORTA_CDP}/json/list`)).json();
      pagina = alvos.find((t) => t.type === "page");
      await fetch(`http://127.0.0.1:${PORTA_APP}/`);
    } catch {
      pagina = undefined;
    }
  }
  if (!pagina) throw new Error("Chrome ou vite preview não subiu");
  const ws = new WebSocket(pagina.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const espera = new Map();
  const erros = [];
  /** O que o cenário quer contar na varredura sem ser um erro (o caminho do foco, por exemplo). */
  const notas = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === "Runtime.exceptionThrown") erros.push(m.params.exceptionDetails.exception?.description?.slice(0, 200));
    if (espera.has(m.id)) {
      espera.get(m.id)(m);
      espera.delete(m.id);
    }
  };
  const enviar = (method, params = {}) =>
    new Promise((res) => {
      const i = ++id;
      espera.set(i, res);
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  const rodar = async (expression) => {
    const r = await enviar("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
    return r.result?.result?.value;
  };
  /**
   * O motor 3D dos losangos entra por `import()` sob demanda e só então troca o desenho de reserva pelo canvas.
   * Sem esperar por isso, a foto sai com a reserva parada. Espera no máximo 4 s e segue mesmo assim: numa
   * máquina sem WebGL a reserva é o certo, e nenhuma tela pode deixar de ser fotografada por causa disso.
   */
  const esperarAsPecas = async () => {
    for (let i = 0; i < 40; i++) {
      const faltam = await rodar(
        `[...document.querySelectorAll("ignis-losango")].filter((e) => !e.shadowRoot?.querySelector("canvas.peca:not(.escondida)")).length`,
      );
      if (!faltam) return;
      await sleep(100);
    }
  };
  /**
   * O desenho para quando ninguém vê? Duas situações, medidas na página de verdade:
   *   · peça fora da tela: um losango posto fora da área visível tem de parar (IntersectionObserver);
   *   · janela escondida: com `document.hidden`, o laço inteiro para (visibilitychange).
   * Em cada uma, o canvas é lido duas vezes com um intervalo: mudou, está desenhando; igual, parou.
   */
  const medirParada = async () => {
    const resultado = await rodar(`(async () => {
      const assinatura = (peca) => {
        const ctx = peca.getContext("2d");
        const d = ctx.getImageData(0, 0, peca.width, peca.height).data;
        let soma = 0;
        for (let i = 0; i < d.length; i += 4) soma = (soma * 31 + d[i] + d[i + 1] * 7 + d[i + 2] * 13) % 4294967296;
        return soma;
      };
      const espera = (ms) => new Promise((r) => setTimeout(r, ms));
      const canvasDe = (el) => el?.shadowRoot?.querySelector("canvas.peca");
      const mexeu = async (peca, ms) => {
        const antes = assinatura(peca);
        await espera(ms);
        return assinatura(peca) !== antes;
      };

      // Uma peça que está mesmo à vista: dentro da janela e já desenhada em 3D (canvas à mostra).
      const aVista = [...document.querySelectorAll("ignis-losango")].find((el) => {
        const r = el.getBoundingClientRect();
        const dentro = r.width > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
        const c = canvasDe(el);
        return dentro && c && !c.classList.contains("escondida") && c.width > 0;
      });
      const naTela = canvasDe(aVista);
      if (!naTela) return "sem peça 3D à vista para medir";

      // 1. Fora da tela: a mesma peça, mas longe da área visível.
      const caixa = document.createElement("div");
      caixa.id = "peca-fora-da-tela";
      caixa.style.cssText = "position:fixed;left:-9999px;top:0";
      const fora = document.createElement("ignis-losango");
      fora.setAttribute("estado", "trabalhando");
      fora.setAttribute("tamanho", "40");
      caixa.append(fora);
      document.body.append(caixa);
      await espera(1200);
      const foraDesenhou = canvasDe(fora) ? await mexeu(canvasDe(fora), 600) : false;
      const foraTemDesenho = !!canvasDe(fora) && !canvasDe(fora).classList.contains("escondida");
      caixa.remove();

      // 2. Janela escondida: é o que o componente lê (document.hidden) e o que o navegador avisa.
      const naTelaAntes = await mexeu(naTela, 600);
      const comoEra = Object.getOwnPropertyDescriptor(Document.prototype, "hidden");
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
      await espera(300);
      const escondidaDesenhou = await mexeu(naTela, 800);
      delete document.hidden;
      if (comoEra) Object.defineProperty(Document.prototype, "hidden", comoEra);
      document.dispatchEvent(new Event("visibilitychange"));
      await espera(300);
      const voltouADesenhar = await mexeu(naTela, 600);

      return [
        "peça fora da tela: " + (foraDesenhou ? "AINDA DESENHA" : foraTemDesenho ? "parada" : "parada (nem chegou a desenhar)"),
        "janela à vista, antes: " + (naTelaAntes ? "desenhando" : "PARADA (a medida não vale)"),
        "janela escondida: " + (escondidaDesenhou ? "AINDA DESENHA" : "parada"),
        "janela de volta: " + (voltouADesenhar ? "desenhando de novo" : "NÃO VOLTOU"),
      ].join(" · ");
    })()`);
    return resultado;
  };

  /**
   * Quanto custam as peças: completa a tela até BOTS losangos (30 por padrão), conta os quadros
   * desenhados e o tempo de CPU que a aba gastou no período.
   */
  const medirPecas = async (ms) => {
    await rodar(`(() => {
      const estados = ["trabalhando", "esperando", "duvida", "dormindo", "feliz", "raiva"];
      const tem = [...document.querySelectorAll("ignis-losango")];
      const faltam = ${BOTS} - tem.length;
      // Sobrando: some com as de mais, para a medida de 8 bots ser mesmo de 8. A peça escondida
      // sai da tela e para de desenhar sozinha, que é o que o app faz com quem rolou para fora.
      for (const p of tem.slice(${BOTS})) {
        p.dataset.medidaEscondeu = "1";
        p.style.display = "none";
      }
      if (faltam <= 0) return;
      const caixa = document.createElement("div");
      caixa.id = "medida-das-pecas";
      caixa.style.cssText = "position:fixed;left:0;bottom:0;display:flex;flex-wrap:wrap;width:240px;z-index:9";
      for (let i = 0; i < faltam; i++) {
        const p = document.createElement("ignis-losango");
        p.setAttribute("estado", estados[i % estados.length]);
        p.setAttribute("tamanho", "40");
        caixa.append(p);
      }
      document.body.append(caixa);
    })()`);
    await esperarAsPecas();
    const quantas = await rodar(`[...document.querySelectorAll("ignis-losango")].filter((p) => p.style.display !== "none").length`);
    // A CPU é medida com a página entregue a si mesma: qualquer coisa que o medidor rodasse dentro
    // dela entraria na conta. Só depois, num segundo período, os quadros são contados.
    const antes = await enviar("Performance.getMetrics");
    const cpuAntes = cpuDoNavegador();
    await sleep(ms);
    const depois = await enviar("Performance.getMetrics");
    const cpuTudo = ((cpuDoNavegador() - cpuAntes) / (ms / 1000)) * 100;
    // Contar `requestAnimationFrame` mediria o ritmo do navegador (uns 60 Hz), não o das peças. O que
    // vale é quantas vezes o desenho de uma peça que nunca para mudou de verdade: o teto é 30.
    const quadros = await rodar(
      `new Promise((pronto) => {
        // Qualquer peça à vista serve: todas flutuam o tempo todo. A que trabalha vem primeiro,
        // porque é a que mais muda de um quadro para o outro.
        const tela = (e) => {
          const c = e.shadowRoot?.querySelector("canvas.peca");
          return c && !c.classList.contains("escondida") && c.width > 0 && e.style.display !== "none" ? c : null;
        };
        const todas = [...document.querySelectorAll("ignis-losango")];
        const peca = tela(todas.find((e) => e.getAttribute("estado") === "trabalhando" && tela(e)) ?? {})
          ?? todas.map(tela).find(Boolean);
        if (!peca) return pronto(-1);
        const ctx = peca.getContext("2d");
        let n = 0, passos = 0, antes = -1;
        const fim = performance.now() + ${ms};
        const passo = () => {
          passos++;
          // A imagem inteira, e não um ponto: no meio de uma peça escura que flutua devagar a cor
          // quase não muda de um quadro para o outro, e a conta sairia várias vezes menor.
          const d = ctx.getImageData(0, 0, peca.width, peca.height).data;
          let soma = 0;
          for (let i = 0; i < d.length; i += 4) soma = (soma * 31 + d[i] + d[i + 1] * 7 + d[i + 2] * 13) % 4294967296;
          const agora = soma;
          if (agora !== antes) { n++; antes = agora; }
          if (performance.now() < fim) requestAnimationFrame(passo); else pronto([n, passos]);
        };
        requestAnimationFrame(passo);
      })`,
    );
    // Olhar o canvas a cada requestAnimationFrame nunca enxerga mais quadros do que o próprio
    // requestAnimationFrame dá: se os dois números baterem, a conta está no teto do medidor, não no
    // das peças, e o número de quadros é um piso, não o valor real.
    const [vistos, olhadas] = Array.isArray(quadros) ? quadros : [quadros, 0];
    const saturou = olhadas > 0 && vistos >= olhadas * 0.9;
    const metrica = (r, nome) => r.result.metrics.find((m) => m.name === nome)?.value ?? 0;
    const cpu = metrica(depois, "TaskDuration") - metrica(antes, "TaskDuration");
    const relogio = metrica(depois, "Timestamp") - metrica(antes, "Timestamp");
    await rodar(`(() => {
      document.getElementById("medida-das-pecas")?.remove();
      for (const p of document.querySelectorAll("ignis-losango[data-medida-escondeu]")) {
        p.style.display = "";
        delete p.dataset.medidaEscondeu;
      }
    })()`);
    return (
      `${quantas} peças · ${(vistos / (ms / 1000)).toFixed(1)} quadros por segundo (teto 30` +
      `${saturou ? `; o medidor só olhou ${(olhadas / (ms / 1000)).toFixed(1)} vezes por segundo, então este número é um piso` : ""})` +
      ` · CPU da aba ${((cpu / relogio) * 100).toFixed(0)}% de um núcleo` +
      ` · CPU do navegador inteiro (aba + processo de vídeo) ${cpuTudo.toFixed(0)}% de um núcleo` +
      ` · ${await rodar("navigator.userAgent")}` +
      (process.env.GPU === "1"
        ? ` · ${await rodar(`(() => { const g = document.createElement("canvas").getContext("webgl2"); const d = g?.getExtension("WEBGL_debug_renderer_info"); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : "sem WebGL"; })()`)}`
        : " · desenho por software (SwiftShader), sem placa de vídeo: é o pior caso")
    );
  };
  /** Mostruário por cima da tela: as seis peças em tamanho grande, com o nome do estado. Serve de prova. */
  const amostraDasPecas = async () => {
    await rodar(`(() => {
      const estados = ["trabalhando", "esperando", "duvida", "dormindo", "feliz", "raiva"];
      const pecas = ["5", "6A", "6B", "6C"];
      const caixa = document.createElement("div");
      caixa.id = "amostra-das-pecas";
      caixa.style.cssText = "position:fixed;inset:0;display:grid;grid-template-columns:repeat(4,1fr);place-items:center;background:var(--bg-1);z-index:99";
      document.body.append(caixa);
      // O mostruário usa o fundo do tema, qualquer que seja ele: a peça é desenhada para a
      // superfície que estiver atrás, medida pelo brilho da cor (regra da WCAG), como no app.
      // A caixa já está na página: fora dela o getComputedStyle não devolveria cor nenhuma.
      const canais = (getComputedStyle(caixa).backgroundColor.match(/\\d+(\\.\\d+)?/g) ?? ["0", "0", "0"]).slice(0, 3).map(Number);
      const linear = (v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
      const claro = 0.2126 * linear(canais[0]) + 0.7152 * linear(canais[1]) + 0.0722 * linear(canais[2]) > 0.1791;
      // Uma linha por estado, uma coluna por peça: a prova de que qualquer peça faz qualquer estado.
      for (const estado of estados)
        for (const qual of pecas) {
          const celula = document.createElement("div");
          celula.style.cssText = "display:grid;place-items:center;gap:6px;color:var(--text);font:600 13px system-ui";
          const peca = document.createElement("ignis-losango");
          peca.setAttribute("peca", qual);
          peca.setAttribute("estado", estado);
          peca.setAttribute("tamanho", "96");
          peca.setAttribute("fundo", claro ? "claro" : "escuro");
          // O atributo manda na resolução do desenho; a largura na tela vem do estilo, como no embrulho React.
          peca.style.width = "96px";
          celula.append(peca, Object.assign(document.createElement("span"), { textContent: qual + " · " + estado }));
          caixa.append(celula);
        }
    })()`);
    await esperarAsPecas();
    await sleep(600);
  };
  /**
   * Vaivém por cima da tela: as Folhas passando de fechada para trabalhando e de volta, sozinhas,
   * no tamanho grande e no de 20 px da aba. Com QUADROS sai o vídeo das duas poses e da passagem.
   */
  const vaivemDasFolhas = async (ciclo = 3000) => {
    await rodar(`(() => {
      const caixa = document.createElement("div");
      caixa.id = "vaivem-das-folhas";
      caixa.style.cssText = "position:fixed;inset:0;display:grid;grid-auto-flow:column;place-items:center;background:var(--bg-1);z-index:99";
      document.body.append(caixa);
      const pecas = [];
      for (const tamanho of [96, 20]) {
        const celula = document.createElement("div");
        celula.style.cssText = "display:grid;place-items:center;gap:12px;color:var(--text);font:600 13px system-ui";
        const peca = document.createElement("ignis-losango");
        peca.setAttribute("peca", "5");
        peca.setAttribute("estado", "esperando");
        peca.setAttribute("tamanho", String(tamanho));
        peca.style.width = tamanho + "px";
        const letra = Object.assign(document.createElement("span"), { textContent: tamanho + " px · fechada" });
        celula.append(peca, letra);
        caixa.append(celula);
        pecas.push([peca, letra, tamanho]);
      }
      let trabalhando = false;
      window.__vaivem = setInterval(() => {
        trabalhando = !trabalhando;
        for (const [peca, letra, tamanho] of pecas) {
          peca.setAttribute("estado", trabalhando ? "trabalhando" : "esperando");
          letra.textContent = tamanho + " px · " + (trabalhando ? "trabalhando" : "fechada");
        }
      }, ${ciclo});
    })()`);
    await esperarAsPecas();
    await sleep(400);
  };
  await enviar("Runtime.enable");
  await enviar("Page.enable");
  if (MEDIR) await enviar("Performance.enable");
  // O tema claro é lido aqui e entregue à página: dentro dela não há acesso a arquivo.
  const temaClaro = readFileSync(join(RAIZ, "vitrine", "tema-claro.json"), "utf8");
  await enviar("Page.addScriptToEvaluateOnNewDocument", { source: `window.__TEMA_CLARO = ${temaClaro};\n(${instalarSimulacao})()` });

  /**
   * Repete até a página dizer que sim. A lista de bots, os quadros e o Kanban chegam do disco depois
   * da primeira pintura: sem esperar por eles, a varredura parava no meio por causa do relógio.
   */
  const ate = async (expressao, quanto = 4000) => {
    for (const fim = Date.now() + quanto; ; ) {
      if (await rodar(expressao)) return true;
      if (Date.now() >= fim) return false;
      await sleep(150);
    }
  };

  // Clica no primeiro elemento visível do seletor cujo texto, aria-label ou título casa.
  const clicar = async (seletor, texto) => {
    const ok = await ate(`(() => {
      const re = new RegExp(${JSON.stringify(texto ?? "")});
      const el = [...document.querySelectorAll(${JSON.stringify(seletor)})].find(
        (e) => e.getClientRects().length && re.test(e.getAttribute("aria-label") || e.textContent.trim()));
      if (!el) return false;
      el.click();
      return true;
    })()`);
    if (!ok) erros.push(`não achei: ${seletor} ${texto ?? ""}`);
    await sleep(450);
  };
  // Aperta uma tecla onde o foco estiver, como o usuário faria.
  const tecla = async (key, windowsVirtualKeyCode, code = key) => {
    for (const type of ["keyDown", "keyUp"]) await enviar("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode });
    await sleep(350);
  };
  const esc = () => tecla("Escape", 27);
  const aba = (texto) => clicar("[role=tab]", texto);
  /** Espera a pilha de avisos nascer: ela depende da conferência do vigia, não da pintura da tela. */
  const temCartao = async () => {
    if (await ate(`!!document.querySelector(".ui-avisos .ui-aviso")`, 45000)) return void (await sleep(300));
    const onde = await rodar(`(document.querySelector(".statusbar")?.textContent || "sem barra de baixo").slice(0, 120)`);
    erros.push(`a pilha de avisos não apareceu; barra de baixo: ${onde}`);
  };

  /** Anda de Tab em Tab e anota por onde o foco passou até entrar (ou não) no seletor. */
  const tabearAte = async (seletor, voltas = 40) => {
    const caminho = [];
    for (let i = 0; i < voltas; i++) {
      for (const type of ["rawKeyDown", "keyUp"]) await enviar("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
      const onde = await rodar(`(() => {
        const a = document.activeElement;
        if (!a || a === document.body) return null;
        const nome = (a.getAttribute("aria-label") || a.textContent || "").trim().slice(0, 40);
        // O elemento focado já responde por :focus-visible: ler o pseudo-elemento devolveria vazio.
        const estilo = getComputedStyle(a);
        const contorno = estilo.outlineStyle === "none" ? estilo.boxShadow : \`\${estilo.outlineWidth} \${estilo.outlineColor}\`;
        return { nome, dentro: !!a.closest(${JSON.stringify(seletor)}), contorno };
      })()`);
      if (!onde) continue;
      caminho.push(onde.nome);
      if (onde.dentro) {
        notas.push(`foco pelo teclado chega em "${onde.nome}" com ${caminho.length} Tabs, contorno ${onde.contorno}`);
        return true;
      }
    }
    erros.push(`foco pelo teclado não chega em ${seletor}: ${caminho.join(" › ")}`);
    return false;
  };
  // O menu do botão direito, no canto de baixo do elemento.
  const menuDe = async (seletor) => {
    const achou = await ate(`(() => {
      const e = document.querySelector(${JSON.stringify(seletor)});
      if (!e) return false;
      const r = e.getBoundingClientRect();
      e.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.bottom }));
      return true;
    })()`);
    if (!achou) erros.push(`não achei: ${seletor}`);
    await sleep(300);
  };
  const rolarAte = async (seletor, texto) => {
    const achar = texto
      ? `[...document.querySelectorAll(${JSON.stringify(seletor)})].find((x) => x.getClientRects().length && new RegExp(${JSON.stringify(texto)}).test(x.getAttribute("aria-label") || x.textContent.trim()))`
      : `document.querySelector(${JSON.stringify(seletor)})`;
    if (!(await ate(`(() => { const e = ${achar}; e?.scrollIntoView({ block: "center" }); return !!e; })()`))) erros.push(`não achei: ${seletor} ${texto ?? ""}`);
    await sleep(200);
  };
  // Espera um elemento aparecer (um modal que só vem depois de uma conversa com o Rust, por exemplo).
  const esperarPor = async (seletor) => {
    if (!(await ate(`!!document.querySelector(${JSON.stringify(seletor)})`, 6000))) erros.push(`não apareceu: ${seletor}`);
    await sleep(300);
  };
  // O pedido de fechar a janela, como o botão do sistema faria.
  const fechar = async () => {
    await rodar(`__emitir("tauri://close-requested", null)`);
    await sleep(900);
  };
  // Arrasta a alça `qual` dentre as de `seletor` até a posição x, com o ponteiro de verdade.
  const arrastarAlca = async (seletor, qual, x) => {
    const p = await rodar(`(() => { const r = document.querySelectorAll(${JSON.stringify(seletor)})[${qual}]?.getBoundingClientRect(); return r && [r.left + r.width / 2, r.top + 200]; })()`);
    if (!p) {
      erros.push(`não achei: ${seletor} [${qual}]`);
      return;
    }
    const mouse = (type, px, buttons) => enviar("Input.dispatchMouseEvent", { type, x: px, y: p[1], button: "left", buttons, clickCount: 1 });
    await mouse("mousePressed", p[0], 1);
    await mouse("mouseMoved", (p[0] + x) / 2, 1);
    await mouse("mouseMoved", x, 1);
    await mouse("mouseReleased", x, 0);
    await sleep(350);
  };
  // Põe o ponteiro de verdade em cima do elemento, para aparecer o que só o mouse revela.
  const sobre = async (seletor, texto) => {
    const p = await rodar(`(() => {
      const re = new RegExp(${JSON.stringify(texto ?? "")});
      const el = [...document.querySelectorAll(${JSON.stringify(seletor)})].find(
        (e) => e.getClientRects().length && re.test(e.getAttribute("aria-label") || e.textContent.trim()));
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    })()`);
    if (!p) return erros.push(`não achei: ${seletor} ${texto ?? ""}`);
    await enviar("Input.dispatchMouseEvent", { type: "mouseMoved", x: p[0], y: p[1], buttons: 0 });
    await sleep(350);
  };
  // As divisórias das três colunas da janela: 0 = esquerda, 1 = direita.
  const arrastar = (qual, x) => arrastarAlca(".col-split", qual, x);
  let janela = 0;

  // Solta na conversa três imagens desenhadas na hora e um arquivo que não entra, para aparecer o aviso.
  const anexarImagens = async (alvo = ".conversa") => {
    // Sem o alvo não há o que anexar: um aviso na varredura, não uma parada no meio dela.
    if (!(await ate(`!!document.querySelector(${JSON.stringify(alvo)})`))) {
      erros.push(`não achei: ${alvo}`);
      return;
    }
    await rodar(`(async () => {
      const dados = new DataTransfer();
      for (const [nome, cor] of [["tela.png", "teal"], ["erro.png", "firebrick"], ["esboco.png", "slateblue"]]) {
        const tela = new OffscreenCanvas(320, 200);
        const c = tela.getContext("2d");
        c.fillStyle = cor;
        c.fillRect(0, 0, 320, 200);
        c.fillStyle = "white";
        c.fillRect(40, 40, 240, 30);
        dados.items.add(new File([await tela.convertToBlob({ type: "image/png" })], nome, { type: "image/png" }));
      }
      dados.items.add(new File(["x"], "relatorio-de-atendimentos.pdf", { type: "application/pdf" }));
      document.querySelector(${JSON.stringify(alvo)}).dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dados }));
    })()`);
    await sleep(450);
  };

  // Só escreve no campo da conversa; o texto fica lá, sem enviar.
  const escrever = async (texto) => {
    if (!(await rodar(`(() => { const e = document.querySelector(".compositor textarea"); e?.focus(); return !!e; })()`))) erros.push("não achei: o campo da conversa");
    await enviar("Input.insertText", { text: texto });
    await sleep(300);
  };
  // Escreve no campo da conversa e aperta Enter, como o usuário.
  const mandar = async (texto) => {
    await escrever(texto);
    await tecla("Enter", 13);
    await sleep(450);
  };
  // Põe o foco no elemento, pelo teclado, e devolve se achou.
  const focar = async (seletor, texto) => {
    const ok = await ate(`(() => {
      const re = new RegExp(${JSON.stringify(texto ?? "")});
      const el = [...document.querySelectorAll(${JSON.stringify(seletor)})].find(
        (e) => e.getClientRects().length && re.test(e.getAttribute("aria-label") || e.textContent.trim()));
      el?.focus();
      return !!el;
    })()`);
    if (!ok) erros.push(`não achei: ${seletor} ${texto ?? ""}`);
    await sleep(200);
    return ok;
  };

  const abrirGit = () => aba("^Git");
  // Na tela estreita a lista do Git começa fechada.
  const mostrarLista = async () => {
    if (!(await rodar(`!!document.querySelector(".git-lista")`))) await clicar(".git-barra button", "^Mostrar ou esconder a lista$");
  };

  const ajustes = (secao) => async () => {
    await clicar("button", "^Configurações$");
    await clicar(".config-menu button", `^${secao}`);
  };
  // Põe o menu das visões na lateral, pela própria página de configurações.
  // O seletor é um <select> do sistema: muda o valor como a pessoa faria, avisando o React.
  const escolherProjeto = async (texto) => {
    const ok = await rodar(`(() => {
      const s = document.querySelector(".kanban-filtro select");
      const o = [...(s?.options ?? [])].find((x) => new RegExp(${JSON.stringify(texto)}).test(x.textContent));
      if (!o) return false;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(s, o.value);
      s.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    })()`);
    if (!ok) erros.push(`não achei o projeto: ${texto}`);
    await sleep(350);
  };
  const menuNoLado = async () => {
    await ajustes("Layout")();
    await rodar(`(() => {
      const s = document.querySelector('select[aria-label="Posição do menu"]');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(s, "lado");
      s.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    await sleep(600);
  };
  // Abre, uma a uma, as páginas da barra da esquerda: cada uma ganha a aba dela no menu principal.
  const abrirTudoDoLado = async () => {
    for (const nome of ["^Kanban", "^Anotações", "^Quadros", "^Git", "^Terminais"]) await aba(nome);
  };
  // Digita no JSON dos tipos de projeto: as Configurações passam a ter alteração não salva.
  const mexerNosTipos = async () => {
    await ajustes("Tipos de projeto")();
    if (!(await rodar(`(() => { const e = document.querySelector("textarea.config-json, .config-json textarea"); e?.focus(); return !!e; })()`))) erros.push("não achei: o JSON dos tipos de projeto");
    await enviar("Input.insertText", { text: '[{ "id": "go", "nome": "Go" }]' });
    await sleep(500);
  };
  // Abre a conversa de um bot da lista, fixado (Ignis) ou não.
  const abrirBot = (nome) => clicar(".bots-fixado, .bots-item", nome);
  // Na coluna estreita a lista de anotações fica atrás do botão de voltar.
  const listaDeNotas = async () => {
    await aba("^Anotações");
    await rodar(`document.querySelector(".notas-voltar")?.click()`);
    await sleep(200);
  };
  const telas = [
    ["editor", async () => {
      for (const n of ["Formulario", "server", "README"]) await clicar(".tree-row", n);
    }],
    ["terminais", async () => aba("^Terminais")],
    // Quatro terminais, um em cada estado: pronto, trabalhando, com erro e parado.
    ["terminais-abertos", async () => {
      await aba("^Terminais");
      const saida = (id) => rodar(`__emitir("term-data", { id: "${id}", data: [111, 107, 13, 10], start: 0 })`);
      for (const [id, model, nome] of [["t-pronto", "opus", "Relatórios"], ["t-trabalha", "sonnet", "Testes"], ["t-erro", "shell", "Servidor"], ["t-parado", "opus", "Login"]])
        await rodar(`__emitir("term-agente-abriu", ${JSON.stringify({ id, model, effort: "high", pasta: "/Exemplo/projeto", nome })})`);
      await sleep(600);
      await saida("t-pronto");
      await sleep(3600);
      await saida("t-trabalha");
      await rodar(`__emitir("term-status", { id: "t-erro", ok: false }); __emitir("term-exit", "t-erro")`);
      await sleep(700);
    }],
    ["git", async () => abrirGit()],
    // As alças de largura: a lista e o Detalhe alargados.
    ["git-larguras", async () => { await abrirGit(); await mostrarLista(); await arrastarAlca(".git-corpo .ui-divisoria", 0, 420); await arrastarAlca(".git-tela > .ui-divisoria", 0, janela - 520); }, "", "", "1440x900"],
    ["git-branch", async () => { await abrirGit(); await mostrarLista(); await clicar(".git-lista button", "^feat/autenticacao"); }],
    ["git-commit", async () => { await abrirGit(); await clicar(".gg-linha", "Renova a sess"); }],
    ["git-pr", async () => { await abrirGit(); await mostrarLista(); await clicar(".git-lista button", "^#14"); }],
    ["git-worktree", async () => { await abrirGit(); await mostrarLista(); await clicar(".git-lista button", "wt-feat"); }],
    ["git-etiquetas", async () => { await abrirGit(); await clicar(".gg-mais", "^Mais"); }],
    ["git-ambiente", async () => { await abrirGit(); await clicar(".git-barra button", "^Ambiente"); }],
    ["git-enviar", async () => { await abrirGit(); await clicar(".git-barra button", "^Push"); }],
    ["git-busca", async () => { await abrirGit(); await focar(".git-busca input"); await enviar("Input.insertText", { text: "porta" }); await sleep(300); }],
    ["git-nova-worktree", async () => { await abrirGit(); await mostrarLista(); await clicar(".git-lista button", "^Nova worktree$"); }],
    ["kanban", async () => aba("^Kanban")],
    ["kanban-nova", async () => { await aba("^Kanban"); await clicar(".kb-head button", "^Nova tarefa em Fazendo$"); }],
    ["kanban-nova-com-anexo", async () => { await aba("^Kanban"); await clicar(".kb-head button", "^Nova tarefa em A fazer$"); await anexarImagens(".kb-novo"); }],
    ["kanban-editar-com-anexo", async () => { await aba("^Kanban"); await clicar(".kb-open", "Corrigir"); await anexarImagens(".kb-form"); }],
    // A primeira coluna puxada para a direita: larga, e as outras dividindo o que sobrou.
    ["kanban-coluna-larga", async () => { await aba("^Kanban"); await arrastarAlca(".kanban .ui-divisoria", 0, 760); }],
    // A última coluna também tem alça: puxada para a esquerda, ela fica estreita.
    ["kanban-coluna-estreita", async () => { await aba("^Kanban"); await arrastarAlca(".kanban .ui-divisoria", 4, janela - 260); }],
    // O arquivo de marcas quebrado: os cartões aparecem e o aviso diz o nome do arquivo.
    ["kanban-marcas-quebradas", async () => aba("^Kanban"), "marcas-quebradas"],
    // Com o filtro num projeto só, a coluna Dúvidas vazia conta o que ficou de fora.
    ["kanban-duvida-de-outro-projeto", async () => { await aba("^Kanban"); await escolherProjeto("projeto-de-demonstracao"); }, "duvida-de-outro-projeto"],
    // Um projeto filtrado, escolhido no seletor, com o cartão novo aberto nele.
    ["kanban-um-projeto", async () => { await aba("^Kanban"); await escolherProjeto("projeto-de-demonstracao"); await clicar(".kb-head button", "^Nova tarefa em Fazendo$"); }, "duvida-de-outro-projeto"],
    ["anotacoes", async () => { await listaDeNotas(); await clicar(".nota-item", "Ideias"); }],
    ["daily", async () => { await listaDeNotas(); await clicar(".nota-item", "Daily"); }],
    ["bots-ignis", async () => { await aba("^Bots"); await clicar(".bots-fixado", "^Ignis"); }],
    ["bots-ignis-configurar", async () => { await aba("^Bots"); await clicar(".bots-fixado", "^Ignis"); await aba("^Configurar"); }],
    ["bots-ignis-skills", async () => { await aba("^Bots"); await clicar(".bots-fixado", "^Ignis"); await aba("^Configurar"); await rolarAte(".bots-prontas"); }],
    ["bots", async () => { await aba("^Bots"); await clicar(".bots-item", "CTO"); }],
    // A lista com um bot esperando resposta (o Dev, com os pontinhos) e os outros sem nada.
    ["bots-com-duvida", async () => aba("^Bots"), "bots-duvida"],
    // Um grupo recolhido: fica só o nome dele. (Com a conversa aberta, a coluna estreita já esconde a lista.)
    ["bots-grupo-recolhido", async () => { await aba("^Bots"); await clicar(".bots-grupo button", "^Recolher"); }],
    ["bots-com-erro", async () => { await aba("^Bots"); await clicar(".bots-item", "DBA"); }],
    ["relato-de-erro", async () => { await aba("^Bots"); await clicar(".bots-item", "DBA"); await clicar("button", "^Criar issue$"); }],
    ["relato-pelo-rodape", async () => { await rodar(`document.querySelector(".topo-logo").click()`); await sleep(300); await clicar("button", "^Relatar um erro$"); }],
    ["bots-com-anexo", async () => { await aba("^Bots"); await clicar(".bots-item", "CTO"); await anexarImagens(); }],
    // A lista de bots alargada pela alça, com o bot aberto no que sobrou.
    ["bots-lista-larga", async () => { await aba("^Bots"); await clicar(".bots-item", "CTO"); await arrastarAlca(".bots > .ui-divisoria", 0, 760); }],
    ["bots-rodando-com-fila", async () => { await aba("^Bots"); await clicar(".bots-item", "CTO"); await mandar("Quando acabar, atualize o README."); }, "fila"],
    ["bots-equipe-trabalhando", async () => { await aba("^Bots"); await clicar(".bots-item", "CTO"); await mandar("Corrija a agência que some ao salvar."); }, "equipe"],
    ["bots-fila-parada", async () => { await aba("^Bots"); await clicar(".bots-item", "CTO"); await clicar(".compositor button", "^Parar$"); }, "fila"],
    ["bots-fila-erro", async () => { await aba("^Bots"); await clicar(".bots-item", "CTO"); }, "fila-erro"],
    ["bots-fila-desistida", async () => { await aba("^Bots"); await clicar(".bots-item", "CTO"); }, "fila-desistida"],
    ["bots-fila-plano", async () => { await aba("^Bots"); await clicar(".bots-item", "CTO"); }, "fila-plano"],
    ["pendencias", async () => clicar(".statusbar button", "pendências$"), "fila-desistida"],
    // O vigia confere a cada 20 segundos: a espera é pela travada, que só aparece na conferência.
    ["pendencias-vigia", async () => { await temCartao(); await clicar(".statusbar button", "pendência"); }, "vigia"],
    ["avisos-do-vigia", async () => temCartao(), "vigia"],
    // A mesma pilha, agora só pelo teclado: a foto mostra onde o contorno do foco para.
    ["avisos-do-vigia-foco", async () => { await temCartao(); await tabearAte(".ui-avisos"); }, "vigia"],
    // "Responder" nas pendências leva à conversa do bot, com a pergunta à vista, não à aba de configurar.
    ["pendencias-responder", async () => { await temCartao(); await clicar(".statusbar button", "pendência"); await clicar(".pend-botoes button", "^Responder$"); }, "vigia"],
    // A pendência parada pelo limite do plano, no fim da lista: o botão diz "Enviar agora" e o "Falta" cabe inteiro.
    ["pendencias-plano", async () => { await temCartao(); await clicar(".statusbar button", "pendência"); await rolarAte(".pend-lista li:last-child"); }, "vigia"],
    ["pendencias-suspensa", async () => clicar(".statusbar button", "Vigia parada"), "vigia-parado"],
    ["pendencias-vazia", async () => clicar(".statusbar button", "Vigia parada"), "vigia-vazio"],
    ["bots-configurar", async () => { await aba("^Bots"); await clicar(".bots-item", "CTO"); await aba("^Configurar"); }],
    // O Dev está fixado na segunda conta do Claude.
    ["bots-configurar-contas", async () => { await aba("^Bots"); await clicar(".bots-item", "^Dev"); await aba("^Configurar"); await rolarAte('select[aria-label="Conta do Claude"]'); }],
    // Com uma conta só, a escolha de conta nem aparece.
    // O seletor com o nome de conta mais comprido escolhido.
    ["bots-configurar-conta-comprida", async () => { await aba("^Bots"); await clicar(".bots-item", "^Dev"); await aba("^Configurar"); await rolarAte('select[aria-label="Conta do Claude"]'); }, "claude-conta-comprida"],
    // Com uma conta só, a linha "Conta do Claude" nem aparece: a âncora é a linha seguinte.
    ["bots-configurar-contas-uma", async () => { await aba("^Bots"); await clicar(".bots-item", "^Dev"); await aba("^Configurar"); await rolarAte(".config-linha", "^Continuar a conversa"); }, "uma-conta"],
    ["bots-contas-limite", async () => { await aba("^Bots"); await clicar(".bots-item", "CTO"); await mandar("Revise os commits de hoje."); }, "limite"],
    // (A tela do seletor de cor do rosto saiu com o losango: a cor continua gravada, mas não se escolhe mais.)
    ["bots-memoria", async () => { await aba("^Bots"); await clicar(".bots-item", "CTO"); await aba("^Memória"); }],
    ["quadros-todas", async () => aba("^Quadros")],
    ["quadros-automacao", async () => { await aba("^Quadros"); await clicar(".q-alto .ui-botao", "^Todas"); await clicar(".q-lista button", "^Pegar o próximo"); await clicar("button", "^Mostrar tudo"); }],
    ["quadros-tela-cheia", async () => { await aba("^Quadros"); await clicar(".q-alto .ui-botao", "^Todas"); await clicar(".q-lista button", "^Pegar o próximo"); await clicar("button", "^Tela cheia$"); await clicar("button", "^Mostrar tudo"); }],
    ["quadros-desenho", async () => { await aba("^Quadros"); await clicar(".q-alto .ui-botao", "^Todas"); await clicar(".q-lista button", "^Rascunho"); await clicar("button", "^Lápis"); }],
    ["quadros-lista", async () => { await aba("^Quadros"); await clicar(".q-alto .ui-botao", "^Todas"); }],
    ["claude", async () => aba("^Claude")],
    // Claude é painel: com a coluna recolhida, o ícone dele reabre a coluna e não vira aba no dock.
    ["claude-na-coluna", async () => {
      await clicar("button", "^Abrir barra da direita$");
      await clicar("button", "^Minimizar barra da direita$");
      await aba("^Claude");
    }],
    // Kanban e Anotações moram na barra da esquerda: abertos por ela, vão para o meio com aba no dock.
    // O efeito do Dock: o ponteiro parado sobre um ícone da barra de cima e da lateral.
    ["dock-cima", async () => sobre(".barra-cima .barra-item", "^Git"), "paginas"],
    ["dock-lado", async () => sobre(".barra-esquerda .barra-item", "Kanban"), "paginas"],
    ["abas-no-dock", async () => {
      await clicar("button", "^Configurações$");
      await aba("^Kanban");
      await aba("^Anotações");
    }, "paginas"],
    // O x de fechar a aba aparece com o mouse em cima dela.
    ["abas-no-dock-fechar", async () => {
      await clicar("button", "^Configurações$");
      await aba("^Kanban");
      await sobre(".menu-principal .barra-item", "^Configurações$");
    }, "paginas"],
    // A página avisou que tem alteração não salva: ponto no canto da aba e dica dizendo isso.
    ["abas-ponto", async () => {
      await mexerNosTipos();
      await sobre(".menu-principal .barra-item", "^Configurações");
    }],
    // Fechar a aba com alteração não salva pergunta antes.
    ["abas-ponto-fechar", async () => {
      await mexerNosTipos();
      await clicar(".menu-principal .barra-fechar", "^Fechar Configurações$");
    }],
    // "Mandar para" uma lateral: o ícone muda de barra e a página vai para o meio, com aba.
    ["abas-mandar-para", async () => {
      await menuDe('.menu-principal [aria-label^="Kanban"]');
      await clicar("button", "^Mandar para: Barra da direita$");
    }],
    // "Abrir barra" numa lateral só com página: ela vai para o meio, e a coluna não abre.
    ["abas-abrir-barra", async () => {
      await menuDe('[aria-label^="Claude"]');
      await clicar("button", "^Remover Claude");
      await menuDe('.menu-principal [aria-label^="Kanban"]');
      await clicar("button", "^Mandar para: Barra da direita$");
      await clicar(".menu-principal .barra-fechar", "^Fechar Kanban$");
      await clicar("button", "^Abrir barra da direita$");
    }],
    // Barra cheia (menu na lateral, janela baixa): as abas inativas mais antigas vão para o "+N".
    ["abas-mais-n", async () => {
      await menuNoLado();
      await abrirTudoDoLado();
    }, "barra-cheia"],
    // O "+N" aberto: o nome de cada página guardada e o fechar todas.
    ["abas-mais-n-aberto", async () => {
      await menuNoLado();
      await abrirTudoDoLado();
      await clicar(".barra-mais", "páginas abertas");
    }, "barra-cheia", "", "900x560"],
    // O "+" ao lado do nome da pasta atual e as duas opções dele.
    ["abrir-pasta-mais", async () => sobre(".sidebar-top button", "^Abrir pasta ou arquivo$")],
    ["abrir-pasta-menu", async () => clicar(".sidebar-top button", "^Abrir pasta ou arquivo$")],
    ["conta", ajustes("Conta")],
    ["conta-aberta", ajustes("Conta"), "conta-ok"],
    ["conta-nao-viajou", ajustes("Conta"), "conta-fora"],
    ["conta-pergunta-de-saida", async () => sleep(600), "conta-pergunta"],
    ["conta-fechar-enviando", fechar, "conta-enviando"],
    ["conta-fechar-sem-internet", fechar, "conta-falha"],
    ["conta-fechar-entrar-de-novo", fechar, "conta-sessao"],
    // Tela 4 ao fechar: com a pergunta adiada (Esc), fechar avisa que ela continua lá.
    ["conta-fechar-com-pergunta", async () => { await esc(); await fechar(); }, "conta-pergunta"],
    // Tela 7: o mesmo envio, pedido pelo botão Atualizar; os botões falam em atualizar.
    // A pergunta às outras janelas espera 1,5 s por quem não responde, e só então vem o modal.
    // A barra do Git também põe um "Atualizar" aqui: o botão da versão nova é o primário.
    ["conta-atualizar-enviando", async () => { await clicar(".statusbar-fim .ui-botao-primario", "^Atualizar$"); await esperarPor(".envio-andamento, .ui-modal"); }, "conta-atualizar"],
    // O disco recusou a anotação: fechar mostra o motivo, com voltar ou fechar mesmo assim.
    ["conta-fechar-sem-disco", async () => {
      await listaDeNotas();
      await clicar(".nota-item", "Ideias");
      await rodar(`document.querySelector(".nota textarea")?.focus()`);
      await enviar("Input.insertText", { text: " e mais uma linha escrita agora." });
      await sleep(900);
      await fechar();
    }, "conta-disco"],
    // O envio falhou e o disco também: a Conta não pode dizer que está tudo salvo neste computador.
    ["conta-nao-salvo-na-conta", async () => {
      await listaDeNotas();
      await clicar(".nota-item", "Ideias");
      await rodar(`document.querySelector(".nota textarea")?.focus()`);
      await enviar("Input.insertText", { text: " e mais uma linha escrita agora." });
      await sleep(900);
      await ajustes("Conta")();
    }, "conta-falha-disco"],
    // Tela 3: o aviso fixo na barra de baixo, sem nenhum modal aberto.
    ["conta-barra-falta-enviar", async () => sleep(900), "conta-falha"],
    // O aviso da sincronização: na barra fica a contagem, e o texto inteiro espera na Conta.
    ["conta-barra-com-avisos", async () => sleep(900), "conta-avisos"],
    ["conta-avisos-na-conta", async () => { await sleep(900); await ajustes("Conta")(); }, "conta-avisos"],
    // As mesmas telas num tema claro: todos os embutidos são escuros, e o contraste muda tudo.
    ["conta-aberta-clara", ajustes("Conta"), "conta-ok", "", "", "claro"],
    ["conta-pergunta-de-saida-clara", async () => sleep(600), "conta-pergunta", "", "", "claro"],
    ["conta-fechar-sem-internet-clara", fechar, "conta-falha", "", "", "claro"],
    ["conta-fechar-com-bots", async () => { await aba("^Bots"); await clicar(".bots-item", "CTO"); await mandar("Corrija a agência que some ao salvar."); await fechar(); }, "conta-bots"],
    // De qual conta é o uso, e a troca rápida: no cartão da aba e no anel do rodapé.
    ["uso-contas", async () => aba("^Claude")],
    ["uso-contas-historico", async () => { await aba("^Claude"); await clicar(".usage-actions button", "^Mostrar histórico$"); }],
    ["uso-contas-anel", async () => clicar(".usage-ring", "^Uso do Claude$")],
    ["contas-claude", ajustes("Contas do Claude")],
    ["contas-claude-uma", ajustes("Contas do Claude"), "uma-conta"],
    ["contas-claude-chave", ajustes("Contas do Claude"), "chave-por-cima"],
    // O contas.json não abre: a seção diz o que houve e onde olhar, em vez de ficar vazia.
    ["contas-claude-ilegivel", ajustes("Contas do Claude"), "contas-ilegiveis"],
    // O login não termina sozinho: fica mostrando o endereço, o código e o cancelar.
    ["contas-claude-entrando", async () => {
      await ajustes("Contas do Claude")();
      await clicar(".config-acoes button", "^Adicionar conta$");
    }],
    // O que o cartão do login responde ("Endereço copiado", ou a falha) sai junto dele.
    ["contas-claude-copiado", async () => {
      await ajustes("Contas do Claude")();
      await clicar(".config-acoes button", "^Adicionar conta$");
      await sleep(400);
      await clicar(".contas-login button", "^Copiar endereço$");
      await sleep(200);
      await rodar(`(() => { const e = document.querySelector(".config.divide-tela"); if (e) e.scrollTop = e.scrollHeight; return document.body.innerText.includes("Endereço copiado"); })()`);
      await sleep(200);
    }],
    // Cancelar não acaba na hora: enquanto o Claude Code sai da conta, a tela fica em
    // "Cancelando…" e "Adicionar conta" não aceita clique.
    ["contas-claude-cancelando", async () => {
      await ajustes("Contas do Claude")();
      await clicar(".config-acoes button", "^Adicionar conta$");
      await sleep(400);
      await clicar(".contas-login button", "^Cancelar$");
      await sleep(300);
    }],
    ["temas", ajustes("Temas")],
    // Troca de tema com o app aberto, sem recarregar: o contorno das peças tem de acompanhar.
    // Com TEMA=claro a foto sai indo do tema claro do usuário para o preto e branco escuro.
    ["temas-trocado-ao-vivo", async () => {
      await ajustes("Temas")();
      await clicar(".theme-card .ui-item-principal", "Preto e BrancoPronto");
      await esc();
      await aba("^Bots");
    }, "bots-duvida"],
    ["layout", ajustes("Layout")],
    ["vigia", ajustes("Vigia")],
    ["skills", ajustes("Skills")],
    ["skills-lista-larga", async () => { await ajustes("Skills")(); await clicar(".skills-lista button", "^revisar"); await arrastarAlca(".skills > .ui-divisoria", 0, janela - 420); }, "", "", "1440x900"],
    ["exportar", ajustes("Exportar")],
    ["atalhos", ajustes("Atalhos")],
    ["coluna-esquerda-maxima", async () => { await abrirGit(); await arrastar(0, janela - 5); }],
    ["coluna-direita-maxima", async () => { await abrirGit(); await clicar("button", "^Abrir barra da direita$"); await arrastar(1, 5); }],
    // Sem clicar em nada: é a tela com que o IGNIS abre.
    ["inicial", async () => {}],
    ["git-sem-git", async () => abrirGit(), "sem-git"],
    // Sem pasta e com os Bots fora do menu principal: a tela de boas-vindas, com o botão de abrir e o menu dele.
    ["boas-vindas", async () => {}, "vazio,bots-no-lado"],
    ["boas-vindas-abrir", async () => clicar(".welcome button", "^Abrir pasta ou arquivo$"), "vazio,bots-no-lado"],
    // ---- Sem pasta aberta, a tela é a dos bots (_equipe/design/4b-bots-sem-pasta.md) ----
    // Primeiro uso: ninguém escolheu conta e só existe a Ignis.
    ["sem-pasta-primeiro-uso", async () => {}, "vazio,primeiro-uso"],
    // O formulário da conta, em "Criar conta", com os erros de campo vazio.
    ["sem-pasta-formulario-conta", async () => {
      await clicar(".bots-vazio button", "^Entrar ou criar conta$");
      await aba("^Criar conta$");
      await clicar(".conta-acoes button", "^Criar conta$");
    }, "vazio,primeiro-uso"],
    // Já entrou numa conta, com e-mail comprido.
    ["sem-pasta-conta-entrada", async () => {}, "vazio,com-conta"],
    // Escolheu seguir sem conta: fica o link para entrar depois.
    ["sem-pasta-usar-sem-conta", async () => clicar(".bots-vazio button", "^Usar sem conta$"), "vazio,primeiro-uso"],
    // O menu do botão de abrir, chamado pelo teclado: o foco tem de entrar no menu.
    ["sem-pasta-menu-abrir", async () => {
      // Sem o texto da tecla, o Chrome não aciona o botão com o Enter e o menu não sai na foto.
      if (!(await focar(".bots-abrir-pasta button", "^Abrir pasta ou arquivo$"))) return;
      await enviar("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
      await enviar("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
      await sleep(350);
    }, "vazio"],
    // Lista rolada até o fim: o botão de abrir continua preso no alto.
    ["sem-pasta-muitos-bots", async () => rodar(`document.querySelector(".bots-lista").scrollTo(0, 9999)`), "vazio,muitos-bots"],
    // A Ignis sem pasta: aviso acima do campo, com texto escrito e imagens anexadas.
    ["sem-pasta-ignis-aviso", async () => {
      await abrirBot("^Ignis");
      await escrever("Resuma o que mudou hoje.");
      await anexarImagens();
    }, "vazio"],
    // Um bot de nome comprido sem pasta: os dois botões do aviso.
    ["sem-pasta-bot-aviso", async () => abrirBot("^Revisor"), "vazio,bot-sem-pasta"],
    // Bot com pasta própria: sem aviso, enviando como sempre.
    ["sem-pasta-bot-com-pasta", async () => {
      await abrirBot("CTO");
      await mandar("Confira o relatório de atendimentos.");
    }, "vazio"],
    // Em Configurar, "Fazer agora" fica desativado enquanto não houver pasta.
    ["sem-pasta-configurar", async () => {
      await abrirBot("^Resumo do dia");
      await aba("^Configurar");
      await rolarAte(".bots-corpo button", "^Fazer agora$");
      await sobre(".bots-corpo button", "^Fazer agora$");
    }, "vazio,bot-sem-pasta"],
    // A fila antiga espera a pasta, em vez de virar erro.
    ["sem-pasta-fila", async () => abrirBot("^Revisor"), "vazio,bot-sem-pasta,fila"],
    // Configurações abre como aba no meio, e o "Voltar" leva de volta aos bots.
    ["sem-pasta-configuracoes", async () => clicar("button", "^Configurações$"), "vazio"],
    ["sem-pasta-menu-ao-lado", async () => menuNoLado(), "vazio"],
    // Antes e depois de abrir a pasta pelo aviso, com o mesmo texto no campo.
    ["sem-pasta-antes-de-abrir", async () => {
      await abrirBot("^Ignis");
      await escrever("Corrija a agência que some ao salvar.");
    }, "vazio"],
    ["sem-pasta-depois-de-abrir", async () => {
      await abrirBot("^Ignis");
      await escrever("Corrija a agência que some ao salvar.");
      await clicar(".bot-inativo button", "^Abrir pasta…$");
    }, "vazio"],
    // Na janela só dos bots não há o que abrir pasta: o aviso explica onde fazer isso.
    ["bots-janela-sem-pasta-aviso", async () => abrirBot("^Revisor"), "vazio,bot-sem-pasta", "bots"],
    ["janela-editor", async () => {}, "", "tela-editor"],
    ["janela-git", async () => {}, "", "tela-graph"],
    ["janela-kanban", async () => {}, "", "tela-kanban"],
    ["janela-anotacoes", async () => {}, "", "tela-notas"],
    ["janela-quadros", async () => { await sleep(1500); await clicar(".q-alto .ui-botao", "^Todas"); await clicar(".q-lista button", "^Pegar o próximo"); await clicar("button", "^Mostrar tudo"); }, "", "tela-quadros"],
    ["menu-do-item", async () => {
      // O menu da barra é um só para todos os itens: errando o item, ele abre do mesmo jeito, só que sem as
      // opções dele, e a foto parece certa. Então achar o item pelo rótulo e, depois, conferir que o menu que
      // abriu é mesmo o dele — só o do item traz "Remover <nome>".
      const achou = await ate(`(() => {
        const e = document.querySelector('.menu-principal [aria-label="Kanban"]');
        if (!e) return false;
        const r = e.getBoundingClientRect();
        e.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 10, clientY: r.bottom }));
        return true;
      })()`);
      if (!achou) return erros.push("menu-do-item: não achei o item Kanban na barra");
      await sleep(300);
      const opcoes = await rodar(`(() => { const m = document.querySelector('[role=menu]'); return m && [...m.querySelectorAll('[role^="menuitem"]')].map((o) => o.textContent.trim()); })()`);
      if (!opcoes) erros.push("menu-do-item: nenhum menu abriu");
      else if (!opcoes.some((t) => t.startsWith("Remover Kanban"))) erros.push(`menu-do-item: abriu um menu que não é o do item (${opcoes.join(" | ")})`);
    }],
    ["barras-recolhidas", async () => {
      await aba("^Kanban");
      await clicar("button", "^Minimizar barra da esquerda$");
    }],
  ].filter(([nome]) => SO.split(",").some((parte) => nome.includes(parte)));

  // O preview pode ter caído depois que o Chrome subiu (a outra cópia pegou a porta no meio). Conferir de novo
  // aqui: a primeira foto só sai com a certeza de que o app da porta é este.
  if (previewCaiu) throw new Error(`O vite preview caiu (porta ${PORTA_APP}). Rode com PORTA=<outra>.`);

  mkdirSync(SAIDA, { recursive: true });
  const relatorio = [];
  for (const [largura, altura] of TAMANHOS) {
    await enviar("Emulation.setDeviceMetricsOverride", { width: largura, height: altura, deviceScaleFactor: 1, mobile: false });
    janela = largura;
    for (const [nome, abrir, cenario, qual, so, tema] of telas) {
      // Há tela que só existe num tamanho de janela (o "+N" aparece quando a barra enche).
      if (so && !so.split(" ").includes(`${largura}x${altura}`)) continue;
      erros.length = 0;
      notas.length = 0;
      await enviar("Page.navigate", { url: `http://127.0.0.1:${PORTA_APP}/?${new URLSearchParams({ ...(cenario && { cenario }), ...(qual && { janela: qual }), ...((tema || TEMA) && { tema: tema || TEMA }), ...(PECA && { peca: PECA }) })}` });
      await sleep(900);
      await abrir();
      await sleep(500);
      await esperarAsPecas();
      if (MEDIR) {
        const medida = await medirPecas(MEDIR);
        relatorio.push(`\n## medida ${nome} ${largura}x${altura}`, medida);
        console.log(`MEDIDA ${nome} ${largura}x${altura}: ${medida}`);
      }
      if (PARADA) {
        const parada = await medirParada();
        relatorio.push(`\n## parada ${nome} ${largura}x${altura}`, parada);
        console.log(`PARADA ${nome} ${largura}x${altura}: ${parada}`);
      }
      if (AMOSTRA) await amostraDasPecas();
      if (VAIVEM) await vaivemDasFolhas();
      if (QUADROS) {
        // Vídeo curto: uma rajada de fotos para mostrar a flutuação das peças. O ritmo real sai do relógio,
        // porque cada foto pelo CDP leva o tempo que leva.
        const pasta = join(SAIDA, `${nome}-${largura}x${altura}-quadros`);
        mkdirSync(pasta, { recursive: true });
        const comeco = Date.now();
        for (let i = 0; i < QUADROS; i++) {
          const q = await enviar("Page.captureScreenshot", { format: "png" });
          writeFileSync(join(pasta, `${String(i).padStart(4, "0")}.png`), Buffer.from(q.result.data, "base64"));
        }
        const fps = (QUADROS / ((Date.now() - comeco) / 1000)).toFixed(2);
        writeFileSync(join(pasta, "ritmo.txt"), `${fps}\n`);
        console.log(`${QUADROS} quadros de ${nome} ${largura}x${altura} a ${fps} por segundo em ${pasta}`);
      }
      const foto = await enviar("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(SAIDA, `${nome}-${largura}x${altura}.png`), Buffer.from(foto.result.data, "base64"));
      // O mostruário sai antes da varredura: ele cobre a tela, e os achados sairiam sem sentido.
      if (AMOSTRA) await rodar(`document.getElementById("amostra-das-pecas")?.remove()`);
      if (VAIVEM) await rodar(`clearInterval(window.__vaivem); document.getElementById("vaivem-das-folhas")?.remove()`);
      const achados = await rodar(`(${varrer})()`);
      relatorio.push(`\n## ${nome} ${largura}x${altura}`, ...achados, ...notas.map((n) => `nota  ${n}`), ...erros.map((e) => `ERRO  ${e}`));
      await esc();
    }
  }
  writeFileSync(join(SAIDA, "varredura.txt"), relatorio.join("\n") + "\n");
  console.log(relatorio.join("\n"));
  console.log(`\nCapturas e varredura.txt em ${SAIDA}`);
  ws.close();
} finally {
  encerrar();
}
