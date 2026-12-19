/* Browser-only exercise. In particular test a rule the new tab never generated itself. */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");
const { webkit } = require(process.env.MEND_WEBKIT_PACKAGE || "playwright");
const root = path.resolve(__dirname, "..");
const folder = path.join(root, "demo", "swing"),
  out = path.join(root, ".work", "swing");
const bytes = fs.readFileSync(path.join(folder, "tempo.swing.json"));
const expected = JSON.parse(fs.readFileSync(path.join(folder, "examples.json"), "utf8")).results.find(
  (r) => r.n === 3 && r.d === 2,
);
const url = pathToFileURL(path.join(folder, "index.html")).href;
fs.mkdirSync(out, { recursive: true });
async function run(engine, width, height) {
  const name = engine.name() + "-" + width;
  const browser = await engine.launch({ headless: true });
  const errors = [];
  async function fresh() {
    const p = await browser.newPage({
      viewport: { width, height },
      offline: true,
      acceptDownloads: true,
      reducedMotion: width < 600 ? "reduce" : "no-preference",
    });
    p.setDefaultTimeout(7500);
    p.on("request", (r) => {
      if (!r.url().startsWith("file:") && !r.url().startsWith("blob:")) errors.push(r.url());
    });
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(url);
    await p.waitForSelector("[data-do=learn]");
    return p;
  }
  let p;
  const click = (k) =>
    p
      .locator('[data-do="' + k + '"]:visible')
      .first()
      .click();
  const txt = (id) => p.locator(id).textContent();
  const capture = async (label) => {
    const delta = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert(delta <= 0, name + " " + label + " overflow " + delta);
    await p.screenshot({ path: path.join(out, name + "-" + label + ".png"), fullPage: true });
  };
  const download = async (k) => {
    const [d] = await Promise.all([p.waitForEvent("download"), click(k)]);
    const dest = path.join(out, name + "-" + d.suggestedFilename());
    await d.saveAs(dest);
    return dest;
  };
  try {
    p = await fresh();
    assert.equal(await p.locator("#rate option").count(), 72);
    assert.equal(await p.locator(".row").count(), 2);
    assert.match(await txt("#device"), /123,027/);
    assert.equal(await txt("#transport"), "10  /  0");
    await capture("start");
    await click("play");
    await p.waitForSelector("#play[aria-pressed=true]");
    await p.waitForFunction(() => document.querySelector("#step").textContent === "Tick 03");
    await click("soloA");
    await p.waitForSelector("[data-do=soloA][aria-pressed=true]");
    await click("play");
    await p.waitForSelector("#play[aria-pressed=false]");
    await click("all");
    await click("learn");
    assert.match(await txt("#story"), /7 \/ 7 passed/);
    await capture("mix");
    await click("audit");
    assert.match(await txt("#modal"), /185 pairs/);
    await click("close");
    const dest = await download("save");
    assert.deepEqual(fs.readFileSync(dest), bytes);
    await click("keep");
    assert.match(await txt("#device"), /Model off/);
    assert.equal(await txt("#step"), "Tick 02");
    assert.match(await txt("#transport"), /2  \/  3/);
    await capture("choice");
    await click("old");
    assert.match(await txt("#story"), /2 \/ 6 passed/);
    await capture("declined");
    await click("alt");
    assert.match(await txt("#story"), /6 \/ 6 passed/);
    await capture("done");
    assert.equal(fs.readFileSync(await download("python"), "utf8"), expected.transfer + "\n");
    await click("forget");
    assert.match(await txt("#modal"), /Without the edit/);
    await click("close");
    await p.close();
    p = await fresh();
    await p.setInputFiles("#upload", dest);
    await p.waitForSelector("[data-do=alt]");
    await click("alt");
    assert.match(await txt("#story"), /6 \/ 6 passed/);
    await click("restart");
    await p.setInputFiles("#upload", {
      name: "bad.json",
      mimeType: "application/json",
      buffer: Buffer.from('[[1,"<img>"]]'),
    });
    await p.waitForSelector("#notice:not([hidden])");
    await click("editor");
    await p.fill("#src-right", "import os\nprint(2)");
    await click("apply");
    assert((await txt("#editError")).length);
    await click("restore");
    await click("editor");
    const edit = await p.inputValue("#src-target");
    await p.fill("#src-target", edit.replaceAll("pulse", "my_tick"));
    await click("apply");
    await click("learn");
    await click("keep");
    await click("alt");
    assert.match(await txt("#story"), /my_tick/);
    await p.selectOption("#rate", "5-4");
    await click("learn");
    assert.match(await txt("#story"), /\* 5 \/\/ 4/);
    await click("keep");
    await click("alt");
    assert.match(await txt("#story"), /6 \/ 6 passed/);
    await p.selectOption("#rate", "3-2");
    await click("editor");
    const right = await p.inputValue("#src-right");
    await p.fill("#src-right", right.replace("* 3 // 2", "* 5 // 4"));
    await click("apply");
    await click("learn");
    assert.match(await txt("#story"), /No exchange/);
    await capture("failure");
    await click("restart");
    await click("about");
    assert.match(await txt("#modal"), /neural weights stay fixed/);
    assert.deepEqual(errors, []);
    console.log(name, "passed · sound, export, import, no memory, edits, controls");
  } finally {
    await browser.close();
  }
}
(async () => {
  for (const [b, w, h] of [
    [chromium, 1340, 878],
    [webkit, 390, 844],
    [chromium, 350, 780],
    [webkit, 960, 780],
  ])
    await run(b, w, h);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
