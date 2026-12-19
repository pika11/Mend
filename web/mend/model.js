/* Local int8 weights and public edit rules. No external dependencies or network calls. */
"use strict";
function readMendNetwork(packet) {
  const D = 64,
    M = packet.rules.length;
  if (M !== 211 || packet.shape[0] !== packet.vocabulary.length)
    throw Error("This model needs a different editor.");
  const vocab = new Map(packet.vocabulary.map((s, i) => [s, i]));
  const layers = Object.create(null);
  for (const [key, [shape, encoded]] of Object.entries(packet.network)) {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    const rows = shape.length > 1 ? shape[0] : 1,
      length = shape.reduce((a, b) => a * b);
    if (bytes.length !== length + 4 * rows) throw Error("Incomplete parameters.");
    const scales = new DataView(bytes.buffer),
      values = new Int8Array(bytes.buffer, 4 * rows);
    const weights = new Float32Array(length),
      stride = length / rows;
    for (let i = 0; i < rows; i++) {
      const f = scales.getFloat32(4 * i, true);
      if (!(f > 0 && isFinite(f))) throw Error("Invalid scale.");
      for (let j = i * stride; j < (i + 1) * stride; j++) weights[j] = f * values[j];
    }
    layers[key] = weights;
  }
  const kind = (s) =>
    vocab.has(s) ? s : /^[a-zA-Z_]/.test(s) ? "@var" : /^[0-9]/.test(s) ? "@num" : "@text";
  const bit = (n) => Math.min(9, 32 - Math.clz32(Math.max(1, n)));
  function profile(sequence) {
    const next = new Map(),
      total = new Map(),
      num = new Map(),
      names = new Map(),
      prev = new Map(),
      ahead = [];
    for (let i = sequence.length - 1; i >= 0; i--) {
      const t = sequence[i];
      ahead[i] = next.has(t) ? bit(next.get(t) - i) : 0;
      next.set(t, i);
      total.set(t, 1 + (total.get(t) || 0));
    }
    let line = 0,
      column = 0,
      depth = 0;
    return sequence.map((t, i) => {
      const label = kind(t);
      if (["@var", "@num", "@text"].includes(label) && !names.has(t))
        names.set(t, Math.min(33, names.size + 1));
      num.set(t, 1 + (num.get(t) || 0));
      if (t === "@down") depth = Math.max(0, depth - 1);
      const v = [
        vocab.get(label),
        names.get(t) || 0,
        Math.min(16, num.get(t)),
        Math.min(16, total.get(t)),
        prev.has(t) ? bit(i - prev.get(t)) : 0,
        ahead[i],
        Math.min(11, t.length),
        Math.min(11, line),
        Math.min(17, column),
        Math.min(9, depth),
      ];
      prev.set(t, i);
      column++;
      if (t === "@line") {
        line++;
        column = 0;
      }
      if (t === "@up") depth++;
      return v;
    });
  }
  function layerNorm(x, name) {
    const w = layers[name + ".weight"],
      b = layers[name + ".bias"],
      out = new Float32Array(x.length);
    for (let j = 0; j < x.length; j += D) {
      let s = 0,
        z = 0;
      for (let k = j; k < j + D; k++) {
        s += x[k];
        z += x[k] * x[k];
      }
      const mean = s / D,
        inv = 1 / Math.sqrt(Math.max(0, z / D - mean * mean) + 1e-5);
      for (let k = 0; k < D; k++) out[j + k] = (x[j + k] - mean) * inv * w[k] + b[k];
    }
    return out;
  }
  function gelu(x) {
    // Abramowitz and Stegun, 7.1.26. Approximate the normal CDF via erf.
    const a = Math.abs(x) * Math.SQRT1_2,
      t = 1 / (1 + 0.3275911 * a);
    const poly =
      ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
    const half = 0.5 * poly * Math.exp(-a * a);
    return x * (x >= 0 ? 1 - half : half);
  }
  function dot(x, w, a, b, n) {
    let z = 0;
    for (let i = 0; i < n; i += 4) {
      z +=
        x[a + i] * w[b + i] +
        x[a + i + 1] * w[b + i + 1] +
        x[a + i + 2] * w[b + i + 2] +
        x[a + i + 3] * w[b + i + 3];
    }
    return z;
  }
  function residual(x, i) {
    const base = "layers." + i;
    const z = layerNorm(x, base + ".norm"),
      v = new Float32Array(x.length + 4 * D);
    v.set(z, 2 * D);
    const wc = layers[base + ".conv.weight"],
      bc = layers[base + ".conv.bias"],
      w = layers[base + ".out.weight"],
      b = layers[base + ".out.bias"];
    const h = new Float32Array(D);
    for (let a = 0; a < x.length; a += D) {
      for (let j = 0; j < D; j++) h[j] = gelu(dot(v, wc, a, j * 5 * D, 5 * D) + bc[j]);
      for (let j = 0; j < D; j++) x[a + j] += dot(h, w, 0, j * D, D) + b[j];
    }
    return x;
  }
  const prior = new Float32Array(packet.prior),
    lhs = packet.rules.map((r) => r[0][0]);
  function forward(features) {
    if (!features.length || features.length > 256) throw Error("Use one to 256 tokens.");
    const embed = layers["features.weight"],
      size = features.length;
    let x = new Float32Array(D * size);
    for (let i = 0; i < size; i++) {
      let offset = 0;
      const row = features[i];
      for (let j = 0; j < packet.shape.length; j++) {
        const u = row[j];
        if (!Number.isInteger(u) || u < 0 || u >= packet.shape[j])
          throw Error("Invalid token features.");
        for (let k = 0; k < D; k++) x[i * D + k] += embed[(offset + u) * D + k];
        offset += packet.shape[j];
      }
    }
    x = layerNorm(x, "input_norm");
    for (let j = 0; j < 3; j++) x = residual(x, j);
    x = layerNorm(x, "out_norm");
    const w = layers["score.weight"],
      b = layers["score.bias"];
    const output = new Float32Array(size * M).fill(-10000);
    for (let i = 0; i < size; i++) {
      const tag = packet.vocabulary[features[i][0]];
      for (let j = 0; j < M; j++) {
        if (!lhs[j] || lhs[j] === tag) output[M * i + j] = dot(x, w, D * i, D * j, D) + b[j] + prior[j];
      }
    }
    return output;
  }
  function ranking(scores, limit = 128) {
    const ids = [];
    for (let i = 0; i < scores.length; i++) if (scores[i] > -100) ids.push(i);
    ids.sort((x, y) => scores[y] - scores[x] || x - y);
    return ids.slice(0, limit);
  }
  function rank(sequence) {
    const scores = forward(profile(sequence));
    return ranking(scores).map((id) => ({
      position: Math.floor(id / M),
      action: id % M,
      score: scores[id],
      rule: packet.rules[id % M],
    }));
  }
  return { kind, profile, forward, rank, ranking, count: M, rules: packet.rules };
}
if (typeof module !== "undefined" && module.exports) module.exports = { readMendNetwork };
