"use strict";
// Standalone rendering test for the VS Code webview. Host behavior is checked separately.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { webkit } = require(process.env.MEND_WEBKIT_PACKAGE || "playwright");
const view = require("../extension/view");
const runner = require("../extension/runner");
const out = path.resolve(__dirname, "../.work/panel");
fs.mkdirSync(out, { recursive: true });

async function run(engine, width, light, lesson, example, secondary) {
  const tag = engine.name() + "-" + width;
  const browser = await engine.launch({ headless: true });
  const errors = [];
  try {
    const p = await browser.newPage({ viewport: { width, height: 804 }, offline: true });
    p.setDefaultTimeout(5000);
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("request", (r) => errors.push(r.url()));
    await p.evaluate(() => {
      window.events = [];
      window.acquireVsCodeApi = () => ({
        postMessage(msg) {
          window.events.push(msg);
        },
      });
    });
    const html = view.render();
    assert.ok(!html.includes("__NONCE__"));
    await p.setContent(
      light
        ? html
            .replace("<body>", '<body class="vscode-light">')
            .replace(
              ":root {",
              ":root { --vscode-editor-background:#fbfaf7;--vscode-editor-foreground:#24221f;--vscode-descriptionForeground:#535550;",
            )
        : html,
    );
    const last = () => p.evaluate(() => window.events.at(-1));
    assert.equal((await last()).type, "ready");
    const send = async (state) => {
      await p.evaluate((s) => window.postMessage(s, "*"), state);
      await p.waitForFunction(
        (name) => document.querySelector("#file").textContent === name,
        state.file,
      );
    };
    const capture = async (label) => {
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert(overflow <= 0, tag + " overflow by " + overflow);
      await p.screenshot({ path: path.join(out, tag + "-" + label + ".png"), fullPage: true });
    };
    const click = async (selector) => p.locator(selector).first().click();
    const main = {
      generation: 2,
      progress: false,
      mode: "model",
      message: "",
      warning: false,
      file: "studio.py",
      stale: false,
      capture: false,
      canTeach: false,
      canRemember: false,
      guide: "start",
      offer: true,
      examined: example.count,
      changes: example.patches,
      lessons: [],
    };
    await send(main);
    await capture("start");
    await click("[data-action=demoLearn]");
    assert.equal((await last()).type, "demoLearn");
    const lessons = [
      {
        title: lesson.title,
        bytes: Buffer.byteLength(JSON.stringify(lesson.example)),
        outside: lesson.outside,
      },
    ];
    await send({
      ...main,
      guide: "learned",
      generation: 3,
      file: "learned.py",
      message: "Learned from your change. Only this session can use it.",
      offer: false,
      changes: [],
      lessons,
    });
    await click("[data-action=transfer]");
    assert.equal((await last()).type, "transfer");
    const review = {
      ...main,
      guide: "transfer",
      file: "duration.py",
      generation: 4,
      mode: "lessons",
      offer: false,
      changes: secondary.patches,
      lessons,
    };
    await send(review);
    await capture("transfer");
    assert.match(await p.locator("#diff .new").innerText(), /clips \* 3 \/\/ 2/);
    await click('[data-pick="1"]');
    await click("#apply");
    assert.deepEqual(await last(), { type: "apply", generation: 4, index: 1 });
    await click('[data-mode="model"]');
    assert.equal((await last()).mode, "model");
    await click("[data-action=remove]");
    assert.equal((await last()).type, "remove");
    await click("#reset");
    assert.equal((await last()).type, "forget");
    await send({
      ...review,
      generation: 5,
      file: "<b>file.py</b>",
      guide: "",
      lessons: [{ title: "<i>data only</i>", bytes: 55 }],
      changes: [
        {
          line: 1,
          column: 4,
          before: '    text = "<b>word</b>"\n',
          after: '    text = "hello"\n',
          removed: '    text = "<b>word</b>"\n',
          replacement: '    text = "hello"\n',
          memory: null,
          block: true,
        },
      ],
    });
    assert.equal(await p.locator("#file b,#diff b,#lessons i").count(), 0);
    await click("[data-action=capture]");
    assert.equal((await last()).type, "capture");
    await send({
      ...main,
      generation: 6,
      offer: false,
      changes: [],
      guide: "",
      capture: true,
      canTeach: true,
      stale: true,
      file: "updated.py",
    });
    await click("[data-action=learn]");
    assert.equal((await last()).type, "learn");
    assert.deepEqual(errors, []);
    console.log(tag, "PASS");
  } finally {
    await browser.close();
  }
}

(async () => {
  const example = await runner.call({ op: "suggest", source: view.before });
  const l = await runner.call({ op: "learn", before: view.before, source: view.after });
  const second = await runner.call({
    op: "suggest",
    source: view.target,
    examples: [l.example],
    mode: "lessons",
  });
  for (const setup of [
    [chromium, 430, false],
    [chromium, 285, true],
    [webkit, 640, true],
  ])
    await run(...setup, l, example, second);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
