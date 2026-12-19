"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const render = () => {
  const read = (name) => fs.readFileSync(path.join(__dirname, name), "utf8");
  const id = crypto.randomBytes(18).toString("base64");
  return read("panel.html")
    .replaceAll("__NONCE__", id)
    .replace("__STYLE__", () => read("panel.css"))
    .replace("__CODE__", () => read("panel.js"));
};
const before =
  "# Studio A · 90 seconds per take\n# Count only full minutes. Five takes should give 7.\ntakes = int(input())\nprint(takes)  # minutes\n";
const after = before.replace("print(takes)", "print(takes * 3 // 2)");
const target =
  "# Studio B · each clip lasts 90 seconds\n# Seven clips should give 10 full minutes.\nclips=int(input())\nprint(clips)  # whole minutes\n";

function patched(source, change) {
  const { start, stop, replacement, removed, line, column, before, after } = change;
  if (
    ![start, stop, line, column].every(Number.isSafeInteger) ||
    line < 0 ||
    column < 0 ||
    start < 0 ||
    start > stop ||
    stop > source.length ||
    source.slice(start, stop) !== removed ||
    typeof replacement !== "string" ||
    (!change.block && /[\r\n]/.test(removed + replacement))
  )
    throw new Error("Unexpected change.");
  const updated = source.slice(0, start) + replacement + source.slice(stop);
  const prior = source.slice(0, start).split("\n");
  if (
    prior.length !== line + 1 ||
    prior.at(-1).length !== column ||
    (change.block
      ? removed !== before ||
        replacement !== after ||
        Math.max(removed.length, replacement.length) > 256
      : source.split(/\r?\n/)[line] !== before || updated.split(/\r?\n/)[line] !== after)
  ) {
    throw new Error("The preview no longer matches the source.");
  }
  return updated;
}

module.exports = { before, after, target, render, patched };
