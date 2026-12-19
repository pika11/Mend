/* Author-supplied scripts and answers. No task names or constants enter the exchange algorithm. */
"use strict";
function swingTasks(n = 3, d = 2) {
  if (![n, d].every((v) => Number.isInteger(v) && v >= 1 && v <= 9) || n === d)
    throw Error("Choose two different digits from one to nine.");
  const left = "tick, shift, beats = map(int, input().split())\nprint((tick + shift) % beats)";
  const right =
    "t, offset, width = map(int, input().split())\nprint((t * " +
    n +
    " // " +
    d +
    " + offset) % (width - 1))";
  const target =
    "pulse, origin, frames = map(int, input().split())\nframe = (pulse + origin) % frames\nprint(frame)";
  // Count complete groups and carry the fractional part forward as a phase accumulator.
  const steps = [0];
  let position = 0,
    rest = 0;
  for (let t = 0; t < 1024; t++) {
    rest += n;
    while (rest >= d) {
      rest -= d;
      position++;
    }
    steps.push(position);
  }
  const answer = (t, s, w) => {
    if (![t, s, w].every(Number.isInteger) || t < 0 || t >= steps.length || w < 1 || s < 0)
      throw Error("Invalid step.");
    return (steps[t] + s) % w;
  };
  const convert = (xs) => xs.map((row) => [row.join(" "), String(answer(...row))]);
  const tests = convert([
    [1, 2, 8],
    [2, 0, 8],
    [8, 3, 8],
    [12, 6, 16],
    [7, 1, 12],
    [19, 0, 16],
    [0, 7, 8],
  ]);
  const transfer = convert([
    [0, 1, 8],
    [0, 5, 12],
  ]);
  const probes = Array.from({ length: 32 }, (_, i) => [i + 1, 0, 16].join(" "));
  const verify = convert([
    [0, 2, 8],
    [3, 1, 4],
    [6, 5, 16],
    [17, 4, 12],
    [27, 3, 8],
    [64, 0, 16],
  ]);
  return { n, d, left, right, target, tests, transfer, probes, verify, answer };
}
if (typeof module !== "undefined" && module.exports) module.exports = { swingTasks };
