#!/usr/bin/env node
// Simulador local do login (Firebase Authentication) e do Firestore, só com o que o app usa
// (src-tauri/src/sincronia/nuvem.rs). Tudo fica na memória; some ao fechar. Só para teste.
//
//   node nuvem-falsa.mjs [porta]      (padrão 9099, escuta só em 127.0.0.1)
//   app de teste compilado em modo de desenvolvimento, aberto com:
//     ICARUS_NUVEM=http://127.0.0.1:9099,http://127.0.0.1:9099
//   e, na pasta de dados do HOME de teste, nuvem.json: {"apiKey":"chave-falsa","projectId":"ignis-qa"}
//
// Controle: GET /_estado  ·  POST /_modo {"modo":"ok"|"erro500"|"sem-rede"|"falha-no-commit","confirmado":true}

import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

const PORTA = Number(process.argv[2] ?? 9099);
const contas = new Map(); // email -> {id, senha, confirmado}
const tokens = new Map(); // token -> id
const renovar = new Map(); // refresh -> id
const docs = new Map(); // nome completo -> {fields, updateTime}
const pedidos = [];
let modo = "ok";
let confirmado = true;
let relogio = 0;

const agora = () => new Date(Date.UTC(2026, 11, 28) + ++relogio).toISOString();
const porId = (id) => [...contas.entries()].find(([, c]) => c.id === id);

function sessao(email, c) {
  const idToken = `falso-id-${randomUUID()}`;
  const refreshToken = `falso-renovar-${randomUUID()}`;
  tokens.set(idToken, c.id);
  renovar.set(refreshToken, c.id);
  return [200, { localId: c.id, email, idToken, refreshToken }];
}
const erroAuth = (message, code = 400) => [code, { error: { code, message } }];
const erroDb = (code, status, message = status) => [code, { error: { code, status, message } }];

function auth(acao, b) {
  if (acao === "signUp") {
    if (contas.has(b.email)) return erroAuth("EMAIL_EXISTS");
    const c = { id: `conta${contas.size + 1}falsa`, senha: b.password, confirmado };
    contas.set(b.email, c);
    return sessao(b.email, c);
  }
  if (acao === "signInWithPassword") {
    const c = contas.get(b.email);
    return c && c.senha === b.password ? sessao(b.email, c) : erroAuth("INVALID_LOGIN_CREDENTIALS");
  }
  if (acao === "sendOobCode") return b.requestType === "PASSWORD_RESET" && !contas.has(b.email) ? erroAuth("EMAIL_NOT_FOUND") : [200, {}];
  const achada = porId(tokens.get(b.idToken));
  if (!achada) return erroAuth("INVALID_ID_TOKEN");
  if (acao === "lookup") return [200, { users: [{ emailVerified: achada[1].confirmado }] }];
  if (acao === "delete") {
    contas.delete(achada[0]);
    return [200, {}];
  }
  return erroAuth("OPERATION_NOT_ALLOWED");
}

function firestore(metodo, caminho, b, id) {
  // caminho: projects/P/databases/(default)/documents[/...][:acao]
  const raizBanco = caminho.match(/^projects\/[^/]+\/databases\/\(default\)\/documents/)?.[0];
  if (!raizBanco) return erroDb(404, "NOT_FOUND");
  const resto = caminho.slice(raizBanco.length);
  const meu = (nome) => nome === `${raizBanco}/contas/${id}` || nome.startsWith(`${raizBanco}/contas/${id}/`);
  if (resto === ":batchGet") {
    if (!b.documents.every(meu)) return erroDb(403, "PERMISSION_DENIED");
    return [200, b.documents.map((n) => (docs.has(n) ? { found: { name: n, ...docs.get(n) } } : { missing: n }))];
  }
  if (resto === ":commit") {
    for (const w of b.writes) {
      const nome = w.update?.name ?? w.delete;
      if (!meu(nome)) return erroDb(403, "PERMISSION_DENIED");
      const p = w.currentDocument;
      if (!p) continue;
      if (p.exists === false && docs.has(nome)) return erroDb(409, "ALREADY_EXISTS");
      if (p.updateTime && docs.get(nome)?.updateTime !== p.updateTime) return erroDb(400, "FAILED_PRECONDITION");
    }
    if (modo === "falha-no-commit") return erroDb(500, "INTERNAL", "falha pedida pelo teste");
    const t = agora();
    for (const w of b.writes) {
      if (w.delete) docs.delete(w.delete);
      else docs.set(w.update.name, { fields: w.update.fields, updateTime: t });
    }
    return [200, { writeResults: b.writes.map(() => ({ updateTime: t })), commitTime: t }];
  }
  const nome = `${raizBanco}${resto}`;
  if (metodo !== "GET" || !meu(nome)) return erroDb(403, "PERMISSION_DENIED");
  if (nome.endsWith("/arquivos")) {
    const documents = [...docs].filter(([n]) => n.startsWith(`${nome}/`)).slice(0, 300).map(([n, d]) => ({ name: n, ...d }));
    return [200, { documents }];
  }
  return docs.has(nome) ? [200, { name: nome, ...docs.get(nome) }] : erroDb(404, "NOT_FOUND");
}

createServer((req, res) => {
  let corpo = "";
  req.setEncoding("utf8");
  req.on("data", (d) => (corpo += d));
  req.on("end", () => {
    const url = new URL(req.url, "http://local");
    const caminho = decodeURIComponent(url.pathname.slice(1));
    let resposta;
    try {
      const b = corpo ? JSON.parse(corpo) : {};
      if (caminho === "_estado") resposta = [200, { modo, contas: [...contas.keys()], documentos: Object.fromEntries(docs), pedidos }];
      else if (caminho === "_modo") {
        modo = b.modo ?? modo;
        confirmado = b.confirmado ?? confirmado;
        for (const c of contas.values()) c.confirmado = confirmado;
        resposta = [200, { modo, confirmado }];
      } else {
        pedidos.push(`${req.method} ${caminho}`);
        if (modo === "sem-rede") return req.socket.destroy();
        if (modo === "erro500") resposta = erroDb(500, "INTERNAL", "falha pedida pelo teste");
        else if (caminho.startsWith("identitytoolkit.googleapis.com/v1/accounts:")) resposta = auth(caminho.split(":")[1], b);
        else if (caminho === "securetoken.googleapis.com/v1/token") {
          const id = renovar.get(b.refresh_token);
          if (!id || !porId(id)) resposta = erroAuth("TOKEN_EXPIRED");
          else {
            const [, s] = sessao("", { id });
            resposta = [200, { id_token: s.idToken, expires_in: "3600", refresh_token: s.refreshToken }];
          }
        } else if (caminho.startsWith("firestore.googleapis.com/v1/")) {
          const id = tokens.get(req.headers.authorization?.slice(7));
          resposta = id ? firestore(req.method, caminho.slice("firestore.googleapis.com/v1/".length), b, id) : erroDb(401, "UNAUTHENTICATED");
        } else resposta = erroDb(404, "NOT_FOUND");
      }
    } catch (e) {
      resposta = erroDb(500, "INTERNAL", String(e));
    }
    res.writeHead(resposta[0], { "Content-Type": "application/json" });
    res.end(JSON.stringify(resposta[1]));
  });
}).listen(PORTA, "127.0.0.1", () => console.log(`nuvem falsa em http://127.0.0.1:${PORTA}`));
