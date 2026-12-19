/* Offline end-to-end checks. The download is opened in a separate browser context. */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");
const { webkit } = require(process.env.MEND_WEBKIT_PACKAGE || "playwright");
const root = path.resolve(__dirname, ".."),
  out = path.join(root, ".work", "mend");
const dir = path.join(root, "demo", "mend");
const url = pathToFileURL(path.join(dir, "index.html")).href;
const rule = fs.readFileSync(path.join(dir, "sheets.mend.json"));
const expected = JSON.parse(fs.readFileSync(path.join(dir, "example.json"), "utf8"));
fs.mkdirSync(out, { recursive: true });

async function check(engine, width, height) {
  const browser = await engine.launch({ headless: true });
  const errors = [],
    tag = engine.name() + "-" + width;
  const page = async () => {
    const p = await browser.newPage({
      viewport: { width, height },
      reducedMotion: "reduce",
      offline: true,
      acceptDownloads: true,
    });
    p.on("request", (r) => {
      if (!r.url().startsWith("file:") && !r.url().startsWith("blob:")) errors.push(r.url());
    });
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(7500);
    await p.goto(url);
    await p.waitForSelector(".answer");
    return p;
  };
  try {
    let p = await page();
    const get = (id) => p.textContent(id),
      click = (id) => p.click(id);
    const capture = async (name) => {
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 0, "Overflow " + tag + " " + overflow);
      await p.screenshot({ path: path.join(out, tag + "-" + name + ".png"), fullPage: true });
    };
    const fetchFile = async (id) => {
      const [d] = await Promise.all([p.waitForEvent("download"), click(id)]);
      const dest = path.join(out, tag + "-" + d.suggestedFilename());
      await d.saveAs(dest);
      return fs.readFileSync(dest);
    };
    const validate = async (passed) => {
      await click("#grid");
      await p.waitForSelector('#checked[data-done="true"]');
      assert.equal(await get("#checked"), passed);
      await click("#close");
    };
    assert.equal(await get("#headline"), "1 photo. 4 slots.");
    assert.equal(await get("#summary"), "1 of 3 pass");
    await capture("opening");
    await click("#why");
    assert.match(await get("#inside"), /5,741 expressions/);
    assert.match(await get("#inside"), /\(images \+ 2\) \/\/ slots/);
    assert.equal(await p.locator("#inside details").count(), 9);
    await capture("search");
    await click("#close");
    await click('[data-value="0"]');
    assert.equal(await get("#summary"), "4 of 4 pass");
    assert.match(await get("#source"), /\(images \+ 2\)/);
    await click("#grid");
    await p.waitForSelector('#checked[data-done="true"]');
    assert.match(await get("#inside"), /Input 0 1 gives 2\. Expected 0/);
    const opposite = await get("#checked");
    await capture("failure");
    await click("#change");
    await click('[data-value="1"]');
    assert.equal(await get("#summary"), "4 of 4 pass");
    await capture("chosen");
    await validate("100,050 of 100,050 passed.");
    await click("#keep");
    assert.equal(await get("#size"), "112 bytes");
    await capture("memory");
    const data = await fetchFile("#save");
    assert.deepEqual(data, rule);
    await click("#next");
    assert.match(await get("#attribution"), /Neural editor off/);
    await click("#without");
    assert.equal(await get("#summary"), "1 of 3 pass");
    assert.equal(await get("#headline"), "A van too few.");
    await capture("without");
    await click("#with");
    assert.equal(await get("#summary"), "3 of 3 pass");
    await capture("hire");
    await validate("74,016 of 74,016 passed.");
    const code = await fetchFile("#export");
    assert.equal(code.toString(), expected.transferred.code + "\n");
    await click("#next");
    assert.equal(await get("#summary"), "3 of 3 pass");
    assert.match(await get("#conclusion"), /break 2 of 3/);
    assert.equal(await p.locator("#source .add").count(), 0);
    await capture("rejected");
    await click("#detail");
    assert.match(await get("#inside"), /1\/3 pass/);
    await click("#close");
    await click("#next");
    assert.match(await get("#source .add"), /height < minimum/);
    await capture("height");
    await click("#again");
    await click("#reset");
    assert.equal(await get("#size"), "Memory");
    await p.close();
    p = await page();
    assert.equal(await get("#size"), "Memory");
    await click("#vault");
    const upload = (buffer) =>
      p.setInputFiles("#upload", { name: "saved.mend.json", mimeType: "application/json", buffer });
    await upload(Buffer.from(data.toString().replace("[1,4,1]", "[1,4,0]")));
    await p.waitForSelector('#inside [role="alert"]:not(:empty)');
    assert.match(await get("#inside"), /fails one of its saved checks/);
    assert.equal(await p.locator("#accept").count(), 0);
    await upload(Buffer.from("a".repeat(4097)));
    assert.match(await get("#inside"), /4,096/);
    await upload(data);
    await click("#accept");
    assert.equal(await get("#size"), "112 bytes");
    await click('[data-job="rides"]');
    assert.equal(await get("#summary"), "3 of 3 pass");
    await click("#edit");
    const renamed = expected.transferred.code
      .replace("-(riders // -seats)", "riders // seats")
      .replaceAll("riders", "boxes")
      .replaceAll("seats", "capacity")
      .replaceAll("fare", "cost");
    await p.fill("#python", renamed);
    await click("#apply");
    assert.match(await get("#source .add"), /boxes \/\/ -capacity/);
    assert.equal(await get("#summary"), "3 of 3 pass");
    await capture("custom");
    await click("#vault");
    await click("#forget");
    assert.equal(await get("#summary"), "1 of 3 pass");
    await click("#edit");
    await p.fill("#python", "import os\nprint('x')");
    await click("#go");
    assert.ok((await get("#err")).length > 0);
    await p.fill("#python", "n = int(input())\nprint(n - 1)");
    await p.locator(".row button").last().click();
    for (const [i, s] of ["5", "6", "0", "1"].entries()) await p.locator(".row textarea").nth(i).fill(s);
    await click("#go");
    assert.equal(await get("#summary"), "2 of 2 pass");
    assert.match(await get("#source .add"), /n \+ 1/);
    await click("#about");
    assert.match(await get("#inside"), /123,027/);
    await p.keyboard.press("Escape");
    assert.deepEqual(errors, []);
    console.log(
      tag,
      "offline, transfer, refusal, imports, fresh context, extra checks and custom code passed.",
      opposite,
    );
  } finally {
    await browser.close();
  }
}
(async () => {
  for (const [engine, width, height] of [
    [chromium, 1330, 848],
    [webkit, 375, 780],
    [chromium, 320, 640],
    [webkit, 996, 742],
  ])
    await check(engine, width, height);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
