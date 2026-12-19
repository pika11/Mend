"use strict";
const path = require("node:path");
const { execFileSync } = require("node:child_process");
module.exports = JSON.parse(execFileSync(process.env.PYTHON || "python3",
  ["-I", "-S", path.resolve(__dirname, "../tools/build.py"), "--packet"],
  { encoding: "utf8", maxBuffer: 512 * 1024 }
));
