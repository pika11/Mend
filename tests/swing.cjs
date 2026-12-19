/* Two failing programs, a local editor, and a learner with access to labeled examples only. */
"use strict";
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { consolePython: py } = require("../web/python.js");
const { createMendEditor } = require("../web/mend/editor.js");
const { readMendNetwork } = require("../web/mend/model.js");
const { createExchange } = require("../web/swing/exchange.js");
const { swingTasks } = require("../web/swing/tasks.js");
const net = readMendNetwork(require("./packet.cjs"));
const editor = createMendEditor(net, py),
  engine = createExchange(editor);
const stop = () => {
  throw Error("Model was invoked after transfer.");
};
const unpowered = createExchange(
  createMendEditor({ ...net, rank: stop, forward: stop, profile: stop }, py),
);
const folder = path.join(__dirname, "..", "demo", "swing");
const fresh = process.argv.includes("--build");
function artifact(name, bytes) {
  if (fresh) {
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, name), bytes);
  }
  assert.equal(fs.readFileSync(path.join(folder, name), "utf8"), bytes);
}
const results = [];
for (let n = 1; n <= 9; n++)
  for (let d = 1; d <= 9; d++)
    if (n !== d) {
      const t = swingTasks(n, d);
      const result = engine.learn(t.left, t.right, t.tests);
      const basic = unpowered.learn(t.left, t.right, t.tests, false);
      assert(result.patch && basic.patch);
      const record = engine.writeLesson(result.patch);
      const after = unpowered.inquire(record, t.target, t.transfer, t.probes);
      assert(!after.broken && !after.patch && after.question);
      const { x, old, alt } = after.question;
      const expected = String(t.answer(...x.split(" ").map(Number)));
      assert.equal(alt, expected);
      assert.notEqual(old, alt);
      const chosen = t.transfer.concat([[x, expected]]);
      const repaired = unpowered.apply(record, t.target, chosen);
      assert(repaired.patch && editor.passes(repaired.patch.compiled, t.verify));
      assert.equal(unpowered.apply(record, t.target, t.transfer.concat([[x, old]])).patch, null);
      assert.equal(unpowered.apply(null, t.target, chosen).patch, null);
      assert.equal(unpowered.inquire(null, t.target, t.transfer, t.probes).question, null);
      const normalized = editor.tokens(repaired.patch.code);
      assert.notDeepEqual(normalized, editor.tokens(t.right));
      assert.notDeepEqual(normalized, editor.tokens(result.patch.code));
      let count = 0;
      const policy = n === 3 && d === 2;
      for (const w of [4, 8, 12, 16])
        for (let j = 0; j < w; j++)
          for (let i = 0; i < (policy ? 1024 : 16); i++) {
            const input = [i, j, w].join(" "),
              answer = String(t.answer(i, j, w));
            assert.equal(editor.observed(result.patch.compiled, input), answer);
            assert.equal(editor.observed(repaired.patch.compiled, input), answer);
            count++;
          }
      const closed = editor
        .predict(t.target)
        .filter((p) => editor.passes(p.compiled, chosen) && editor.passes(p.compiled, t.verify));
      const out = {
        n,
        d,
        proposal: result.patch.code,
        transfer: repaired.patch.code,
        rule: record,
        standalone: [result.a.solutions.length, result.b.solutions.length, closed.length],
        both: result.options.length,
        passing: result.accepted.length,
        jointRank: result.options.indexOf(result.patch) + 1,
        alignmentOnly: basic.patch.code === result.patch.code,
        question: after.question,
        comparison: result.compared,
        bytes: Buffer.byteLength(record),
        inputs: count,
      };
      results.push(out);
      if (policy) {
        assert.deepEqual(out.standalone, [0, 0, 0]);
        assert.equal(out.bytes, 98);
        artifact("tempo.swing.json", record);
        const renamed = t.target.replaceAll("pulse", "localtime").replaceAll("origin", "drift");
        assert(unpowered.apply(record, renamed, chosen).patch);
        assert.throws(() => unpowered.readLesson(record.replace('"*"', '"__import__"')));
        assert.throws(() => unpowered.readLesson(record + "x"));
        assert.throws(() => unpowered.readLesson("[".repeat(1025)));
        assert.throws(() => unpowered.learn(result.patch.code, t.right, t.tests, false));
        assert.throws(() => unpowered.learn(t.left, t.left, t.tests, false));
        assert(!unpowered.learn(t.left, t.right.replace("* 3 // 2", "* 5 // 4"), t.tests, false).patch);
        assert(!unpowered.apply(record, t.target, [...t.transfer, [x, "97"]]).patch);
        const negative = t.target.replace("(pulse + origin) % frames", "(2 * pulse + origin) % frames");
        assert.equal(unpowered.apply(record, negative, chosen).patch, null);
        console.log(out);
      }
    }
assert.equal(results.length, 72);
const stats = {
  versions: results.length,
  bothClosedFailed: results.filter((v) => v.standalone.slice(0, 2).every((k) => k === 0)).length,
  sharedWithRankOff: results.filter((v) => v.alignmentOnly).length,
  variantsWithReuse: results.length,
  total: results.reduce((s, v) => s + 2 * v.inputs, 0),
};
artifact("examples.json", JSON.stringify({ stats, results }, null, 2) + "\n");
console.log(stats);
