import { test } from "node:test";
import assert from "node:assert/strict";
import { comAPasta, ondeEsta, pastaDaConta, prefsQueFaltam, resumoDaExportacao, resumoDaRestauracao, semOLiberado } from "../src/espelho.ts";

const relatorio = { pasta: "C:/dados", arquivos: 2, removidos: 0, barrados: [], fora: [], commit: true, aviso: null };

test("o resumo diz o que foi feito e que nada saiu do computador", () => {
  assert.equal(resumoDaExportacao(relatorio), "2 arquivos em C:/dados. Registrado no Git. Nada foi enviado.");
  assert.match(resumoDaExportacao({ ...relatorio, arquivos: 1, commit: false, removidos: 1 }), /^1 arquivo .*1 saiu .*Nada mudou/);
  // Sem Git, não pode dizer que registrou nem que nada mudou.
  assert.doesNotMatch(resumoDaExportacao({ ...relatorio, commit: false, aviso: "git não abriu" }), /Registrado|Nada mudou/);
});

test("restaurar avisa quando não havia o que acrescentar", () => {
  assert.match(resumoDaRestauracao({ arquivos: 0, fora: [], preferencias: null }), /Nada foi restaurado/);
  assert.match(resumoDaRestauracao({ arquivos: 3, fora: [], preferencias: null }), /^3 arquivos restaurados/);
});

test("liberar tira da lista só a mesma linha do mesmo arquivo", () => {
  const a = { arquivo: "a.md", linha: 1, tipo: "senha", trecho: "", marca: "x" };
  const lista = [a, { ...a, linha: 4 }, { ...a, marca: "y" }, { ...a, arquivo: "b.md" }];
  assert.deepEqual(semOLiberado(lista, a), lista.slice(2));
  assert.equal(ondeEsta(a), "linha 1");
  assert.equal(ondeEsta({ ...a, linha: 0 }), "no nome");
});

test("restaurar não passa por cima das preferências daqui", () => {
  assert.deepEqual(prefsQueFaltam('{"tema":"novo","barras":"b","x":1}', { tema: "daqui" }), { barras: "b" });
  assert.deepEqual(prefsQueFaltam(null, {}), {});
  assert.deepEqual(prefsQueFaltam("quebrado", {}), {});
});

test("cada conta tem a própria pasta", () => {
  const um = comAPasta(null, "conta-a", "C:/a");
  const dois = comAPasta(um, "conta-b", "C:/b");
  assert.equal(pastaDaConta(dois, "conta-a"), "C:/a");
  assert.equal(pastaDaConta(dois, "conta-b"), "C:/b");
  assert.equal(pastaDaConta(dois, "sem-conta"), null);
  assert.equal(pastaDaConta("quebrado", "conta-a"), null);
});
