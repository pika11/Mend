"use strict";

const vscode = require("vscode");
const path = require("node:path");
const { call } = require("./runner");
const view = require("./view");

const MODES = new Set(["model", "both", "lessons"]);
const { window, workspace } = vscode;

function activate(context) {
  let panel,
    doc,
    source,
    version,
    generation = 0,
    progress = false;
  let patches = [],
    examined = 0,
    mode = "both",
    message = "",
    warning = false;
  let capture,
    applied,
    lessons = [],
    guided,
    guideStep = "";
  const active = () => doc && !doc.isClosed;
  const current = () =>
    active() && source !== undefined && version === doc.version && source === doc.getText();
  const supports = (d) =>
    d && !d.isClosed && ["file", "untitled"].includes(d.uri.scheme) && d.languageId === "python";
  function text(d) {
    if (!supports(d)) throw new Error("Open a local Python file or a Python scratch tab first.");
    if (d.lineCount > 1025 || d.offsetAt(d.lineAt(d.lineCount - 1).range.end) > 2048) {
      throw new Error("Choose a short script up to 1,024 characters.");
    }
    const input = d.getText();
    if (!input || [...input].length > 1024)
      throw new Error("Choose a script of 1 to 1,024 characters.");
    return input;
  }
  const request = (payload) =>
    call(payload, workspace.getConfiguration("mendLocal").inspect("pythonPath")?.globalValue || "");
  function stale() {
    generation++;
    source = undefined;
    patches = [];
    examined = 0;
    progress = false;
    applied = undefined;
  }
  function clear() {
    stale();
    capture = undefined;
    lessons = [];
    mode = "both";
    guided = undefined;
    guideStep = "";
    doc = undefined;
    message = "";
    warning = false;
  }
  function state() {
    const valid = current();
    return {
      generation,
      progress,
      mode,
      message,
      warning,
      file: active() ? path.basename(doc.fileName) : "",
      stale: !valid && !progress,
      capture: !!capture,
      canTeach: !!(capture && active() && capture.doc === doc && capture.version !== doc.version),
      canRemember: !!(valid && applied),
      guide: active() && guided === doc ? guideStep : "",
      offer: !!(
        guided === doc &&
        guideStep === "start" &&
        valid &&
        source.replaceAll("\r\n", "\n") === view.before &&
        !capture
      ),
      examined: valid ? examined : 0,
      changes: valid ? patches : [],
      lessons: lessons.map(({ title, outside, bytes }) => ({ title, outside, bytes })),
    };
  }
  function update(msg, alert = false) {
    if (msg !== undefined) {
      message = msg;
      warning = alert;
    }
    if (panel) void panel.webview.postMessage(state());
  }
  function show() {
    if (panel) {
      panel.reveal(undefined, true);
      return;
    }
    panel = window.createWebviewPanel(
      "mendLocal",
      "Mend",
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true },
      {
        enableScripts: true,
        localResourceRoots: [],
        enableCommandUris: false,
        retainContextWhenHidden: true,
      },
    );
    panel.webview.onDidReceiveMessage((event) => {
      void receive(event);
    });
    panel.onDidDispose(() => {
      panel = undefined;
      clear();
    });
    panel.webview.html = view.render();
  }
  function failed(error) {
    const msg = error instanceof Error ? error.message : "Could not show these suggestions.";
    if (panel) update(msg, true);
    else void window.showWarningMessage("Mend · " + msg);
  }
  async function review(d, note = "") {
    if (!supports(d))
      return failed(new Error("Open a local Python file or a Python scratch tab first."));
    if (d !== doc) {
      capture = undefined;
      if (d !== guided) {
        guided = undefined;
        guideStep = "";
      }
    }
    stale();
    doc = d;
    show();
    const id = generation;
    try {
      const content = text(d);
      const rev = d.version;
      progress = true;
      update("");
      const answer = await request({
        op: "suggest",
        source: content,
        examples: lessons.map((t) => t.example),
        mode,
      });
      if (generation !== id || !panel) return;
      if (d.isClosed || rev !== d.version || content !== d.getText()) {
        stale();
        update("The file changed. Refresh to review the latest version.");
        return;
      }
      if (
        !Array.isArray(answer.patches) ||
        answer.patches.length > 8 ||
        answer.model !== (mode !== "lessons")
      ) {
        throw new Error("Unexpected editor response.");
      }
      for (const suggestion of answer.patches) view.patched(content, suggestion);
      source = content;
      version = rev;
      patches = answer.patches;
      examined = answer.count;
      progress = false;
      update(note);
    } catch (e) {
      if (generation === id) {
        stale();
        failed(e);
      }
    }
  }
  async function reveal(pick) {
    const id = generation;
    if (!current()) throw new Error("Refresh before choosing a change.");
    const column =
      window.visibleTextEditors.find((e) => e.document === doc)?.viewColumn || vscode.ViewColumn.One;
    const editor = await window.showTextDocument(doc, {
      preserveFocus: true,
      preview: false,
      viewColumn: column,
    });
    if (id !== generation || !current() || editor.document !== doc)
      throw new Error("The script changed. Refresh the suggestions.");
    const range = new vscode.Range(doc.positionAt(pick.start), doc.positionAt(pick.stop));
    editor.selection = new vscode.Selection(range.start, range.end);
    editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    return { editor, range };
  }
  async function apply(pick, teachDemo = false) {
    const id = generation;
    const { editor, range } = await reveal(pick);
    if (id !== generation || !current() || editor.document !== doc)
      throw new Error("Refresh before applying a change.");
    const original = source;
    const target = doc;
    const result = view.patched(original, pick);
    progress = true;
    update("");
    let ok;
    try {
      ok = await editor.edit((builder) => builder.replace(range, pick.replacement), {
        undoStopBefore: true,
        undoStopAfter: true,
      });
    } finally {
      if (generation === id) progress = false;
    }
    if (!panel || target !== doc) return;
    if (generation !== id && (progress || source !== undefined)) return;
    if (!ok || !active() || result !== doc.getText()) {
      stale();
      throw new Error("The file changed. Check its current contents.");
    }
    stale();
    source = result;
    version = doc.version;
    applied = original;
    if (teachDemo) await remember(original, true);
    else update("Applied one edit. Check it before keeping it. Undo in the editor to revert.");
  }
  async function remember(first, demo = false) {
    if (!active() || typeof first !== "string")
      throw new Error("Start teaching before making a change.");
    const original = doc;
    const next = text(doc);
    const rev = doc.version;
    const id = generation;
    progress = true;
    update("");
    let lesson;
    try {
      lesson = await request({ op: "learn", before: first, source: next });
    } finally {
      if (generation === id) progress = false;
    }
    if (id !== generation || !panel || doc !== original || !active() || rev !== doc.version) return;
    if (!lesson.example || !lesson.title) throw new Error("Could not extract a lesson.");
    const bytes = Buffer.byteLength(JSON.stringify(lesson.example), "utf8");
    const prior = lessons.findIndex(
      (item) => JSON.stringify(item.example) === JSON.stringify(lesson.example),
    );
    if (prior < 0 && lessons.length >= 24) throw new Error("Remove a lesson to make room for another.");
    if (prior < 0) lessons.push({ ...lesson, bytes });
    if (demo) guideStep = "learned";
    capture = undefined;
    stale();
    source = next;
    version = rev;
    update(
      prior >= 0
        ? "That exact lesson is already in memory."
        : "Learned from your change. Only this session can use it.",
    );
  }
  async function tutorial(second = false) {
    const next = await workspace.openTextDocument({
      language: "python",
      content: second ? view.target : view.before,
    });
    await window.showTextDocument(next, { preview: false, viewColumn: vscode.ViewColumn.One });
    guided = next;
    guideStep = second ? "transfer" : "start";
    mode = second ? "lessons" : "model";
    await review(next);
  }
  function forget() {
    clear();
    update("Session cleared. Run Mend on a Python file to start again.");
  }
  async function receive(event) {
    if (!panel || !event || typeof event.type !== "string") return;
    if (event.type === "ready") {
      update();
      return;
    }
    if (event.generation !== generation || progress) return;
    const pick = Number.isInteger(event.index) && patches[event.index];
    try {
      switch (event.type) {
        case "show":
          if (pick) await reveal(pick);
          break;
        case "apply":
          if (pick) await apply(pick);
          break;
        case "refresh":
          if (active()) await review(doc);
          break;
        case "demo":
          await tutorial();
          break;
        case "transfer":
          if (guideStep === "learned" && lessons.length) await tutorial(true);
          break;
        case "demoLearn":
          if (state().offer) {
            const start = source.indexOf(")  # minutes");
            const change = {
              start,
              stop: start,
              line: 3,
              column: 11,
              removed: "",
              replacement: " * 3 // 2",
              before: view.before.split("\n")[3],
              after: view.after.split("\n")[3],
            };
            await apply(change, true);
          }
          break;
        case "mode":
          if (active() && MODES.has(event.mode) && mode !== event.mode) {
            mode = event.mode;
            await review(doc);
          }
          break;
        case "capture":
          if (current() && !capture) {
            capture = { doc, version, source };
            update("Edit this file yourself. Then choose Learn my edit.");
          }
          break;
        case "cancel":
          capture = undefined;
          update("Teaching cancelled.");
          break;
        case "learn":
          if (capture && doc === capture.doc) await remember(capture.source);
          break;
        case "remember":
          if (applied && current()) await remember(applied);
          break;
        case "remove":
          if (Number.isInteger(event.index) && lessons[event.index]) {
            lessons.splice(event.index, 1);
            guideStep = "";
            if (active()) await review(doc, "Lesson removed.");
            else update("Lesson removed.");
          }
          break;
        case "forget":
          forget();
          break;
      }
    } catch (e) {
      failed(e);
    }
  }
  context.subscriptions.push(
    vscode.commands.registerCommand("mendLocal.review", () =>
      review(window.activeTextEditor?.document),
    ),
    vscode.commands.registerCommand("mendLocal.example", () => tutorial().catch(failed)),
    vscode.commands.registerCommand("mendLocal.forget", forget),
    workspace.onDidChangeTextDocument((e) => {
      if (!panel || doc !== e.document || !e.contentChanges.length) return;
      stale();
      update(
        capture
          ? "Finish your change, then choose Learn my edit."
          : "Edited since the last review. Refresh to update.",
      );
    }),
    workspace.onDidCloseTextDocument((d) => {
      if (doc !== d) return;
      stale();
      doc = undefined;
      capture = undefined;
      guided = undefined;
      guideStep = "";
      update("The script closed. Run Mend on another Python file.");
    }),
    new vscode.Disposable(() => {
      if (panel) panel.dispose();
    }),
  );
  if (context.extensionMode !== vscode.ExtensionMode.Production) {
    return { state, receive, document: () => doc, close: () => panel?.dispose() };
  }
}
exports.activate = activate;
