"use strict";

// Run only in an isolated VS Code extension-development host. Never open a user's files.
const vscode = require("vscode");
const assert = require("node:assert/strict");

async function run() {
  const { workspace, commands, window } = vscode;
  const execute = (...args) => commands.executeCommand(...args);
  const extension = vscode.extensions.getExtension("pika11.mend-local");
  assert.ok(extension, "Mend present in the development host");
  const api = await extension.activate();
  const read = api.state;
  const send = (type, options = {}) => api.receive({ generation: read().generation, type, ...options });
  const change = async (doc, text) => {
    assert.equal(doc.isUntitled, true);
    const editor = await window.showTextDocument(doc, {
      preview: false,
      viewColumn: vscode.ViewColumn.One,
    });
    assert.ok(
      await editor.edit((builder) =>
        builder.replace(
          new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)),
          text,
        ),
      ),
    );
  };
  const fixture = "# Notes ✨\ndef allowed(age):\n    return age > 18  # from eighteen\n";
  const demo = await workspace.openTextDocument({ language: "python", content: fixture });
  await window.showTextDocument(demo, { preview: false, viewColumn: vscode.ViewColumn.One });
  await execute("mendLocal.review");
  assert.equal(api.document(), demo);
  assert.ok(read().changes.length, JSON.stringify(read()));
  assert.equal(read().changes[0].after, "    return age >= 18  # from eighteen");
  const old = read().generation;
  await change(demo, fixture.replace("18", "21"));
  assert.ok(read().stale);
  await api.receive({ type: "apply", index: 0, generation: old });
  assert.equal(demo.getText(), fixture.replace("18", "21"));
  await send("refresh");
  const first = read().changes.findIndex((x) => x.after.includes(">= 21"));
  assert.ok(first >= 0, JSON.stringify(read()));
  await send("show", { index: first });
  await send("apply", { index: first });
  assert.equal(demo.getText(), fixture.replace("> 18", ">= 21"));
  assert.ok(read().canRemember);
  await send("remember");
  assert.equal(read().lessons.length, 1);
  await window.showTextDocument(demo, { preview: false });
  await execute("undo");
  assert.equal(demo.getText(), fixture.replace("18", "21"));
  await send("forget");
  assert.equal(read().lessons.length, 0);
  console.log("MEND PASS editor apply undo unicode stale and forget");
  const crlf = await workspace.openTextDocument({
    language: "python",
    content: fixture.replace("✨", "🎙️"),
  });
  const editor = await window.showTextDocument(crlf, {
    preview: false,
    viewColumn: vscode.ViewColumn.One,
  });
  assert.ok(await editor.edit((builder) => builder.setEndOfLine(vscode.EndOfLine.CRLF)));
  assert.ok(crlf.getText().includes("\r\n"));
  const expected = crlf.getText().replace("> 18", ">= 18");
  await execute("mendLocal.review");
  await send("apply", { index: 0 });
  assert.equal(crlf.getText(), expected);
  console.log("MEND PASS CRLF real editor and emoji offsets");
  await execute("mendLocal.example");
  assert.equal(read().mode, "model");
  assert.ok(read().offer);
  assert.ok(!read().changes.some((x) => x.after.includes("takes * 3 // 2")));
  await send("demoLearn");
  assert.equal(read().guide, "learned", JSON.stringify(read()));
  assert.equal(read().lessons[0].bytes, 93);
  assert.equal(read().lessons[0].outside, true);
  await send("transfer");
  assert.equal(read().mode, "lessons");
  assert.equal(read().changes[0].after, "print(clips * 3 // 2)  # whole minutes");
  const second = api.document();
  assert.ok(second.isUntitled);
  await send("mode", { mode: "model" });
  assert.ok(!read().changes.some((x) => x.after.includes("clips * 3 // 2")));
  await send("mode", { mode: "both" });
  assert.equal(read().changes[0].memory, 0);
  await send("mode", { mode: "lessons" });
  await send("remove", { index: 0 });
  assert.deepEqual(read().changes, []);
  console.log("MEND PASS model off transfer and memory ablation");
  await send("mode", { mode: "model" });
  await send("capture");
  assert.ok(read().capture);
  const src = second.getText();
  await change(second, src.replace("print(clips)", "print(clips * 5 // 3)"));
  assert.ok(read().canTeach);
  await send("learn");
  assert.equal(read().lessons.length, 1);
  assert.ok(read().lessons[0].title.includes("* 5 // 3"));
  await change(second, src.replaceAll("clips", "feeds"));
  await send("mode", { mode: "lessons" });
  assert.ok(read().changes[0].after.includes("print(feeds * 5 // 3)"));
  api.close();
  assert.equal(read().lessons.length, 0);
  assert.ok(!read().capture);
  await window.showTextDocument(second, { preview: false });
  await execute("mendLocal.review");
  assert.equal(read().mode, "both");
  assert.equal(read().lessons.length, 0);
  await send("mode", { mode: "lessons" });
  assert.equal(read().changes.length, 0);
  api.close();
  console.log("MEND PASS manual learning reset and reopen");
}
exports.run = run;
