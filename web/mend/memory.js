"use strict";
/* A saved lesson is an arithmetic tree plus small integer examples. No source, imports or executable strings. */
function createMendMemory(workshop, editor, py) {
  const format = "mend-v1";
  function solve(rule) {
    workshop.validate(rule.tree);
    if (!["+", "-", "*", "//", "%"].includes(rule.op)) throw Error("Unsupported original operator.");
    const text = workshop.display(rule.tree, "x", "y");
    if (!/\bx\b/.test(text) || !/\by\b/.test(text)) throw Error("A rule must use both inputs.");
    const hdr = "x, y = map(int, input().split())\nprint(";
    const base = py.compile(hdr + "x " + rule.op + " y)");
    const updated = py.compile(hdr + text + ")");
    return { text, base, updated };
  }
  function unpack(raw) {
    if (typeof raw !== "string" || raw.length > 4096) throw Error("Choose a small .mend.json file.");
    const data = JSON.parse(raw);
    if (
      data?.format !== format ||
      !Array.isArray(data.checks) ||
      data.checks.length < 2 ||
      data.checks.length > 12
    )
      throw Error("Missing the original examples.");
    const { text, base, updated } = solve(data);
    const tests = [],
      unique = new Set();
    let different = false;
    for (const row of data.checks) {
      if (
        !Array.isArray(row) ||
        row.length !== 3 ||
        !row.every((v) => Number.isSafeInteger(v) && Math.abs(v) <= 1000000000)
      )
        throw Error("Invalid rule example.");
      const pair = row.slice(0, 2).join(" "),
        expected = String(row[2]);
      if (editor.observed(updated, pair) !== expected)
        throw Error("This rule fails one of its saved checks.");
      if (editor.observed(base, pair) !== expected) different = true;
      unique.add(pair);
      tests.push([row[0], row[1], row[2]]);
    }
    if (unique.size < 2 || !different)
      throw Error("Show a change on at least two distinct example inputs.");
    return { format, op: data.op, tree: data.tree, checks: tests, text };
  }
  function pack(data) {
    const { op, tree, checks } = data;
    const raw = JSON.stringify({ format, op, tree, checks });
    unpack(raw);
    return raw;
  }
  function derive(result, tests, patch) {
    if (!result.search || !result.options.includes(patch) || !editor.passes(patch.compiled, tests))
      throw Error("The new edit must pass every example.");
    const checks = tests.map(([x, y]) => {
      const j = result.search.inputs.indexOf(x);
      if (j < 0) throw Error("Need both original operands to teach this change.");
      return [...result.search.pairs[j], Number(y)];
    });
    return unpack(pack({ ...patch.rule, checks }));
  }
  function verify(lesson) {
    return unpack(pack(lesson));
  }
  function apply(src, tests, lesson) {
    const data = verify(lesson);
    return workshop.apply(src, tests, data);
  }
  return { pack, unpack, derive, verify, apply };
}
if (typeof module !== "undefined" && module.exports) module.exports = { createMendMemory };
