/* Enumerate arithmetic syntax trees, collapse by behavior on the candidate input pool,
   then re-run every returned proposal in the tiny Python interpreter. */
"use strict";
function createWorkshop(editor, py) {
  const ops = ["+", "-", "*", "//", "%"],
    name = /^[a-zA-Z_]\w*$/;
  const atoms = ["x", "y", "0", "1", "2"];
  const finite = (z) => Number.isSafeInteger(z) && Math.abs(z) <= 1000000000;
  function binary(op, x, y) {
    if (x === null || y === null) return null;
    let z = null;
    if (op === "+") z = x + y;
    if (op === "-") z = x - y;
    if (op === "*") z = x * y;
    if (op === "//" && y) z = Math.floor(x / y);
    if (op === "%" && y) z = x - y * Math.floor(x / y);
    return finite(z) ? z : null;
  }
  function display(tree, x = "x", y = "y", level = 0) {
    if (typeof tree === "string") return tree === "x" ? x : tree === "y" ? y : tree;
    if (tree[0] === "neg") return "-" + display(tree[1], x, y, 4);
    const [op, a, b] = tree;
    const prec = "+-".includes(op) ? 1 : 2;
    const body = display(a, x, y, prec) + " " + op + " " + display(b, x, y, prec + 1);
    return prec < level ? "(" + body + ")" : body;
  }
  function validate(tree, limit = 9) {
    if (limit < 1) throw Error("That recipe is too long.");
    if (atoms.includes(tree)) return 1;
    if (!Array.isArray(tree)) throw Error("Unknown recipe.");
    if (tree[0] === "neg" && tree.length === 2) return 1 + validate(tree[1], limit - 1);
    if (tree.length !== 3 || !ops.includes(tree[0])) throw Error("Unsupported calculation.");
    const left = validate(tree[1], limit - 1);
    return 1 + left + validate(tree[2], limit - 1 - left);
  }
  function explore(pairs, expected, maxSize = 6) {
    if (
      !pairs.length ||
      pairs.length > 64 ||
      !expected.length ||
      expected.length > pairs.length ||
      !pairs.every((p) => p.length === 2 && p.every(finite)) ||
      !expected.every(finite) ||
      maxSize > 7
    )
      throw Error("Use short integer examples.");
    const groups = [[]],
      seen = new Set(),
      hits = [];
    let trials = 0,
      truncated = false;
    const cap = 120000;
    function remember(tree, sig, mask) {
      trials++;
      if (sig.slice(0, expected.length).includes(null)) return;
      const id = sig.join(",");
      if (seen.has(id)) return;
      seen.add(id);
      const record = { tree, sig, mask };
      groups[groups.length - 1].push(record);
      if (mask === 3 && expected.every((v, i) => v === sig[i])) hits.push(record);
    }
    groups.push([]);
    for (const atom of atoms) {
      const idx = atom === "x" ? 0 : atom === "y" ? 1 : -1;
      remember(
        atom,
        pairs.map((t) => (idx < 0 ? Number(atom) : t[idx])),
        idx < 0 ? 0 : idx + 1,
      );
    }
    for (let n = 2; n <= maxSize; n++) {
      groups.push([]);
      for (const term of groups[n - 1]) {
        remember(
          ["neg", term.tree],
          term.sig.map((v) => (v == null ? null : -v)),
          term.mask,
        );
        if (trials >= cap) break;
      }
      search: for (let j = 1; j < n - 1; j++)
        for (const l of groups[j])
          for (const r of groups[n - 1 - j]) {
            for (const op of ops) {
              if ((op === "+" || op === "*") && j > n - 1 - j) continue;
              const sig = l.sig.map((v, i) => binary(op, v, r.sig[i]));
              remember([op, l.tree, r.tree], sig, l.mask | r.mask);
              if (trials >= cap) break search;
            }
          }
      if (trials >= cap) {
        truncated = true;
        break;
      }
    }
    return { trials, distinct: seen.size, hits, truncated };
  }
  function suggest(inputs, visible, limit = 36) {
    const unique = new Set(visible.map((x) => x.trim()));
    const out = [];
    function add(s) {
      const t = s.trim();
      if (t && t.length <= 360 && out.length < limit && !unique.has(t)) {
        unique.add(t);
        out.push(t);
      }
    }
    if (inputs.length) {
      for (const s of inputs) add(s);
      return out;
    }
    const examples = visible.map((s) => s.trim().split(/\s+/));
    const sample = examples[0];
    if (
      !sample ||
      sample.length > 6 ||
      !examples.every((xs) => xs.length === sample.length && xs.every((t) => /^\d{1,6}$/.test(t)))
    )
      return out;
    for (const xs of examples) {
      for (let i = 0; i < xs.length; i++) {
        const v = +xs[i];
        for (const n of [1, 2, 3, v - 1, v + 1, ...xs.map(Number), v * 2 + 1, 0]) {
          if (n < 0) continue;
          const changed = xs.slice();
          changed[i] = String(n);
          add(changed.join(" "));
        }
      }
    }
    return out;
  }
  function compileExpression(sequence, j, tree) {
    const left = sequence[j - 1],
      right = sequence[j + 1];
    const expression = display(tree, left, right);
    const solo =
      (sequence[j - 2] === "(" && sequence[j + 2] === ")") ||
      (sequence[j - 2] === "=" && sequence[j + 2] === "@line");
    const replacement = editor.tokens(solo ? expression : "(" + expression + ")").slice(0, -1);
    const after = [...sequence.slice(0, j - 1), ...replacement, ...sequence.slice(j + 2)];
    return { seq: after, code: editor.sourceFor(after), expression };
  }
  function formula(record, tests, pool = [], onSkip) {
    const skip = (reason) => {
      if (onSkip) onSkip(reason);
      return null;
    };
    const seq = record.seq,
      j = seq.length - 4;
    if (
      j < 3 ||
      seq[j - 3] !== "print" ||
      seq[j - 2] !== "(" ||
      seq[j + 2] !== ")" ||
      seq[j + 3] !== "@line" ||
      !ops.includes(seq[j]) ||
      !name.test(seq[j - 1]) ||
      !name.test(seq[j + 1]) ||
      seq[j - 1] === seq[j + 1]
    )
      return skip("End with a calculation on two different variables, like print(a // b). Use +, -, *, // or %.");
    const targets = tests.map((row) => Number(row[1]));
    if (tests.some(([, y]) => !/^(-)?\d+$/.test(editor.clean(y))) || !targets.every(finite))
      return skip("Give each example one integer output between −1,000,000,000 and 1,000,000,000.");
    let trace;
    try {
      trace = py.compile(
        editor.sourceFor([...seq.slice(0, j - 1), seq[j - 1], ",", seq[j + 1], ")", "@line"]),
      );
    } catch {
      return skip("Check that both variables are available in the last print statement.");
    }
    const xs = tests.map((t) => t[0]),
      probes = suggest(pool, xs);
    const values = [],
      allowed = [];
    for (const x of xs.concat(probes)) {
      const got = editor.observed(trace, x);
      const seen = editor.observed(record.original, x);
      if (got && /^-?\d+ -?\d+$/.test(got) && seen != null && got.split(" ").map(Number).every(finite)) {
        values.push(got.split(" ").map(Number));
        allowed.push(x);
      } else if (allowed.length < xs.length)
        return skip("Check example " + (allowed.length + 1) + ". The script must run and print one result from two small integers.");
    }
    const { trials, distinct, hits, truncated } = explore(values, targets);
    const solutions = [];
    for (const answer of hits) {
      const candidate = compileExpression(seq, j, answer.tree);
      if (!candidate.code) continue;
      let compiled;
      try {
        compiled = py.compile(candidate.code);
      } catch {
        continue;
      }
      if (!editor.passes(compiled, tests)) continue;
      const rule = { op: seq[j], tree: answer.tree };
      solutions.push({ ...candidate, origin: "search", rule, compiled });
      if (solutions.length >= 24) break;
    }
    return {
      trials,
      distinct,
      truncated,
      solutions,
      index: j,
      probes: allowed.slice(xs.length),
      pairs: values,
      inputs: allowed,
    };
  }
  function selectProbe(proposals, probes, original) {
    if (!proposals.length) return null;
    let best = null;
    for (const x of probes) {
      const actual = editor.observed(original, x);
      if (actual === null) continue;
      const outs = proposals.map((p) => editor.observed(p.compiled, x));
      if (outs.includes(null)) continue;
      const counts = new Map();
      for (const v of outs) counts.set(v, (counts.get(v) || 0) + 1);
      const balance = outs.length ** 2 - Array.from(counts.values()).reduce((t, n) => t + n * n, 0);
      if (!balance) continue;
      if (!best || balance > best.balance) best = { x, actual, counts, outs, balance };
    }
    return best;
  }
  function propose(src, tests, pool = []) {
    const record = editor.fix(src, tests);
    let skipped = null;
    const search = record.broken && !record.solutions.length
      ? formula(record, tests, pool, (reason) => { skipped = reason; })
      : null;
    const options = search
      ? search.solutions
      : record.broken
        ? record.solutions
        : editor.predict(src).filter((p) => editor.passes(p.compiled, tests));
    const probes = search
      ? search.probes
      : suggest(
          pool,
          tests.map((t) => t[0]),
        );
    const extra = record.broken ? options : options.concat([{ compiled: record.original }]);
    const probe = selectProbe(extra, probes, record.original);
    return { record, search, skipped, options, probe, probes };
  }
  function apply(src, tests, lesson) {
    validate(lesson.tree);
    if (!ops.includes(lesson.op)) throw Error("Unknown input operation.");
    const record = editor.inspect(src, tests);
    const options = [],
      seen = new Set(),
      seq = record.seq;
    for (let j = 1; j < seq.length - 1; j++) {
      if (
        seq[j] !== lesson.op ||
        !name.test(seq[j - 1]) ||
        !name.test(seq[j + 1]) ||
        seq[j - 1] === seq[j + 1]
      )
        continue;
      const edit = compileExpression(seq, j, lesson.tree);
      if (!edit.code || seen.has(edit.code)) continue;
      try {
        const compiled = py.compile(edit.code);
        const checks = tests.map(([x, y]) => editor.observed(compiled, x) === editor.clean(y));
        options.push({
          ...edit,
          origin: "memory",
          rule: lesson,
          compiled,
          valid: checks.every(Boolean),
          checks,
          position: j,
        });
        seen.add(edit.code);
      } catch {
        continue;
      }
      if (options.length >= 8) break;
    }
    const patch = record.broken ? options.find((t) => t.valid) || null : null;
    return { record, patch, options };
  }
  return { explore, selectProbe, suggest, formula, display, apply, propose, validate };
}
if (typeof module !== "undefined" && module.exports) module.exports = { createWorkshop };
