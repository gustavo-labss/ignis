// O que sai do texto antes de virar issue pública, e o endereço que abre a issue.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NOVA_ISSUE, enderecoDaIssue, errosRecentes, guardarErro, limpar, montarRelato } from "../src/relatoErro.ts";

// Chaves de mentira montadas em pedaços, para o GitHub não as tomar por verdadeiras.
const chaveGit = "gh" + "p_" + "a1B2".repeat(9);
const chaveClaude = "sk-" + "ant-api03-" + "x9Yz".repeat(8);

const some = (texto: string, ...proibidos: string[]) => {
  const limpo = limpar(texto);
  for (const p of proibidos) assert.ok(!limpo.includes(p), `sobrou "${p}" em: ${limpo}`);
  assert.equal(limpar(limpo), limpo, "limpar de novo não pode mudar");
  return limpo;
};

test("caminhos ficam só com o nome do arquivo", () => {
  assert.equal(some(String.raw`não abri C:\Users\Fulano de Tal\Projetos\Cliente X\src\app.ts:10:5`, "Fulano", "Cliente"), "não abri …/app.ts:10:5");
  assert.equal(some(String.raw`\\?\C:\Users\fulano\repos\cofre\notas.md`, "fulano", "cofre"), "…/notas.md");
  assert.equal(some(String.raw`C:\\Users\\fulano\\segredo-da-firma\\a.json`, "fulano", "firma"), "…/a.json");
  assert.equal(some(String.raw`\\servidor\diretoria\folha.xlsx`, "servidor", "diretoria"), "…/folha.xlsx");
  assert.equal(some("open '/Users/fulano/Obra Nova/main.rs' falhou", "fulano", "Obra"), "open '…/main.rs' falhou");
  assert.equal(some("em /home/fulano/cliente/x.py", "fulano", "cliente"), "em …/x.py");
  assert.equal(some("em /c/Users/fulano/ws/y.sh", "fulano", "ws"), "em …/y.sh");
  assert.equal(some("~/projetos/cliente/z.txt sumiu", "cliente"), "…/z.txt sumiu");
  assert.equal(some(String.raw`pasta C:\Users\fulano`, "fulano"), "pasta ~");
  assert.equal(some("C--Users-fulano-projetos-firma não existe", "fulano", "firma"), "[pasta] não existe");
});

test("o nome do usuário sai também de fora do caminho", () => {
  some(String.raw`C:\Users\fulano\x\a.txt: acesso negado para fulano`, "fulano");
});

test("endereços de fora saem; os da máquina e os do IGNIS ficam", () => {
  some("fatal: https://fulano:" + "s3nh4@dev.azure.com/Firma/_git/Produto não respondeu", "fulano", "s3nh4", "Firma", "Produto");
  some("fatal: git@github.com:firma/produto.git", "firma", "produto");
  some("GET http://azuredevops/FIRMA/api?token=abc123", "FIRMA", "abc123");
  assert.equal(limpar("em http://localhost:1420/src/App.tsx"), "em http://localhost:1420/src/App.tsx");
  assert.equal(limpar("veja https://github.com/gustavo-labss/ignis/pull/3"), "veja https://github.com/gustavo-labss/ignis/pull/3");
});

test("senhas e chaves saem", () => {
  some(`token ${chaveGit} recusado`, chaveGit);
  some(`ANTHROPIC_API_KEY=${chaveClaude}`, chaveClaude);
  some("Authorization: Bearer abcDEF123456789.xyz", "abcDEF123456789");
  some('{"password": "Mud@r123", "user id": "maria"}', "Mud@r123", "maria");
  some("Server=db;User Id=joao;Password=abc123;", "joao", "abc123");
  some("senha: minhaSenha!9", "minhaSenha");
  some("DB_PASS=" + "Mud@r123", "Mud@r123");
  some("smtp_pass: " + "Mud@r123", "Mud@r123");
  assert.equal(limpar("passed: 3"), "passed: 3");
  some("-----BEGIN RSA PRIVATE KEY-----\nMIIabc\n-----END RSA PRIVATE KEY-----", "MIIabc");
});

test("senha na linha de comando sai", () => {
  const senha = "Mud" + "@r123";
  some(`az login --password ${senha} --verbose`, senha);
  some(`cli --token="${senha}" falhou`, senha);
  some(`curl -u fulano:${senha} alvo`, senha, "fulano");
  some(`curl -sSu "fulano:${senha}" alvo`, senha);
  some(`Login -Password ${senha}`, senha);
  some(`sshpass -p ${senha} ssh`, senha);
  assert.equal(limpar("git push -u origin main"), "git push -u origin main");
});

test("caminho com apóstrofo e caminho de qualquer raiz saem", () => {
  assert.equal(some(String.raw`abri C:\Users\Ana D'Avila\Obra d'Oeste\a.ts`, "Ana", "Avila", "Oeste"), "abri …/a.ts");
  assert.equal(some("em /data/clientes/firma/base.db: travado", "clientes", "firma"), "em …/base.db: travado");
  assert.equal(some("'/workspace/firma/x.rs' sumiu", "firma"), "'…/x.rs' sumiu");
});

test("servidor sem http sai; o de todo mundo fica", () => {
  some("push para dev.azure.com/Firma/_git/Produto recusado", "Firma", "Produto");
  some("ssh: Could not resolve hostname git.firma.com.br: falhou", "firma");
  some("getaddrinfo ENOTFOUND banco-da-firma", "firma");
  some("connect ECONNREFUSED db.firma.local:5432", "firma");
  some("GET azuredevops:8080/FIRMA/projeto", "FIRMA");
  some("Server=sqlfirma;Database=x", "sqlfirma");
  some("veja github.com/firma/produto", "firma", "produto");
  for (const fica of ["Could not resolve host: github.com", "api.anthropic.com respondeu 500", "console.info(x) em System.IO e java.net.SocketException", "package.json e .env.local e src/a/b.ts:10:5", "em github.com/gustavo-labss/ignis/pull/3"])
    assert.equal(limpar(fica), fica);
});

test("dados pessoais saem", () => {
  some("de pessoa.exemplo@example.com", "example.com", "pessoa");
  some("CPF 123.456.789-09, também 12345678909", "123.456", "12345678909");
  some("CNPJ 12.345.678/0001-95", "12.345.678");
  some("ligar (65) 99999-1234", "99999");
  some("servidor 10.52.24.30 fora", "10.52.24.30");
});

test("o que ajuda a achar o erro fica", () => {
  const texto = "TypeError: Cannot read properties of undefined (reading 'map') react@19.1.0 0.12.0 commit 19cc45f porta 127.0.0.1 src/quadros/Quadros.tsx 1767000000000";
  assert.equal(limpar(texto), texto);
  // a pilha do Mac gruda o nome da função no endereço
  const pilha = "render@tauri://localhost/assets/index.js:1:2";
  assert.equal(limpar(pilha), pilha);
});

test("o relato nasce limpo, com título curto e a versão", () => {
  const r = montarRelato({ erro: String.raw`Falhou em C:\Users\fulano\p\a.ts` + "\nlinha 2", versao: "0.12.0", sistema: "Windows" });
  assert.equal(r.titulo, "Erro: Falhou em …/a.ts");
  assert.match(r.texto, /## O que eu estava fazendo/);
  assert.match(r.texto, /linha 2/);
  assert.match(r.texto, /IGNIS 0\.12\.0 · Windows$/);
  assert.ok(!r.texto.includes("fulano"));
  assert.equal(montarRelato({ erro: "", versao: "", sistema: "macOS" }).titulo, "Erro no IGNIS");
});

test("o corte de um erro enorme não deixa meia chave", () => {
  const r = montarRelato({ erro: "x ".repeat(985) + chaveGit, versao: "1", sistema: "Windows" });
  assert.ok(!r.texto.includes("gh" + "p_"));
});

test("o endereço leva título e texto e cabe no limite", () => {
  const curto = enderecoDaIssue({ titulo: "Erro: ação & reação", texto: "a\nb #1" });
  assert.equal(curto.cortado, false);
  const url = new URL(curto.url);
  assert.equal(curto.url.split("?")[0], NOVA_ISSUE);
  assert.equal(url.searchParams.get("title"), "Erro: ação & reação");
  assert.equal(url.searchParams.get("body"), "a\nb #1");
  const grande = enderecoDaIssue({ titulo: "t", texto: "ç".repeat(20000) });
  assert.ok(grande.cortado && grande.url.length <= 7000);
});

test("guarda só os três últimos erros, sem repetir", () => {
  for (const m of ["um", "dois", "dois", "três", "quatro", "ResizeObserver loop limit exceeded"]) guardarErro(m);
  assert.equal(errosRecentes(), "quatro\n\ntrês\n\ndois");
});
