#!/usr/bin/env node
// Gera dados de exemplo no formato do Icarus 0.7.0, para testar a migração para o IGNIS.
// Tudo aqui é inventado. Formatos e origem de cada um: formatos-0.7.0.md (ao lado).
//
//   node gerar-dados.mjs [<home>]        gera em <home> (vazia ou inexistente); sem argumento, numa temporária
//   node gerar-dados.mjs --conferir <home>   compara a pasta antiga com o MANIFESTO.txt
//
// Sem dependências. Não usa rede nem o cofre do sistema.

import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PASTA_ANTIGA = ".config/minicode";
const MANIFESTO = "MANIFESTO.txt";

class Recusa extends Error {}

// ---------- Trava: nunca escrever nos dados de verdade ----------

/** A home do cadastro do sistema: a variável HOME pode ter sido trocada. */
const HOME_REAL = os.userInfo().homedir;

const existe = (p) => {
  try {
    return fs.lstatSync(p);
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
};

/** Caminho real, mesmo que o fim dele ainda não exista. Um link quebrado no meio é recusado. */
function resolver(p) {
  let atual = path.resolve(p);
  const resto = [];
  while (!existe(atual)) {
    resto.unshift(path.basename(atual));
    atual = path.dirname(atual);
  }
  let real;
  try {
    real = fs.realpathSync.native(atual);
  } catch {
    throw new Recusa(`${atual} é um link que não leva a lugar nenhum`);
  }
  return path.join(real, ...resto);
}

const identidade = (p) => {
  try {
    const s = fs.statSync(p, { bigint: true });
    return `${s.dev}:${s.ino}`;
  } catch {
    return null;
  }
};

/**
 * `alvo` é `base` ou está dentro dela? Compara o texto sem diferenciar maiúsculas (o disco do Mac não diferencia)
 * e também dispositivo e inode de cada pasta acima, que pega outros nomes para o mesmo lugar.
 */
function dentro(alvo, base) {
  const limpo = (p) => p.normalize("NFC").toLowerCase();
  const rel = path.relative(limpo(base), limpo(alvo));
  if (rel === "" || (!rel.startsWith(`..${path.sep}`) && rel !== ".." && !path.isAbsolute(rel))) return true;
  const id = identidade(base);
  if (!id) return false;
  for (let p = alvo; ; p = path.dirname(p)) {
    if (identidade(p) === id) return true;
    if (p === path.dirname(p)) return false;
  }
}

function alvoSeguro(pedido) {
  const alvo = resolver(pedido);
  const home = resolver(HOME_REAL);
  const mesmo = identidade(alvo);
  if (alvo.toLowerCase() === home.toLowerCase() || (mesmo && mesmo === identidade(home))) {
    throw new Recusa(`${pedido} é a sua pasta pessoal de verdade`);
  }
  for (const nome of [".config", ".claude", "Library"]) {
    const base = path.join(HOME_REAL, nome);
    if (dentro(alvo, base) || dentro(alvo, resolver(base))) throw new Recusa(`${pedido} fica dentro de ${base}`);
  }
  return alvo;
}

function prepararAlvo(pedido) {
  if (pedido === undefined) {
    alvoSeguro(path.join(os.tmpdir(), "ignis-qa-home-x"));
    return alvoSeguro(fs.mkdtempSync(path.join(os.tmpdir(), "ignis-qa-home-")));
  }
  const alvo = alvoSeguro(pedido);
  const s = existe(alvo);
  if (s && (!s.isDirectory() || fs.readdirSync(alvo).length > 0)) throw new Recusa(`${alvo} não é uma pasta vazia`);
  fs.mkdirSync(alvo, { recursive: true });
  return alvoSeguro(alvo);
}

// ---------- Manifesto ----------

/** A migração deve copiar? Só faz sentido dentro da pasta antiga. */
function migra(rel) {
  if (!rel.startsWith(`${PASTA_ANTIGA}/`)) return "fora";
  const dentroDela = rel.slice(PASTA_ANTIGA.length + 1);
  const nome = path.posix.basename(dentroDela);
  const primeiro = dentroDela.split("/")[0];
  if (nome.startsWith("Singleton") || primeiro === "plugin" || primeiro === "claude-settings.json" || primeiro.startsWith("statusline.")) return "nao";
  // contexto/ o app apaga ao abrir; navegador.json e mcp.json ele regrava (com caminho absoluto) a cada execução.
  if (primeiro === "contexto" || nome === "navegador.json" || nome === "mcp.json") return "indiferente";
  return "sim";
}

const sha256 = (arquivo) => createHash("sha256").update(fs.readFileSync(arquivo)).digest("hex");

/** Tudo abaixo de `raiz`, sem seguir links: caminho relativo -> { tipo, valor }. */
function varrer(home, relRaiz = "") {
  const itens = new Map();
  const andar = (rel) => {
    for (const nome of fs.readdirSync(path.join(home, rel)).sort()) {
      const r = rel ? `${rel}/${nome}` : nome;
      if (r === MANIFESTO) continue;
      const abs = path.join(home, r);
      const s = fs.lstatSync(abs);
      if (s.isSymbolicLink()) itens.set(r, { tipo: "link", valor: fs.readlinkSync(abs) });
      else if (s.isDirectory()) {
        itens.set(r, { tipo: "pasta", valor: "-" });
        andar(r);
      } else if (s.isFile()) itens.set(r, { tipo: "arquivo", valor: sha256(abs) });
      else itens.set(r, { tipo: "outro", valor: "-" });
    }
  };
  const inicio = existe(path.join(home, relRaiz));
  if (inicio?.isDirectory()) andar(relRaiz);
  return itens;
}

function escreverManifesto(home) {
  const linhas = [
    "# MANIFESTO dos dados de exemplo do Icarus 0.7.0",
    "# Colunas separadas por TAB: tipo, migra, sha256 (ou alvo do link), caminho relativo a esta pasta.",
    "# migra: sim = a migração copia | nao = não pode ir para a pasta nova | indiferente = temporário ou regravado | fora = não é da pasta antiga",
  ];
  for (const [rel, { tipo, valor }] of varrer(home)) linhas.push([tipo, migra(rel), valor, rel].join("\t"));
  fs.writeFileSync(path.join(home, MANIFESTO), `${linhas.join("\n")}\n`, { flag: "wx" });
}

function conferir(pedido) {
  const home = alvoSeguro(pedido);
  const esperado = new Map();
  for (const linha of fs.readFileSync(path.join(home, MANIFESTO), "utf8").split("\n")) {
    if (!linha || linha.startsWith("#")) continue;
    const [tipo, , valor, rel] = linha.split("\t");
    esperado.set(rel, { tipo, valor });
  }
  const atual = varrer(home);
  const antiga = (rel) => rel === ".config" || rel === PASTA_ANTIGA || rel.startsWith(`${PASTA_ANTIGA}/`);
  const diferencas = { antiga: [], fora: [] };
  for (const [rel, antes] of esperado) {
    const agora = atual.get(rel);
    const onde = antiga(rel) ? diferencas.antiga : diferencas.fora;
    if (!agora) onde.push(`SUMIU    ${rel}`);
    else if (agora.tipo !== antes.tipo || agora.valor !== antes.valor) onde.push(`MUDOU    ${rel}`);
  }
  for (const rel of atual.keys()) if (!esperado.has(rel) && rel.startsWith(`${PASTA_ANTIGA}/`)) diferencas.antiga.push(`NOVO     ${rel}`);

  const total = [...esperado.keys()].filter(antiga).length;
  if (diferencas.antiga.length) console.log(`Pasta antiga ALTERADA (${diferencas.antiga.length}):\n  ${diferencas.antiga.join("\n  ")}`);
  else console.log(`Pasta antiga intacta: ${total} itens conferidos.`);
  if (diferencas.fora.length) console.log(`Fora da pasta antiga (só informativo):\n  ${diferencas.fora.join("\n  ")}`);
  process.exitCode = diferencas.antiga.length ? 1 : 0;
}

// ---------- Dados inventados ----------

const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;
const AGORA = Math.floor(Date.now() / MIN) * MIN;

const id = (atras, sufixo) => `${(AGORA - atras).toString(36)}${sufixo}`;
const dia = (atras) => {
  const d = new Date(AGORA - atras * DIA);
  const dois = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
};
const bonito = (v) => JSON.stringify(v, null, 2);

const CONTA = { id: "contaFicticia0000000000000001", email: "pessoa@example.com" };
const OUTRA_CONTA = { id: "contaFicticia0000000000000002", email: "outra.pessoa@example.com" };
/** Nenhum computador de verdade tem este nome: o bot com horário nunca dispara sozinho no teste. */
const COMPUTADOR = "Computador de Exemplo";

const CHAVES_DE_COR = [
  "bg0", "bg1", "bg2", "bg3", "border", "selection", "textStrong", "text", "text2", "textMuted", "accent",
  "success", "warning", "error", "info", "keyword", "string", "number", "function", "type", "comment", "termBg", "termFg",
  ...Array.from({ length: 16 }, (_, i) => `ansi${i}`),
  ...Array.from({ length: 6 }, (_, i) => `lane${i}`),
];
const FUNDOS = { bg0: "#101418", bg1: "#141a20", bg2: "#1b232b", bg3: "#232d37", border: "#33414f", selection: "#2d4a63", termBg: "#101418", ansi0: "#232d37" };
const FRENTES = ["#f4f7fa", "#d6dee6", "#aebac6", "#8fd6a5", "#e8cd8c", "#ff8a80", "#86c5ea", "#c3b1ec"];
const CORES_DO_TEMA = Object.fromEntries(CHAVES_DE_COR.map((k, i) => [k, FUNDOS[k] ?? FRENTES[i % FRENTES.length]]));

const TEMA_PROPRIO = { id: "custom-exemplo-1a2b", name: "Maré de Exemplo", builtin: false, colors: CORES_DO_TEMA };

const preferenciasDe = (mudancas = {}) => ({
  menu: "lado", editorFonte: 15, editorQuebra: true, editorSugestoes: false, editorSalvarSozinho: true, editorVerificar: false,
  termFonte: 14, termPiscar: false, termLinhas: 20000, compactar: true, compactarEm: 60, ...mudancas,
});
const ITENS = ["editor", "terminals", "graph", "kanban", "notas", "bots", "arquivos", "pasta", "git", "claude"];
const BARRAS = {
  itens: { principal: ["terminals", "editor", "kanban", "notas", "bots"], esquerda: ["arquivos", "pasta", "graph"], direita: ["claude", "git"] },
  aberta: { esquerda: "arquivos", direita: "claude" },
  conhecidos: ITENS,
};

/** Preferências como prefsDaqui() as entrega: o que vai em preferencias-guardadas.json e na sincronia. */
const prefsGuardadas = (temas, preferencias, barras) => {
  const { aberta: _, ...semAberta } = barras;
  return { tema: JSON.stringify(temas), preferencias: JSON.stringify(preferencias), barras: JSON.stringify(semAberta) };
};

function arquivoDoBot(campos, funcao) {
  const todos = {
    versao: 2, nome: "", modelo: "claude-sonnet-5-6", esforco: "high", pasta: "", origem: "", acesso: "tudo", skills: "", gatilho: "manual",
    hora: "08:00", cada: 4, computador: "", papel: "", grupo: "", fixado: "nao", coordena: "nao", forma: "nuvem", cor: 0, navegador: "sim", retomar: "nao",
    ...campos,
  };
  const topo = Object.entries(todos).map(([k, v]) => `${k}: ${v}`.trimEnd());
  return `---\n${topo.join("\n")}\n---\n\n${funcao}\n`;
}

/** As mesmas permissões de bot.rs. */
function permissoes(acesso) {
  if (acesso === "tudo") {
    return {
      permissions: {
        defaultMode: "auto",
        allow: ["mcp__navegador__browser_snapshot", "mcp__navegador__browser_take_screenshot", "mcp__navegador__browser_wait_for", "mcp__navegador__browser_mouse_move_xy", "mcp__navegador__browser_console_messages"],
        deny: ["Bash(git push --force*)", "Bash(git push -f*)", "Bash(git push * --force*)", "Bash(git push * -f*)"],
      },
    };
  }
  const allow = acesso === "comandos"
    ? ["Read", "Glob", "Grep", "Bash"]
    : ["Read", "Glob", "Grep", "Bash(git log:*)", "Bash(git show:*)", "Bash(git diff:*)", "Bash(git status:*)", "Bash(git blame:*)"];
  return {
    permissions: {
      defaultMode: acesso === "leitura" ? "dontAsk" : "acceptEdits",
      allow,
      deny: ["mcp__*", "Bash(git commit:*)", "Bash(git push:*)", "Bash(gh:*)", "Bash(az:*)", "Bash(git * --output*)", "Bash(git * --ext-diff*)"],
    },
  };
}

function gerar(home) {
  const dados = path.join(home, PASTA_ANTIGA);
  const abs = (rel) => path.join(home, rel);
  const pastaDe = (rel) => fs.mkdirSync(path.dirname(abs(rel)), { recursive: true });
  const poe = (rel, conteudo, { modo, quando } = {}) => {
    pastaDe(rel);
    fs.writeFileSync(abs(rel), conteudo, { flag: "wx" });
    if (modo) fs.chmodSync(abs(rel), modo);
    if (quando) fs.utimesSync(abs(rel), new Date(quando), new Date(quando));
  };
  const dado = (rel, conteudo, opcoes) => poe(`${PASTA_ANTIGA}/${rel}`, conteudo, opcoes);
  const link = (rel, alvo) => {
    const completo = `${PASTA_ANTIGA}/${rel}`;
    pastaDe(completo);
    fs.symlinkSync(alvo, abs(completo));
  };

  // ----- Projetos com .icarus e um repositório Git mínimo -----

  const projetoLoja = abs("projetos/loja-exemplo");
  const projetoApi = abs("projetos/api-exemplo");
  const repoMinimo = (rel) => {
    poe(`${rel}/.git/HEAD`, "ref: refs/heads/main\n");
    poe(`${rel}/.git/config`, "[core]\n\trepositoryformatversion = 0\n\tbare = false\n");
    for (const d of ["objects", "refs/heads"]) fs.mkdirSync(abs(`${rel}/.git/${d}`), { recursive: true });
  };
  repoMinimo("projetos/loja-exemplo/web");
  repoMinimo("projetos/loja-exemplo/servidor");
  repoMinimo("projetos/api-exemplo");
  poe("projetos/loja-exemplo/web/package.json", `${bonito({ name: "loja-web-exemplo", private: true, scripts: { dev: "vite" } })}\n`);

  const cartao = (idDoCartao, title, mudancas = {}) => ({
    id: idDoCartao, title, description: "", kind: "feature", branch: "", column: "todo", archived: false, project: "", ...mudancas,
  });
  const quadro = (cards) => `${bonito({ version: 1, cards })}\n`;
  const daily = (data, ontem, hoje, impedimentos = "") =>
    `${[`# Daily ${data}`, "## Ontem", ontem, "## Hoje", hoje, "## Impedimentos", impedimentos].filter(Boolean).join("\n\n")}\n`;

  // loja-exemplo ainda não foi trazido (não está em importados.txt); api-exemplo já foi.
  poe("projetos/loja-exemplo/.icarus/kanban.json", quadro([cartao("antigo-loja-1", "Cartão guardado dentro do projeto (ainda não importado)")]));
  poe(`projetos/loja-exemplo/.icarus/daily/${dia(40)}.md`, daily(dia(40), "- Montei o esqueleto da loja", "- Tela de produto"));
  poe("projetos/api-exemplo/.icarus/kanban.json", quadro([cartao("antigo-api-1", "Cartão antigo já importado", { column: "done", project: "api-exemplo" })]));
  poe(`projetos/api-exemplo/.icarus/daily/${dia(60)}.md`, daily(dia(60), "- Primeiro endpoint", "- Autenticação"));

  // ----- Kanban, daily, anotações, skills, tipos de projeto -----

  const cartoes = [
    cartao(id(9 * DIA, "k1aaa"), "Tela de pagamento", { description: "Fluxo com cartão e boleto.\nUsar só dados de teste.", branch: "feat/pagamento", column: "doing", project: "loja-exemplo" }),
    cartao(id(8 * DIA, "k2bbb"), "Total errado com cupom", { kind: "bug", column: "todo", project: "loja-exemplo" }),
    cartao(id(7 * DIA, "k3ccc"), "Separar o serviço de estoque", { kind: "refactor", column: "review", branch: "refactor/estoque", project: "api-exemplo" }),
    cartao(id(6 * DIA, "k4ddd"), "Escrever o guia de instalação", { kind: "docs", column: "done" }),
    cartao(id(20 * DIA, "k5eee"), "Ideia descartada: tema sazonal", { column: "done", archived: true }),
  ];
  dado("kanban.json", quadro(cartoes));

  dado(`daily/${dia(2)}.md`, daily(dia(2), "- Revisão do carrinho", "- Cupom de desconto"));
  dado(`daily/${dia(1)}.md`, daily(dia(1), "- Cupom de desconto\n- Ajuste de ícones", "- Tela de pagamento", "- Falta a chave de teste do provedor"));
  dado(`daily/${dia(0)}.md`, `# Daily ${dia(0)}\n\nTexto antes das seções, que não pode se perder.\n\n## Ontem\n\n- Tela de pagamento\n\n## Hoje\n\n- Testar a migração\n\n## Impedimentos\n`);

  const nota = (rel, texto, atras) => dado(rel, texto, { quando: AGORA - atras });
  const notaA = id(5 * DIA, "n1abc");
  const notaB = id(3 * DIA, "n2def");
  const notaC = id(30 * DIA, "n3ghi");
  nota(`notas/${notaA}.md`, "# Ideias para a loja\n\n- Busca com sugestão\n- Lista de desejos\n", 3 * HORA);
  nota(`notas/${notaB}.md`, "Lembretes da reunião\n\nFalar com pessoa@example.com sobre o prazo. Acentos: ação, coração, ü.\n", 2 * DIA);
  nota(`notas/arquivadas/${notaC}.md`, "# Rascunho antigo\n\nNão é mais necessário, mas deve continuar arquivado.\n", 25 * DIA);

  const skillRevisao = "---\nname: revisar-pr\ndescription: Revisa um PR procurando erros antes de aprovar\n---\n\n1. Leia o diff inteiro.\n2. Liste só o que quebra.\n";
  dado("skills/revisar-pr.md", skillRevisao);
  dado("skills/Padrão de commit.md", "---\nname: padrao-de-commit\ndescription: Como escrever a mensagem de commit\n---\n\nUma linha no imperativo, em português.\n");
  // Igual à que já está no ~/.claude/skills de mentira: o app não repete essa no plugin.
  poe(".claude/skills/revisar-pr/SKILL.md", skillRevisao);

  dado("perfis.json", `${bonito([
    { id: "go", nome: "Go (exemplo)", marcadores: ["go.mod"], ignorar: ["vendor"], extensoes: ["go"], declara: ["func", "type"], comandos: [{ nome: "Testar", comando: "go test ./..." }] },
    { id: "node", nome: "Node do time", marcadores: ["package.json"], scripts: true },
  ])}\n`);

  dado("importados.txt", `${projetoApi}\n`);

  // ----- Bots (da conta em uso) -----

  const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const bot = (raiz, idDoBot, campos, funcao, { memoria, historico, estado, sistema = true } = {}) => {
    const rel = `${raiz}bots/${idDoBot}`;
    const texto = arquivoDoBot(campos, funcao);
    dado(`${rel}/bot.md`, texto);
    if (memoria) dado(`${rel}/memoria.md`, memoria);
    if (historico) dado(`${rel}/historico.json`, JSON.stringify(historico));
    if (estado) dado(`${rel}/estado.json`, JSON.stringify(estado));
    if (sistema) {
      dado(`${rel}/sistema.md`, `Você é o bot "${campos.nome}", criado pelo usuário no Icarus.\n\n# Função\n\n${funcao}\n\n# Memória das execuções anteriores\n\n${memoria?.trim() || "(vazia)"}`);
      dado(`${rel}/permissoes.json`, JSON.stringify(permissoes(campos.acesso ?? "tudo")));
    }
  };
  const daLoja = { pasta: projetoLoja, origem: "loja-exemplo" };

  const revisora = id(15 * DIA, "b1rev");
  const desenvolvedor = id(14 * DIA, "b2dev");
  const relator = id(10 * DIA, "b3rel");

  bot("", revisora, { nome: "Revisora de PRs", ...daLoja, acesso: "leitura", skills: "revisar-pr", papel: "Revisora", grupo: "Loja", forma: "pentagono", cor: 2, navegador: "nao" }, "Revise o que mudou e diga o que quebra.", {
      memoria: `- ${dia(3)}: os testes ficam em web/tests\n- ${dia(1)}: o time prefere PRs pequenos\n`,
      historico: [
        { em: AGORA - DIA, ms: 42_000, gatilho: "manual", ok: true, texto: "Encontrei um erro no cálculo do cupom.", pedido: "Revise o carrinho" },
        { em: AGORA - 3 * DIA, ms: 18_500, gatilho: "manual", ok: false, texto: "Parado por você", nova: true },
      ],
      estado: { sessao: uuid(1), pastaDaSessao: projetoLoja, novos: 1 },
  });
  bot("", desenvolvedor, { nome: "Desenvolvedor", ...daLoja, modelo: "claude-opus-5-6", esforco: "xhigh", acesso: "tudo", papel: "Desenvolvedor", grupo: "Loja", fixado: "sim", coordena: "sim", forma: "nuvem", cor: 4 }, "Faça as tarefas da loja. Peça revisão quando terminar.\n\nSegundo parágrafo da função, com acento: não esqueça.", {
      memoria: `- ${dia(5)}: rodar com npm run dev\n- ${dia(2)}: a chave de teste é TOKEN-FALSO-NAO-E-SEGREDO-0000\n`,
      historico: [
        {
          em: AGORA - 5 * HORA, ms: 310_000, gatilho: "manual", ok: true, texto: "Tela de pagamento pronta para revisão.", pedido: "Faça a tela de pagamento", nova: true,
          passos: [{ quem: "Revisora de PRs", texto: "Revisar a tela de pagamento", ok: true }],
          negados: ["Bash: git push --force"],
        },
      ],
      estado: { sessao: uuid(2), pastaDaSessao: projetoLoja, novos: 0 },
  });
  bot("", relator, { nome: "Relatório diário", ...daLoja, acesso: "comandos", gatilho: "todo-dia", hora: "09:30", computador: COMPUTADOR, papel: "Relator", forma: "quadrado-grafite", cor: 1, navegador: "nao", retomar: "sim" }, "Resuma os commits do dia.", {
      memoria: "- Resumo curto, em tópicos\n",
      historico: [{ em: AGORA - 26 * HORA, ms: 9_000, gatilho: "horário", ok: true, texto: "Sem commits novos.", nova: true }],
      estado: { ultimo: AGORA - 26 * HORA },
  });

  // Perfil do navegador de um bot, com as travas do Chrome como links quebrados.
  const perfil = (rel, computador, pid) => {
    dado(`${rel}/navegador/Local State`, JSON.stringify({ exemplo: "dados inventados", profile: { last_used: "Default" } }));
    dado(`${rel}/navegador/Default/Preferences`, JSON.stringify({ exemplo: "dados inventados", homepage: "https://example.com" }));
    dado(`${rel}/navegador/Default/Cookies`, Buffer.concat([Buffer.from("SQLite format 3\0"), Buffer.from("COOKIE-FALSO-DE-EXEMPLO"), Buffer.alloc(64, 0xff)]));
    dado(`${rel}/navegador/Default/Local Storage/leveldb/000003.log`, Buffer.from([0, 1, 2, 3, 250, 251, 252, 253]));
    link(`${rel}/navegador/SingletonLock`, `${computador}-${pid}`);
    link(`${rel}/navegador/SingletonCookie`, "1234567890123456789");
    link(`${rel}/navegador/SingletonSocket`, path.join(home, "nao-existe", "org.chromium.Chromium.falso", "SingletonSocket"));
  };
  perfil(`bots/${desenvolvedor}`, "Computador-de-Exemplo", 99999);
  // Porta 1: nada escuta nela, então o app não se liga a um Chrome de verdade.
  dado(`bots/${desenvolvedor}/navegador/DevToolsActivePort`, "1\n/devtools/browser/00000000-0000-4000-8000-000000000000");
  dado(`bots/${desenvolvedor}/navegador-arquivos/pagina.png`, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
  const navegadorJson = path.join(dados, "bots", desenvolvedor, "navegador.json");
  dado(`bots/${desenvolvedor}/navegador.json`, JSON.stringify({
    browser: {
      browserName: "chromium",
      userDataDir: path.join(dados, "bots", desenvolvedor, "navegador"),
      launchOptions: { executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: false, args: ["--remote-debugging-port=0", "--window-position=-3000,-3000", "--window-size=1280,860"] },
      contextOptions: { viewport: null },
    },
    capabilities: ["core", "vision", "pdf"],
    outputDir: path.join(dados, "bots", desenvolvedor, "navegador-arquivos"),
  }));
  dado(`bots/${desenvolvedor}/mcp.json`, JSON.stringify({ mcpServers: { navegador: { command: "/usr/local/bin/npx", args: ["-y", "@playwright/mcp@0.0.88", "--config", navegadorJson] } } }));

  // Travas do Git dos bots sem commit (bot.rs, write_locks). Não é um bot.
  for (const hook of ["pre-commit", "pre-push", "pre-merge-commit"]) {
    dado(`bots/travas.git/${hook}`, "#!/bin/sh\necho 'Bloqueado: um bot do Icarus nao faz commit nem push sozinho.' >&2\nexit 1\n", { modo: 0o755 });
  }

  // Um bot excluído: a pasta inteira muda de bots/ para bots-excluidos/.
  const excluido = id(40 * DIA, "b9exc");
  dado(`bots-excluidos/${excluido}/bot.md`, arquivoDoBot({ nome: "Bot que foi excluído", ...daLoja }, "Este bot foi excluído e pode ser restaurado."));
  dado(`bots-excluidos/${excluido}/memoria.md`, "- memória do bot excluído\n");
  perfil(`bots-excluidos/${excluido}`, "Computador-de-Exemplo", 99998);

  // ----- Conta, sincronia, cópias e dados guardados por conta -----

  dado("conta.json", JSON.stringify(CONTA));
  dado("nuvem.json", JSON.stringify({ apiKey: "CHAVE-FALSA-NAO-USAR-0000", projectId: "projeto-de-exemplo-inexistente" }));

  const temas = { active: TEMA_PROPRIO.id, custom: [TEMA_PROPRIO], padrao: 4 };
  const preferencias = preferenciasDe();
  const prefs = prefsGuardadas(temas, preferencias, BARRAS);

  /** A última versão comum com a nuvem: os mesmos nomes e conteúdos de dados::retrato. */
  const retrato = (raiz, prefsDaConta) => {
    const base = path.join(dados, raiz);
    const ler = (rel) => fs.readFileSync(path.join(base, rel), "utf8");
    const lista = (rel) => (existe(path.join(base, rel)) ? fs.readdirSync(path.join(base, rel)).sort() : []);
    const arquivos = {};
    for (const n of ["kanban.json", "perfis.json"]) if (existe(path.join(base, n))) arquivos[n] = ler(n);
    for (const d of ["daily", "notas", "skills"]) for (const n of lista(d)) if (n.endsWith(".md")) arquivos[`${d}/${n}`] = ler(`${d}/${n}`);
    const arquivadas = lista("notas/arquivadas");
    for (const n of arquivadas) arquivos[`notas/${n}`] = ler(`notas/arquivadas/${n}`);
    if (arquivadas.length) arquivos["notas/arquivadas.txt"] = arquivadas.map((n) => `${n.slice(0, -3)}\n`).join("");
    for (const b of lista("bots")) {
      if (!existe(path.join(base, "bots", b, "bot.md"))) continue;
      for (const f of ["bot.md", "memoria.md", "historico.json"]) {
        if (!existe(path.join(base, "bots", b, f))) continue;
        // Na nuvem o bot vai sem a pasta deste computador.
        arquivos[`bots/${b}/${f}`] = f === "bot.md" ? ler(`bots/${b}/${f}`).replace(/^pasta:.*$/m, "pasta:") : ler(`bots/${b}/${f}`);
      }
    }
    for (const [k, v] of Object.entries(prefsDaConta)) arquivos[`preferencias/${k}.json`] = v;
    return Object.fromEntries(Object.entries(arquivos).sort(([a], [b]) => (a < b ? -1 : 1)));
  };
  const comum = retrato("", prefs);
  dado(`sincronia/${CONTA.id}.json`, JSON.stringify(comum));
  dado(`copias/${dia(2)}.json`, bonito({ "kanban.json": quadro(cartoes.slice(0, 2)), [`notas/${notaA}.md`]: "# Ideias para a loja\n\n- Busca com sugestão\n" }));
  dado(`copias/${dia(1)}.json`, bonito(comum));
  // Preferências que ficaram de uma troca de conta anterior.
  dado(`contas/${CONTA.id}/preferencias-guardadas.json`, JSON.stringify(prefs));

  // O que foi feito sem conta.
  const sem = "contas/sem-conta/";
  dado(`${sem}kanban.json`, quadro([cartao(id(50 * DIA, "s1sem"), "Cartão feito sem conta")]));
  dado(`${sem}daily/${dia(30)}.md`, daily(dia(30), "- Usando sem conta", "- Continuar sem conta"));
  nota(`${sem}notas/${id(31 * DIA, "s2sem")}.md`, "Nota feita sem conta\n", 30 * DIA);
  nota(`${sem}notas/arquivadas/${id(32 * DIA, "s3sem")}.md`, "Nota arquivada sem conta\n", 31 * DIA);
  dado(`${sem}skills/skill sem conta.md`, "Skill criada antes de ter conta.\n");
  dado(`${sem}perfis.json`, `${bonito([{ id: "rust", nome: "Rust (sem conta)", marcadores: ["Cargo.toml"] }])}\n`);
  dado(`${sem}importados.txt`, `${projetoApi}\n`);
  const botSemConta = id(33 * DIA, "s4bot");
  bot(sem, botSemConta, { nome: "Ajudante sem conta", ...daLoja, acesso: "editar", forma: "quadrado-champanhe", cor: 3 }, "Ajude no que for pedido.", {
    memoria: "- criado sem conta\n",
    historico: [{ em: AGORA - 30 * DIA, ms: 5_000, gatilho: "manual", ok: true, texto: "Pronto.", pedido: "Olá", nova: true }],
    estado: { novos: 0 },
  });
  perfil(`${sem}bots/${botSemConta}`, "Computador-de-Exemplo", 99997);
  dado(`${sem}preferencias-guardadas.json`, JSON.stringify(prefsGuardadas({ active: "nord", custom: [], padrao: 4 }, preferenciasDe({ menu: "cima", editorFonte: 12 }), BARRAS)));

  // Uma segunda conta já usada neste computador.
  const outra = `contas/${OUTRA_CONTA.id}/`;
  dado(`${outra}kanban.json`, quadro([cartao(id(70 * DIA, "o1out"), "Cartão da outra conta", { column: "doing" })]));
  nota(`${outra}notas/${id(71 * DIA, "o2out")}.md`, "Nota da outra conta\n", 60 * DIA);
  const prefsOutra = prefsGuardadas({ active: "dracula", custom: [], padrao: 4 }, preferenciasDe({ compactar: false }), BARRAS);
  dado(`${outra}preferencias-guardadas.json`, JSON.stringify(prefsOutra));
  dado(`sincronia/${OUTRA_CONTA.id}.json`, JSON.stringify(retrato(outra, prefsOutra)));

  // ----- Uso do plano -----

  const amostras = [];
  for (let h = 7 * 24; h >= 1; h -= 3) {
    amostras.push({ five_hour: (h * 7) % 90, seven_day: Math.round(60 - h / 4), t: Math.floor((AGORA - h * HORA) / 1000) });
  }
  const ultima = amostras.at(-1);
  dado("claude-usage-history.jsonl", amostras.map((a) => `${JSON.stringify(a)}\n`).join(""));
  // A data do arquivo é a da última amostra: o app não acrescenta outra sozinho.
  dado("claude-usage.json", JSON.stringify({
    session_id: uuid(3),
    model: { id: "claude-sonnet-5-6", display_name: "Sonnet 5.6" },
    rate_limits: {
      five_hour: { used_percentage: ultima.five_hour, resets_at: Math.floor((AGORA + 2 * HORA) / 1000) },
      seven_day: { used_percentage: ultima.seven_day, resets_at: Math.floor((AGORA + 4 * DIA) / 1000) },
    },
    context_window: { used_percentage: 31, context_window_size: 200000 },
  }), { quando: ultima.t * 1000 });

  // ----- O que a migração NÃO deve levar (ou é temporário) -----

  const uso = path.join(dados, "claude-usage.json");
  const contexto = path.join(dados, "contexto");
  dado("statusline.sh", `#!/bin/sh
# Icarus: grava o uso do plano só quando o Claude Code envia rate_limits.
input=$(cat)
if printf '%s' "$input" | grep -Eq '"rate_limits"[[:space:]]*:[[:space:]]*\\{'; then
  printf '%s' "$input" > '${uso}.tmp' && mv '${uso}.tmp' '${uso}'
fi
case "$ICARUS_TERM_ID" in
  '' | *[!A-Za-z0-9]*) ;;
  *)
    mkdir -p '${contexto}'
    f='${contexto}'/"$ICARUS_TERM_ID.json"
    printf '%s' "$input" > "$f.tmp" && mv "$f.tmp" "$f"
    ;;
esac
`, { modo: 0o755 });
  dado("claude-settings.json", JSON.stringify({ statusLine: { command: `'${path.join(dados, "statusline.sh")}'`, type: "command" } }));
  dado("contexto/texemplo0001.json", JSON.stringify({ context_window: { used_percentage: 31, context_window_size: 200000 } }));
  dado("plugin/.claude-plugin/plugin.json", JSON.stringify({ description: "Orquestração de terminais e skills do Icarus", name: "icarus", version: "0.7.0" }));
  dado("plugin/skills/orquestrar/SKILL.md", "---\nname: orquestrar\ndescription: Texto de exemplo no lugar da skill que vem com o app\n---\n\nConteúdo inventado. O app regrava este arquivo ao abrir um terminal.\n");
  dado("plugin/skills/padr-o-de-commit/SKILL.md", fs.readFileSync(path.join(dados, "skills", "Padrão de commit.md")));

  // ----- Tema exportado -----

  poe("exportados/Maré de Exemplo.json", bonito({ format: "icarus-theme", version: 1, name: TEMA_PROPRIO.name, colors: CORES_DO_TEMA }));

  // ----- localStorage -----

  const local = {
    "icarus.temas.v1": JSON.stringify(temas),
    "icarus.preferencias": JSON.stringify(preferencias),
    "icarus.barras": JSON.stringify(BARRAS),
    "icarus.termRecentes": JSON.stringify([
      { model: "claude-opus-5-6", effort: "max", pasta: "web", em: AGORA - HORA, favorito: true },
      { model: "shell", effort: "high", pasta: "servidor", comando: "npm run dev", em: AGORA - 2 * HORA, favorito: false },
      { model: "claude-sonnet-5-6", effort: "high", pasta: "", em: AGORA - DIA, favorito: false },
    ]),
    "icarus.bots.navegador": "1",
    "icarus.kanbanDoProjeto": "1",
    "icarus.ambiente": "release",
    "icarus.semConta": "1",
    [`icarus.repo:${projetoLoja}`]: path.join(projetoLoja, "web"),
    [`icarus.repo:${projetoApi}`]: projetoApi,
    "minicode.colLeft": "264",
    "minicode.colRight": "388",
  };
  poe("localStorage.json", `${bonito(local)}\n`);
  poe("localStorage-injetar.js", `// Cole no console da webview de um app DE TESTE (identificador próprio, ex.: dev.minicode.app.qa).
// Nunca no Icarus que você usa: os dois dividiriam o mesmo localStorage.
// Se já houver chaves icarus.*/minicode.* diferentes, nada é gravado; defina window.forcarDadosDeTeste = true para sobrescrever.
// Se o app de teste já abriu uma vez, a migração já pode ter marcado ignis.migrado. Para ela rodar de novo, depois de colar isto:
//   Object.keys(localStorage).filter((k) => k.startsWith("ignis.")).forEach((k) => localStorage.removeItem(k)); location.reload()
(() => {
  const dados = ${bonito(local)};
  const outras = Object.entries(dados).filter(([k, v]) => localStorage.getItem(k) !== null && localStorage.getItem(k) !== v);
  if (outras.length && !window.forcarDadosDeTeste) {
    console.warn("Nada gravado: já existem dados aqui.", outras.map(([k]) => k));
    return;
  }
  for (const [k, v] of Object.entries(dados)) localStorage.setItem(k, v);
  location.reload();
})();
`);

  escreverManifesto(home);
}

// ---------- Entrada ----------

const args = process.argv.slice(2);
try {
  if (args[0] === "--conferir") {
    if (args.length !== 2) throw new Recusa("uso: node gerar-dados.mjs --conferir <home>");
    conferir(args[1]);
  } else {
    if (args.length > 1 || args[0]?.startsWith("-") || args[0] === "") throw new Recusa("uso: node gerar-dados.mjs [<home>]  |  --conferir <home>");
    const home = prepararAlvo(args[0]);
    gerar(home);
    console.log(home);
    console.error(`Dados do Icarus 0.7.0 gerados. Para abrir o app com eles: HOME='${home}'. Para conferir depois: node gerar-dados.mjs --conferir '${home}'`);
  }
} catch (e) {
  if (!(e instanceof Recusa)) throw e;
  console.error(`Recusado: ${e.message}.`);
  process.exitCode = 2;
}
