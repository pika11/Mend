/* Compare two short scripts using shared token context. Only the small interpreter runs submissions.
   All experimental answers and music are supplied by the caller. */
"use strict";
function createExchange(ed) {
  const { net } = ed,
    kind = net.kind;
  const code = JSON.stringify;
  const shape = (s) => ["@var", "@text", "@num"].includes(s);
  const known = new Set(net.rules.map((r) => code(r)));
  function guards(ts) {
    if (!ts.length || ts.length > 128) throw Error("Keep each script within 128 symbols.");
  }
  function gaps(ts) {
    const x = ["@start", "@start", ...ts.map(kind), "@end", "@end"];
    const out = new Map();
    for (let i = 0; i < ts.length; i++)
      for (let j = i; j <= Math.min(i + 6, ts.length); j++) {
        const tag = code([x[i], x[i + 1], x[j + 2], x[j + 3]]);
        if (!out.has(tag)) out.set(tag, []);
        out.get(tag).push({ i, j, sig: x.slice(i + 2, j + 2) });
      }
    return out;
  }
  function near(ts, i, label) {
    const collected = [];
    for (let d = 0; d < ts.length; d++)
      for (let j of d ? [i - d, i + d] : [i]) {
        if (j >= 0 && j < ts.length && kind(ts[j]) === label && !collected.includes(ts[j]))
          collected.push(ts[j]);
        if (collected.length === 8) return collected;
      }
    return collected;
  }
  function align(x, i, j, y, u, v) {
    const rename = new Map(),
      used = new Set(),
      support = [0, 0];
    for (let d = 0; d < 9; d++)
      for (let r = 0; r < 2; r++) {
        if (support[r] !== d) continue;
        const s = r ? j + d : i - 1 - d,
          t = r ? v + d : u - 1 - d;
        if (s < 0 || t < 0 || s >= x.length || t >= y.length) {
          if ((s < 0 && t < 0) || (s >= x.length && t >= y.length)) support[r] += 4.5;
          continue;
        }
        if (kind(x[s]) !== kind(y[t])) continue;
        if (shape(kind(x[s]))) {
          if (rename.has(y[t]) ? rename.get(y[t]) !== x[s] : used.has(x[s])) continue;
          rename.set(y[t], x[s]);
          used.add(x[s]);
        }
        support[r]++;
      }
    const evidence = Math.min(...support) + 0.45 * Math.max(...support);
    if (evidence < 4.5) return null;
    const fill = [];
    for (const w of y.slice(u, v)) {
      const type = kind(w);
      if (!shape(type)) {
        fill.push(w);
        continue;
      }
      if (!rename.has(w)) {
        const there = near(y, u, type),
          here = near(x, i, type);
        const n = there.indexOf(w);
        if (n < 0 || n >= here.length) return null;
        let sub = here[n];
        if (used.has(sub)) sub = here.find((f) => !used.has(f));
        if (!sub) return null;
        rename.set(w, sub);
        used.add(sub);
      }
      fill.push(rename.get(w));
    }
    return { evidence, fill };
  }
  function describe(seq, end) {
    let i = 0,
      j = seq.length,
      k = end.length;
    while (i < Math.min(j, k) && seq[i] === end[i]) i++;
    while (i < j && i < k && seq[j - 1] === end[k - 1]) {
      j--;
      k--;
    }
    if (i >= seq.length || (i === j && i === k) || Math.max(j - i, k - i) > 10) return null;
    const old = seq.slice(i, j).map(kind),
      after = [];
    for (const value of end.slice(i, k)) {
      const label = kind(value);
      if (!shape(label)) {
        after.push(value);
        continue;
      }
      const n = near(seq, i, label).indexOf(value);
      if (n < 0) return null;
      after.push(label + n);
    }
    const rule = [old, after];
    if (code(ed.expand(seq, i, rule)) !== code(end)) return null;
    const sides = [seq.slice(Math.max(i - 6, 0), i).map(kind), seq.slice(j, j + 6).map(kind)];
    return { i, j, k, rule, sides };
  }
  function pairs(a, b, learned = true) {
    const x = a.seq,
      y = b.seq;
    guards(x);
    guards(y);
    const aid = learned ? net.forward(net.profile(x)) : null;
    const saliency = x.map((_, j) =>
      aid ? Math.max(...aid.subarray(net.count * j, net.count * (j + 1))) : 0,
    );
    const max = Math.max(...saliency);
    const first = gaps(x),
      second = gaps(y),
      edits = new Map();
    let compared = 0;
    const depth = (s) => s.reduce((n, t) => n + Number(t === "@up") - Number(t === "@down"), 0);
    const correct = b.checks.filter((r) => r.actual === r.y).length;
    for (const [ctx, list] of first) {
      if (!second.has(ctx)) continue;
      for (const { i, j, sig: p } of list)
        for (const { i: u, j: v, sig: q } of second.get(ctx)) {
          if (++compared > 48000) throw Error("These programs are too repetitive for the local search.");
          if (!p.length && !q.length) continue;
          if (
            p.length &&
            q.length &&
            (p[0] === q[0] || p[p.length - 1] === q[q.length - 1]) &&
            !(p.length === 1 && q.length === 1 && shape(p[0]))
          )
            continue;
          if (depth(p) !== depth(q)) continue;
          const join = align(x, i, j, y, u, v);
          if (!join) continue;
          const seq = [...x.slice(0, i), ...join.fill, ...x.slice(j)];
          const change = describe(x, seq);
          if (!change || known.has(code(change.rule))) continue;
          const { rule } = change;
          const weight =
            join.evidence * 0.62 +
            correct * 0.19 +
            0.55 * Math.max(-6, saliency[change.i] - max) -
            0.31 * (rule[0].length + rule[1].length);
          const key = code([change.i, rule]);
          if (!edits.has(key) || edits.get(key).weight < weight)
            edits.set(key, { seq, weight, change, from: [u, v], to: [i, j] });
        }
    }
    const ordered = [...edits.values()].sort((l, r) => r.weight - l.weight || l.change.i - r.change.i);
    const seen = new Set([a.seq, b.seq, ...(a.list || []).map((t) => t.seq)].map((t) => code(t)));
    const options = [];
    for (const record of ordered.slice(0, 256)) {
      const name = code(record.seq);
      if (seen.has(name)) continue;
      const item = ed.candidate(record.seq, x);
      if (!item) continue;
      seen.add(name);
      options.push({ ...record, ...item });
      if (options.length >= 8) break;
    }
    return { compared, proposed: edits.size, options };
  }

  function learn(left, right, tests, learned = true) {
    const check = (s) => {
      const item = ed.inspect(s, tests);
      guards(item.seq);
      if (!item.broken) throw Error("Both practice scripts must fail at least one check.");
      if (!item.checks.some((r) => r.actual !== null))
        throw Error("Each script needs at least one usable answer.");
      item.list = learned ? ed.predict(s) : [];
      item.solutions = item.list.filter((opt) => ed.passes(opt.compiled, tests));
      return item;
    };
    const a = check(left),
      b = check(right);
    if (code(a.seq) === code(b.seq)) throw Error("The two practice scripts must differ.");
    const result = pairs(a, b, learned);
    const accepted = result.options.filter((v) => ed.passes(v.compiled, tests));
    return { ...result, a, b, accepted, patch: accepted[0] || null };
  }

  function writeLesson(patch) {
    if (!patch || !patch.change) throw Error("No transferable change.");
    const { rule, sides } = patch.change;
    if (known.has(code(rule))) throw Error("Edit already in the menu.");
    return code([1, rule, sides]);
  }
  function readLesson(text) {
    if (typeof text !== "string" || text.length > 1024) throw Error("Use a small .swing.json file.");
    const data = JSON.parse(text);
    const issue = () => {
      throw Error("This file does not describe a supported change.");
    };
    if (!Array.isArray(data) || data.length !== 3 || data[0] !== 1) issue();
    const [, rule, sides] = data;
    if (
      [rule, sides].some((v) => !Array.isArray(v) || v.length !== 2 || v.some((q) => !Array.isArray(q)))
    )
      issue();
    if (
      sides.some((g) => g.length > 6) ||
      rule.some((g) => g.length > 10) ||
      !rule.flat().length ||
      known.has(code(rule))
    )
      issue();
    for (const s of [...rule[0], ...sides.flat()]) {
      if (typeof s !== "string" || !s || s === "<pad>" || kind(s) !== s) issue();
    }
    for (const s of rule[1]) {
      if (
        typeof s !== "string" ||
        !s ||
        s === "<pad>" ||
        !((kind(s) === s && !shape(s)) || /^@(var|num|text)[0-7]$/.test(s))
      )
        issue();
    }
    return { rule, sides };
  }

  // Rank contexts without neural scores. This function makes no model inference calls.
  function similarity(one, two) {
    let result = 0;
    for (let z = 0; z < 2; z++) {
      const a = z ? one[z] : [...one[z]].reverse(),
        b = z ? two[z] : [...two[z]].reverse();
      let run = true;
      for (let j = 0; j < Math.min(a.length, b.length); j++) {
        if (a[j] === b[j]) result += (run ? 1 : 0.15) / (1 + j * 0.45);
        else run = false;
      }
      if (a.length === b.length && a.length < 6 && run) result += 0.5;
    }
    return result;
  }
  function propose(text, src, tests) {
    const rec = ed.inspect(src, tests);
    guards(rec.seq);
    if (!text) return { ...rec, options: [], patch: null };
    const { rule, sides } = readLesson(text);
    const labels = rec.seq.map(kind),
      options = [],
      found = new Set();
    for (let i = 0; i < rec.seq.length; i++) {
      const next = ed.expand(rec.seq, i, rule);
      if (!next) continue;
      const item = ed.candidate(next, rec.seq);
      if (!item || found.has(item.code)) continue;
      const change = describe(rec.seq, next);
      if (!change || code(change.rule) !== code(rule)) continue;
      found.add(item.code);
      const j = i + rule[0].length;
      const weight = similarity([labels.slice(Math.max(0, i - 6), i), labels.slice(j, j + 6)], sides);
      options.push({ ...item, weight, change });
    }
    options.sort((l, r) => r.weight - l.weight || l.change.i - r.change.i);
    const limited = options.slice(0, 8);
    return {
      ...rec,
      options: limited,
      patch: rec.broken ? limited.find((z) => ed.passes(z.compiled, tests)) || null : null,
    };
  }
  function inquire(text, src, tests, probes) {
    const trial = propose(text, src, tests);
    const fit = trial.options.find((p) => ed.passes(p.compiled, tests));
    if (!trial.broken && fit) {
      const seen = new Set(tests.map(([x]) => x));
      for (const x of probes.slice(0, 32)) {
        if (seen.has(x)) continue;
        const old = ed.observed(trial.original, x),
          alt = ed.observed(fit.compiled, x);
        if (old !== null && alt !== null && old !== alt) return { ...trial, question: { x, old, alt } };
      }
    }
    return { ...trial, question: null };
  }
  function apply(text, src, tests) {
    return propose(text, src, tests);
  }
  return { learn, apply, inquire, writeLesson, readLesson, describe, pairs };
}
if (typeof module !== "undefined" && module.exports) module.exports = { createExchange };
