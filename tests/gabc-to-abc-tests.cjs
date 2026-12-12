"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const context = vm.createContext({ window: {} });
for (const filename of ["gabc-to-abc.js", "data/introits.js", "data/ordinary.js"]) {
  const source = fs.readFileSync(path.join(__dirname, "..", filename), "utf8");
  vm.runInContext(source, context, { filename });
}
const { gabcToAbc, INTROITS, ORDINARY } = context.window;

function openingBefore(chant, marker) {
  const end = chant.gabc.indexOf(marker);
  assert.ok(end > 0, "Missing end of opening in " + chant.title);
  return chant.gabc.slice(0, end);
}

test("Ite, missa est I preserves the melody through the response (c4)", () => {
  // https://gregobase.selapa.net/chant.php?id=2988
  const dismissal = "G G G G a G F G a a a G c b a G F G a a G";
  // The printed response repeats the dismissal melody.
  assert.equal(gabcToAbc(ORDINARY["mass-1"].ite.gabc), dismissal + " " + dismissal + " |]");
});

test("Populus Sion preserves the opening's repeated and descending notes (c3)", () => {
  // https://gregobase.selapa.net/chant.php?id=356
  const opening = openingBefore(INTROITS["populus-sion"], "*(;)");
  assert.equal(gabcToAbc(opening), "G c c d c c c d c b c |]");
});

test("Ecce advenit preserves the notes on both sides of the first pause (f3)", () => {
  // https://gregobase.selapa.net/chant.php?id=403
  const opening = openingBefore(INTROITS["ecce-advenit"], "do(e)");
  assert.equal(gabcToAbc(opening), "a c d e d d c d e f d d |]");
});

test("An input without a recognized clef or sung notes has no ABC body", () => {
  for (const input of [null, 42, "", "Ký(gh)ri(g)e(f)", "(c5) A(g)", "(c4) *(,) (::)"]) {
    assert.equal(gabcToAbc(input), null, String(input));
  }
});
