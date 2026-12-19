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
    assert.equal(await p.locator("#art .stamp").count(), 0);
    assert.equal(await p.locator("#grid.primary").count(), 1);
    // Closing an incomplete check must not leave a result or interrupt the next check.
    await p.evaluate(() => {
      document.querySelector("#grid").click();
      document.querySelector("dialog").close();
    });
    assert.equal(await get("#range"), "");
    await click("#grid");
    await p.waitForSelector('#checked[data-done="true"]');
    assert.match(await get("#inside"), /Input 0 1 gives 2\. Expected 0/);
    assert.match(await get("#inside"), /For 0 photos and 1 slot/);
    const opposite = await get("#checked");
    assert.equal(opposite, "18,991 of 100,050 passed.");
    await capture("failure");
    await click("#close");
    assert.match(await get("#range"), /18,991 of 100,050/);
    assert.match(await get("#prompt"), /0 photos.*2 sheets/);
    assert.equal(await p.locator("#revise.primary").count(), 1);
    assert.equal(await p.locator("#art .stamp").count(), 0);
    await click("#grid");
    await click("#change");
    await click('[data-value="1"]');
    assert.equal(await get("#summary"), "4 of 4 pass");
    assert.equal(await get("#range"), "");
    await capture("chosen");
    await validate("100,050 of 100,050 passed.");
    assert.match(await get("#range"), /1 sheet.*100,050 of 100,050/);
    assert.match(await get("#range"), /0 sheets.*18,991 of 100,050/);
    assert.equal(await p.locator("#keep.primary").count(), 1);
    await click("#keep");
    assert.equal(await get("#size"), "112 bytes");
    assert.equal(await get("#notice"), "");
    await capture("memory");
    const data = await fetchFile("#save");
    assert.deepEqual(data, rule);
    await click("#next");
    assert.match(await get("#attribution"), /Neural editor off/);
    assert.equal(await get("#range"), "");
    await click("#without");
    assert.equal(await get("#summary"), "1 of 3 pass");
    assert.equal(await get("#headline"), "A van too few.");
    await capture("without");
    await click("#with");
    assert.equal(await get("#summary"), "3 of 3 pass");
    await capture("hire");
    await validate("74,016 of 74,016 passed.");
    assert.match(await get("#range"), /74,016 of 74,016/);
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
    await click('[data-value="0"]');
    assert.equal(await get("#range"), "");
    await click("#custom");
    assert.match(await get("#guide"), /print\(a \/\/ b\)/);
    await click("#check");
    assert.match(await get("#original"), /0 of 2/);
    assert.ok(await p.locator("#original").evaluate((summary) =>
      summary.getBoundingClientRect().bottom <= document.querySelector(".program .actions").getBoundingClientRect().top,
    ), "The original result must stay above the dialog actions");
    assert.ok(await p.locator(".row output").last().evaluate((output) =>
      output.getBoundingClientRect().bottom <= document.querySelector(".program .controls").getBoundingClientRect().top,
    ), "Both starter outputs must be readable above the footer");
    assert.match(await p.locator(".row output").first().textContent(), /4/);
    await p.fill("#python", "n = int(input())\nprint(n / 2)");
    assert.equal(await get("#original"), "");
    await click("#go");
    assert.match(await get("#err"), /“\/”.*line 2.*\/\//);
    assert.equal(await p.locator("#python").getAttribute("aria-invalid"), "true");
    assert.equal(await p.evaluate(() => document.activeElement.id), "python");
    assert.equal(await p.locator("#python").evaluate((a) => a.value.slice(a.selectionStart, a.selectionEnd)), "/");
    await p.fill("#python", "n = int(input())\nprint(n // 0)");
    await click("#check");
    assert.match(await get("#inside"), /Division by zero/);
    await click("#go");
    assert.match(await get("#prompt"), /Example 1.*Division by zero/);
    assert.match(await get("#conclusion"), /print\(a \/\/ b\)/);
    await click("#detail");
    assert.match(await get("#inside"), /Arithmetic search skipped/);
    await click("#close");
    await click("#edit");
    await p.fill("#python", "n = int(input())\nprint(n - 1)");
    await click("#add");
    await p.locator(".row textarea").nth(4).fill("5");
    await p.locator(".row textarea").nth(5).fill("6");
    await click("#go");
    assert.match(await get("#err"), /Example 3.*example 1/);
    assert.equal(await p.locator(".row textarea").nth(4).getAttribute("aria-invalid"), "true");
    await p.locator(".row button").last().click();
    await click("#add");
    await click("#check");
    assert.match(await get("#err"), /Example 3 needs/);
    await p.locator(".row button").last().click();
    await p.fill("#python", "n = int(input())\nprint(n + 1)");
    await click("#check");
    assert.match(await get("#original"), /2 of 2/);
    await p.fill("#python", "n = int(input())\nprint(n - 1)");
    await p.locator(".program details").last().locator("summary").click();
    const pool = p.locator(".program details textarea");
    await pool.fill("1\n".repeat(33));
    await click("#go");
    assert.match(await get("#err"), /32 lines/);
    await pool.fill("");
    await click("#go");
    assert.match(await get("#source .add"), /n \+ 1/);
    // A multi-line input belongs to a single example. Keep every row at the limit.
    await click("#edit");
    await p.fill("#python", "a = int(input())\nb = int(input())\nprint(a + b)");
    await p.locator(".row textarea").first().fill("5\n1");
    await p.locator(".row textarea").nth(2).fill("0\n1");
    await click("#check");
    assert.match(await get("#original"), /2 of 2/);
    for (let i = 2; i < 12; i++) await click("#add");
    assert.equal(await p.locator("#add").isDisabled(), true);
    assert.equal(await p.locator(".row").count(), 12);
    await p.locator(".row button").last().click();
    assert.equal(await p.locator("#add").isEnabled(), true);
    await p.keyboard.press("Escape");
    assert.equal(await p.locator("dialog[open]").count(), 0);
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
    // 1 + riders // (seats + 1) fits all three vans but charges for an empty trip.
    const overfit = {
      format: "mend-v1",
      op: "//",
      tree: ["+", "1", ["//", "x", ["+", "y", "1"]]],
      checks: [[22, 6, 4], [9, 3, 3], [5, 8, 1]],
    };
    await upload(Buffer.from(JSON.stringify(overfit)));
    await click("#accept");
    await click('[data-job="rides"]');
    assert.equal(await get("#summary"), "3 of 3 pass");
    assert.equal(await p.locator("#art .stamp").count(), 0);
    await validate("29,724 of 74,016 passed.");
    assert.match(await get("#prompt"), /0 riders, 1 seat and a fee of 1/);
    assert.match(await get("#range"), /29,724 of 74,016/);
    assert.equal(await p.locator("#teach.primary").count(), 1);
    await click("#vault");
    await upload(data);
    await click("#accept");
    await click("#replace");
    assert.equal(await get("#range"), "");
    assert.equal(await get("#summary"), "3 of 3 pass");
    await click("#vault");
    await click("#forget");
    await click("#vault");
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
      "offline, transfer, refusal, imports, overfit, replacement, comparison and custom checks passed.",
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
