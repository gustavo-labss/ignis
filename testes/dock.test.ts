import assert from "node:assert/strict";
import { test } from "node:test";
import { ALCANCE, MAIOR, escalaDoDock } from "../src/dock.ts";

test("cresce mais sob o ponteiro e volta ao normal no alcance, sem degrau", () => {
  assert.equal(escalaDoDock(0), MAIOR);
  assert.equal(escalaDoDock(ALCANCE), 1);
  assert.equal(escalaDoDock(5000), 1);
  assert.equal(escalaDoDock(-30), escalaDoDock(30));
  const caindo = Array.from({ length: ALCANCE + 1 }, (_, d) => escalaDoDock(d));
  assert.ok(caindo.every((v, i) => i === 0 || v <= caindo[i - 1]));
  assert.ok(escalaDoDock(ALCANCE - 1) < 1.001, "na borda quase não se mexe");
});
