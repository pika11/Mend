/* Lexical edit generation. Never execute a string through the browser's JavaScript engine. */
"use strict";
function createMendEditor(net, py) {
  const MAX = 8;
  const same = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
  const clean = (s) =>
    String(s)
      .trimEnd()
      .split(/\r?\n/)
      .map((t) => t.trimEnd())
      .join("\n");
  function tokens(src) {
    const data = py.tokenize(src).tokens;
    return data.map((t, i) => {
      if (t.kind === "structure") {
        if (
          t.s === "\n" ||
          (t.s === "" && i && data[i - 1].kind !== "structure" && t.line === data[i - 1].line)
        )
          return "@line";
        return t.s ? "@up" : "@down";
      }
      if (t.kind === "string") {
        const raw = t.s.slice(1, -1);
        return raw.includes("'") ? t.s : "'" + raw + "'";
      }
      return t.s;
    });
  }
  function sourceFor(seq) {
    if (!seq || !seq.length || seq.length > 256) return null;
    let d = 0,
      line = [],
      out = [];
    const reset = () => {
      if (!line.length) return;
      let prev = "",
        s = "",
        afterSign = false;
      for (const token of line) {
        const unary =
          ["-", "+", "~"].includes(token) &&
          (!prev ||
            [
              "(",
              "[",
              ",",
              "=",
              "+",
              "-",
              "*",
              "//",
              "%",
              "**",
              "return",
              "if",
              "else",
              "elif",
            ].includes(prev));
        const joint =
          afterSign ||
          ["(", "[", "."].includes(prev) ||
          [")", "]", ",", ":", ".", "["].includes(token) ||
          (token === "(" &&
            /^[a-zA-Z_]/.test(prev) &&
            !["if", "elif", "and", "or", "not", "in", "else", "while", "for", "is"].includes(prev));
        s += (s && !joint ? " " : "") + token;
        prev = token;
        afterSign = unary;
      }
      out.push("    ".repeat(d) + s);
      line = [];
    };
    for (const s of seq) {
      if (s === "@line") {
        reset();
        continue;
      }
      if (s === "@up" || s === "@down") {
        if (line.length) return null;
        d += s === "@up" ? 1 : -1;
        if (d < 0 || d > 16) return null;
      } else if (s.startsWith("@")) return null;
      else line.push(s);
    }
    reset();
    return d || !out.length ? null : out.join("\n");
  }
  function close(ts, j, label) {
    const found = [];
    for (let d = 0; d < ts.length && found.length < 8; d++) {
      for (let i of d ? [j - d, j + d] : [j]) {
        if (i >= 0 && i < ts.length && net.kind(ts[i]) === label && !found.includes(ts[i]))
          found.push(ts[i]);
        if (found.length === 8) break;
      }
    }
    return found;
  }
  function literal(op, j, seq, known) {
    const prior = seq[j];
    if (!op.startsWith("@") || ["@line", "@up", "@down"].includes(op)) return op;
    if (/^@(var|num|text)[0-7]$/.test(op)) {
      const type = op.slice(0, -1);
      if (!known[type]) known[type] = close(seq, j, type);
      return known[type][+op.slice(-1)];
    }
    if (/^[0-9]+$/.test(prior)) {
      const value = +prior;
      if (op === "@inc") return String(value + 1);
      if (op === "@dec" && value) return String(value - 1);
      if (op === "@ten") return String(value * 10);
      if (op === "@tenth" && value % 10 === 0) return String(value / 10);
    }
    if (prior[0] === "'" && prior.endsWith("'")) {
      const s = prior.slice(1, -1);
      const value = {
        "@upper": s.toUpperCase(),
        "@lower": s.toLowerCase(),
        "@strip": s.trim(),
        "@title": s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()),
      }[op];
      if (typeof value === "string") return "'" + value + "'";
    }
    return null;
  }
  function expand(seq, j, [lhs, rhs]) {
    if (j < 0 || j >= seq.length || !same(seq.slice(j, j + lhs.length).map(net.kind), lhs)) return null;
    const lookup = Object.create(null),
      after = rhs.map((s) => literal(s, j, seq, lookup));
    if (after.some((v) => v == null)) return null;
    return [...seq.slice(0, j), ...after, ...seq.slice(j + lhs.length)];
  }
  function candidate(seq, base) {
    if (!seq || same(seq, base)) return null;
    const code = sourceFor(seq);
    if (!code) return null;
    try {
      const compiled = py.compile(code);
      if (!same(tokens(code), seq)) return null;
      return { seq, code, compiled };
    } catch {
      return null;
    }
  }
  function predict(src, limit = MAX) {
    const ts = tokens(src),
      items = [],
      seen = new Set();
    for (const item of net.rank(ts)) {
      const seq = expand(ts, item.position, item.rule);
      if (!seq) continue;
      const edit = candidate(seq, ts);
      if (!edit || seen.has(edit.code)) continue;
      items.push({
        ...edit,
        origin: "model",
        position: item.position,
        action: item.action,
        score: item.score,
      });
      seen.add(edit.code);
      if (items.length >= limit) break;
    }
    return items;
  }
  function observed(program, x, onError) {
    try {
      return clean(program.run(x).raw);
    } catch (error) {
      if (onError) onError(error.message);
      return null;
    }
  }
  function passes(program, tests) {
    return tests.every(([x, y]) => observed(program, x) === clean(y));
  }
  function inspect(src, tests) {
    if (!Array.isArray(tests) || !tests.length || tests.length > 12)
      throw Error("Give one to twelve checks.");
    if (
      tests.some(
        ([x, y]) =>
          typeof x !== "string" ||
          typeof y !== "string" ||
          !x.trim() ||
          !clean(y) ||
          x.length > 360 ||
          y.length > 512,
      )
    )
      throw Error("Fill in each short input and expected output.");
    const seen = new Set(tests.map(([x]) => x.replace(/\n+$/, "")));
    if (seen.size !== tests.length) throw Error("Use a different input on each row.");
    const original = py.compile(src);
    const checks = tests.map(([x, y]) => {
      const row = { x, y: clean(y) };
      row.actual = observed(original, x, (message) => { row.error = message; });
      return row;
    });
    return { src, seq: tokens(src), original, checks, broken: checks.some((r) => r.y !== r.actual) };
  }
  function fix(src, tests) {
    const record = inspect(src, tests);
    const list = record.broken ? predict(src) : [];
    const solutions = list.filter((p) => passes(p.compiled, tests));
    return { ...record, list, solutions, patch: solutions[0] || null };
  }
  return { tokens, sourceFor, expand, predict, passes, observed, inspect, fix, candidate, clean, net };
}
if (typeof module !== "undefined" && module.exports) module.exports = { createMendEditor };
