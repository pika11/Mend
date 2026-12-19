/* Real reference-free teaching, independent arithmetic oracle for the two fixed numeric domains. */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { consolePython: py } = require("../web/python.js");
const { readMendNetwork } = require("../web/mend/model.js");
const { createMendEditor } = require("../web/mend/editor.js");
const { createWorkshop } = require("../web/mend/workshop.js");
const { createMendMemory } = require("../web/mend/memory.js");
const { mendExamples: data } = require("../web/mend/examples.js");
const packet = require("./packet.cjs");
const net = readMendNetwork(packet);
const editor = createMendEditor(net, py),
  work = createWorkshop(editor, py);
const memory = createMendMemory(work, editor, py);
const { photos, rides, budget, height } = data;
const root = path.join(__dirname, ".."),
  folder = path.join(root, "demo/mend");
const hash = (v) => createHash("sha256").update(v).digest("hex");
const info = work.propose(photos.src, photos.tests);
assert.equal(info.record.list.length, 8);
assert.equal(info.record.solutions.length, 0);
assert.equal(info.options.length, 2);
assert.equal(info.probe.x, "1 4");
assert.deepEqual([...info.probe.counts.keys()].sort(), ["0", "1"]);
const t = info.probe;
const annotations = photos.tests.concat([[t.x, "1"]]);
const answer = info.options.find((p) => editor.passes(p.compiled, annotations));
const other = info.options.find((p) => p !== answer);
assert.ok(answer && !editor.passes(other.compiled, annotations));
assert.ok(!info.record.list.some((r) => r.code === answer.code));
const chosen = memory.derive(info, annotations, answer);
const raw = memory.pack(chosen);
assert.throws(() => memory.derive(info, annotations, other));
assert.throws(() => memory.unpack(raw.replace("[12,4,3]", "[12,4,4]")));
assert.throws(() => memory.unpack(raw.replace('"neg"', '"alert"')));
assert.throws(() => memory.unpack("[]"));
assert.throws(() => memory.unpack("0".repeat(4097)));
assert.throws(() => work.validate(["neg", "x"], 1));
assert.equal(raw.includes("images"), false);
assert.equal(raw.includes("slots"), false);
assert.equal(editor.fix(rides.src, rides.tests).solutions.length, 0);
assert.equal(work.propose(rides.src, rides.tests).options.length, 0);
const dry = createMendEditor(
  new Proxy(
    {},
    {
      get() {
        throw Error("Network requested when disabled.");
      },
    },
  ),
  py,
);
const noNet = createWorkshop(dry, py);
const local = createMendMemory(noNet, dry, py);
const learned = local.unpack(raw);
const transfer = local.apply(rides.src, rides.tests, learned);
assert.ok(transfer.patch);
const omit = local.apply(budget.src, budget.tests, learned);
assert.ok(omit.options.length);
assert.equal(omit.patch, null);
assert.equal(omit.record.broken, false);
assert.ok(!omit.options[0].valid);
const single = editor.fix(height.src, height.tests);
assert.ok(single.patch);
assert.equal(single.patch.origin, "model");
assert.equal(editor.clean("Yes   \n"), "Yes");
assert.notEqual(editor.clean("Yes"), editor.clean("yes"));
assert.throws(() => editor.fix("import os\nprint(9)", [["1", "9"]]));
assert.throws(() =>
  editor.fix("print(1)", [
    ["1", "1"],
    ["1", "2"],
  ]),
);
assert.equal(editor.fix("n = int(input())\nprint(n)", [["1", "1"]]).patch, null);

// A skipped search, a search with no fit and a broken example are distinct outcomes.
assert.throws(
  () => py.compile("n = int(input())\nprint(n / 2)"),
  (error) => error.line === 2 && error.column === 9 && /“\/”.*\/\//.test(error.message),
);
assert.throws(() => py.compile("print(1 @ 2)"), /“@”.*line 1/);
assert.throws(() => py.compile("print(3.5)"), /integer/i);
assert.throws(() => py.compile("import math"), /imports/i);
const impossible = [["5", "101"], ["0", "1"]];
const skipped = work.propose(data.custom.src, impossible);
assert.equal(skipped.search, null);
assert.match(skipped.skipped, /two different variables.*print\(a \/\/ b\)/);
assert.equal(work.propose(data.custom.src, data.custom.tests).skipped, null);
assert.equal(info.skipped, null);
const two = "a, b = map(int, input().split())\nprint(a // b)";
const wrongType = work.propose(two, [["5 2", "yes"], ["0 1", "no"]]);
assert.match(wrongType.skipped, /integer output/);
const stopped = work.propose(two, [["5 0", "6"], ["0 1", "1"]]);
assert.equal(stopped.record.checks[0].actual, null);
assert.equal(stopped.record.checks[0].error, "Division by zero.");
assert.equal(stopped.record.checks[1].actual, "0");
assert.match(stopped.skipped, /example 1/i);
const exhausted = work.propose(two, [["5 2", "303"], ["0 1", "404"]]);
assert.ok(exhausted.search.trials > 0);
assert.equal(exhausted.options.length, 0);
assert.equal(exhausted.skipped, null);

function verify(program, cap, seats, prices, train, expected) {
  let inherited = 0,
    total = 0;
  const known = new Set(train.map(([x]) => x));
  for (let count = 0; count <= cap; count++) {
    for (let size = 1; size <= seats; size++) {
      for (let price = 1; price <= prices; price++) {
        const input = prices === 1 ? [count, size].join(" ") : [count, size, price].join(" ");
        const want = String(expected(count, size, price));
        const got = editor.observed(program, input);
        if (got !== want) throw Error([input, got, want].join(" "));
        inherited += Number(known.has(input));
        total++;
      }
    }
  }
  return { total, previously_labeled: inherited, unlabeled: total - inherited };
}

const proof = {
  network_parameters: 123027,
  original_menu: packet.rules.length,
  model_candidates: info.record.list.length,
  model_solutions: info.record.solutions.length,
  search: {
    tried: info.search.trials,
    distinct: info.search.distinct,
    competing: info.options.map((t) => t.expression),
    probes: info.probes.length,
  },
  question: { input: t.x, outputs: t.outs, answer: "1" },
  rule: { bytes: Buffer.byteLength(raw), sha256: hash(raw) },
  taught: {
    code: answer.code,
    results: verify(answer.compiled, 2000, 50, 1, annotations, (a, b) => Math.ceil(a / b)),
  },
  transferred: {
    code: transfer.patch.code,
    network_calls: 0,
    results: verify(
      transfer.patch.compiled,
      256,
      24,
      12,
      rides.tests,
      (a, b, c) => Math.ceil(a / b) * c,
    ),
  },
  incompatible: {
    failed: omit.options[0].checks.filter((v) => !v).length,
    checked: budget.tests.length,
    changed: false,
  },
  model_only: { code: single.patch.code, action: single.patch.action },
};

const proofText = JSON.stringify(proof, null, 2) + "\n";
for (const [name, text] of [
  ["sheets.mend.json", raw],
  ["example.json", proofText],
]) {
  const file = path.join(folder, name);
  if (process.argv.includes("--save")) {
    fs.mkdirSync(folder, { recursive: true });
    if (!fs.existsSync(file)) fs.writeFileSync(file, text, { flag: "wx" });
  }
  assert.equal(fs.readFileSync(file, "utf8"), text);
}
console.log(proofText);
