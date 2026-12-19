"use strict";

const { execFile } = require("node:child_process");
const path = require("node:path");

function invoke(command, prefix, data) {
  const body = JSON.stringify(data);
  if (Buffer.byteLength(body) > 98304)
    return Promise.reject(new Error("Shorten the input or clear some lessons."));
  return new Promise((resolve, reject) => {
    const args = [...prefix, "-I", "-S", "-B", "-X", "utf8", path.join(__dirname, "engine.py")];
    const child = execFile(
      command,
      args,
      {
        cwd: __dirname,
        encoding: "utf8",
        windowsHide: true,
        shell: false,
        timeout: 12000,
        maxBuffer: 524288,
      },
      (error, stdout) => {
        if (error) {
          const failure = new Error(
            error.killed
              ? "The local editor took too long. Try a shorter script."
              : "Use Python 3.9 or newer. Set Mend’s Python Path to a trusted local interpreter.",
          );
          failure.code = error.code;
          reject(failure);
          return;
        }
        try {
          const response = JSON.parse(stdout);
          if (!response.ok) reject(new Error(response.error || "Check the script."));
          else resolve(response.result);
        } catch (_) {
          reject(new Error("Unexpected response from the local editor."));
        }
      },
    );
    child.stdin.on("error", () => {}); // The process callback handles early exit.
    child.stdin.end(body);
  });
}

async function call(request, configured = "") {
  if (configured) {
    if (!path.isAbsolute(configured)) throw new Error("Mend’s Python Path must be an absolute path.");
    return invoke(configured, [], request);
  }
  if (process.platform === "win32") {
    try {
      return await invoke("py", ["-3"], request);
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
    }
    return invoke("python", [], request);
  }
  return invoke("python3", [], request);
}

module.exports = { call };
