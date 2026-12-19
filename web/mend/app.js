"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const modal = document.querySelector("dialog");
  const fmt = (n) => n.toLocaleString("en-US");
  const show = (v) => (v === null ? "Error" : v === "" ? "(empty)" : v);
  const text = (id, value) => {
    $(id).textContent = value;
  };
  const el = (root, tag, value = "", style = "") => {
    const n = document.createElement(tag);
    n.textContent = value;
    if (style) n.className = style;
    root.append(n);
    return n;
  };
  const act = (root, label, fn, cls = "link", id = "") => {
    const button = el(root, "button", label, cls);
    if (id) button.id = id;
    button.type = "button";
    button.onclick = fn;
    return button;
  };
  let timer;
  function say(s) {
    clearTimeout(timer);
    text("notice", s);
    timer = setTimeout(() => text("notice", ""), 4000);
  }
  function open(title) {
    text("notice", "");
    text("heading", title);
    const pane = $("inside");
    pane.replaceChildren();
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
    $("close").focus();
    return pane;
  }
  function close() {
    modal.close();
  }
  $("close").onclick = close;
  modal.addEventListener("click", (evt) => {
    if (evt.target !== modal) return;
    const r = modal.getBoundingClientRect();
    if (evt.clientX < r.left || evt.clientX > r.right || evt.clientY < r.top || evt.clientY > r.bottom)
      close();
  });
  function download(name, content, type) {
    const blob = new Blob([content], { type });
    const link = document.createElement("a");
    link.download = name;
    link.href = URL.createObjectURL(blob);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 15000);
  }
  const py = consolePython;
  const editor = createMendEditor(readMendNetwork(packet), py);
  const work = createWorkshop(editor, py);
  const memory = createMendMemory(work, editor, py);
  const dry = createMendEditor(
    new Proxy(
      {},
      {
        get() {
          throw Error("The editor is disabled during transfer.");
        },
      },
    ),
    py,
  );
  const saved = createMendMemory(createWorkshop(dry, py), dry, py);
  const examples = mendExamples;
  let mode = "photos",
    spec,
    info,
    patch,
    response,
    lesson = null,
    preview,
    reuse = false;
  let custom = examples.custom;
  // Compare only completed runs of the two built-in photo formulas. A transferred
  // calculation may come from a private rule, so keep its result on this screen only.
  const photoRuns = new Map();
  let vanRun = null;
  const tested = () => patch && (mode === "photos" ? photoRuns.get(patch.code) : vanRun);
  const bytes = (raw) => new TextEncoder().encode(raw).length;
  const size = (rule) => fmt(bytes(memory.pack(rule))) + " bytes";
  const currentTests = () => (response ? [...spec.tests, response] : spec.tests);
  const changed = () => patch?.code || spec.src;
  const focus = () => {
    $("headline").focus({ preventScroll: true });
  };
  const reset = () => {
    lesson = null;
    custom = examples.custom;
    photoRuns.clear();
    run("photos");
    say("Back to the first script. Memory cleared.");
  };
  function run(id, use = !!lesson && ["rides", "budget"].includes(id), initial = false) {
    const job = id === "custom" ? custom : examples[id];
    const apply = !!lesson && use;
    const result = apply
      ? saved.apply(job.src, job.tests, lesson)
      : work.propose(job.src, job.tests, job.pool || []);
    mode = id;
    text("notice", "");
    spec = job;
    vanRun = null;
    reuse = apply;
    info = result;
    patch = reuse ? info.patch : info.record.broken && !info.probe ? info.options[0] : null;
    response = null;
    render();
    if (!initial) {
      focus();
      if (document.querySelector("main").getBoundingClientRect().y < -60) window.scrollTo(0, 0);
    }
  }
  function answer(y) {
    const probe = info.probe;
    const matches = info.options.filter((p, i) => probe.outs[i] === y);
    response = [probe.x, y];
    patch = !info.record.broken && probe.actual === y ? null : matches[0] || null;
    render();
    focus();
  }
  function codeLine(root, n, line, role = "") {
    const row = el(root, "div", "", role);
    el(row, "i", role === "add" ? "+" : role === "del" ? "−" : String(n));
    if (!line) row.append(" ");
    for (const part of line.split(
      /(\b(?:print|int|input|map|if|else|for|in|while|range|len|str|list)\b|\b[0-9]+\b|'[^']*'|"[^"]*")/g,
    )) {
      if (/^['"0-9]/.test(part)) el(row, "em", part);
      else if (/^(print|int|input|map|if|else|for|in|while|range|len|str|list)$/.test(part))
        el(row, "b", part);
      else row.append(part);
    }
  }
  function showProgram() {
    const code = $("source"),
      before = spec.src.trimEnd().split("\n"),
      after = changed().trimEnd().split("\n");
    text("file", spec.file);
    code.replaceChildren();
    if (patch && after.length === before.length) {
      before.forEach((line, i) => {
        if (line === after[i]) codeLine(code, i + 1, line);
        else {
          codeLine(code, 0, line, "del");
          codeLine(code, 0, after[i], "add");
        }
      });
    } else after.forEach((line, i) => codeLine(code, i + 1, line));
    const s = info.search;
    const label = reuse
      ? "Neural editor off  ·  " + size(lesson) + " of memory"
      : s
        ? info.record.list.length + " neural edits  ·  " + fmt(s.trials) + " formulas tried"
        : info.record.broken
          ? info.record.list.length + " neural edits  ·  " + info.options.length + " fit"
          : "Original passes the examples";
    text("attribution", label);
    text("input", spec.input);
    text("expected", spec.output);
    text("previous", patch ? "before" : "actual");
    text("result", patch ? "after" : "check");
    $("cases").replaceChildren();
    let passed = 0;
    const checks = currentTests();
    for (const [i, [x, y]] of checks.entries()) {
      const original = info.record.checks[i];
      const a = original ? original.actual : info.probe.actual,
        b = patch ? editor.observed(patch.compiled, x) : a;
      const correct = b === editor.clean(y);
      passed += +correct;
      const row = el($("cases"), "tr", "", x === response?.[0] ? "response" : "");
      const first = el(row, "td", x);
      if (x === response?.[0]) el(first, "small", "Your answer");
      el(row, "td", editor.clean(y));
      el(row, "td", original?.error || show(a), a === editor.clean(y) ? "" : "bad");
      el(row, "td", (patch ? show(b) + "  " : "") + (correct ? "✓" : "×"), correct ? "good" : "bad");
    }
    text("summary", passed + " of " + checks.length + " pass");
    $("summary").className = "tag" + (passed === checks.length ? " ok" : "");
    text("detail", reuse ? "Inspect the rule ↗" : "Inspect the search ↗");
    $("export").title = patch ? "Download the current suggestion" : "Download the original script";
  }
  function message(status, title, detail, why, kind = "") {
    text("status", status);
    $("status").className = kind;
    text("headline", title);
    text("prompt", detail);
    text("conclusion", why);
  }
  function resultBar(root, result) {
    const track = el(root, "div", "", "track");
    track.setAttribute("aria-hidden", "true");
    el(track, "span").style.width = (100 * result.passed) / result.total + "%";
  }
  function counterexample(first) {
    const units = (n, word) => show(n) + " " + word + (String(n) === "1" ? "" : "s");
    if (mode === "photos")
      return "For " + units(first.a, "photo") + " and " + units(first.b, "slot") +
        ", this formula asks for " + units(first.got, "sheet") + ". We need " + first.want + ".";
    return "With " + units(first.a, "rider") + ", " + units(first.b, "seat") + " and a fee of " + first.fee +
      ", the rule gives " + show(first.got) + ". We expect " + first.want + ".";
  }
  function showRange(result) {
    const range = $("range");
    range.replaceChildren();
    if (!result) return;
    function line(row, prefix) {
      const title = el(range, "div", "", "pair");
      el(title, "strong", prefix + row.label);
      el(title, "span", fmt(row.passed) + " of " + fmt(row.total) + " passed", row.first ? "bad" : "good");
      resultBar(range, row);
    }
    line(result, "");
    if (mode === "photos")
      for (const other of photoRuns.values()) if (other !== result) line(other, "Other · ");
  }
  function render() {
    const buttons = $("tools"),
      extra = $("extra");
    buttons.replaceChildren();
    extra.replaceChildren();
    const result = tested();
    const failed = result?.first;
    const fixed = patch ? !["photos", "rides"].includes(mode) || !!result : !info.record.broken && reuse;
    $("art").innerHTML = mendPicture(mode, fixed && !failed);
    showRange(result);
    document.querySelectorAll("nav button").forEach((b) => {
      if ((b.dataset.job || "custom") === mode) b.setAttribute("aria-current", "step");
      else b.removeAttribute("aria-current");
    });
    text("size", lesson ? size(lesson) : "Memory");
    $("vault").setAttribute("aria-label", lesson ? "Rule memory, " + size(lesson) : "Memory");
    $("vault").classList.toggle("ready", !!lesson);
    preview = null;
    if (patch?.origin === "search") {
      try {
        preview = memory.derive(info, currentTests(), patch);
      } catch {
        /* A patch may not generalize to a two-variable lesson. */
      }
    }
    showProgram();
    const question = info.probe;
    const photos = mode === "photos";
    const ride = mode === "rides";
    const budget = mode === "budget";
    const ask = question && !response && !reuse;
    const retry = () => run(mode, false);
    if (ask) {
      const [n, m] = question.x.split(" ");
      const count = question.outs.length;
      const intro = photos
        ? n + " photo" + (n === "1" ? "" : "s") + ". " + m + " slots."
        : "Input  " + question.x;
      message(
        "One question",
        intro,
        photos ? "How many sheets do you need to print every photo?" : "What should this program print?",
        count +
          " possibilities fit all " +
          spec.tests.length +
          " examples. Their answers differ on this input.",
      );
      for (const [value] of question.counts) {
        const title = photos ? value + (value === "1" ? " sheet" : " sheets") : show(value);
        const b = act(buttons, title, () => answer(value), "answer");
        b.dataset.value = value;
      }
      act(extra, "Why this question?", details, "link", "why");
      if (!photos) act(extra, "None of these", () => edit(true), "link", "neither");
    } else if (reuse) {
      const first = info.options[0];
      const missed = first?.checks.filter((v) => !v).length;
      if (ride && failed) {
        message(
          "Failed the wider test",
          "The cost is off.",
          counterexample(failed),
          "The rule fits the three examples but fails on other inputs. Try teaching a different rule on Photo sheets.",
          "warn",
        );
        act(buttons, "Teach on photos →", () => run("photos"), "primary", "teach");
      } else if (patch) {
        message(
          "Rule applied",
          ride ? "Same rule. New job." : "The rule fits.",
          ride
            ? "The rule counts whole vans. This script then multiplies by the hire fee. The neural editor is off."
            : "A saved calculation fits these examples with the neural editor off.",
          result
            ? "We checked 0–256 riders, 1–24 seats and fees of 1–12. Other inputs are untested."
            : "Mend matched the operator, replaced its two variable names and ran every example. Check other inputs before using it.",
          ride && !result ? "" : "ok",
        );
        if (ride) act(buttons, "Try it on tickets →", () => run("budget"), "primary", "next");
      } else if (!info.record.broken) {
        const why = missed
          ? "The stored rule would break " + missed + " of " + spec.tests.length + " examples."
          : "The original already passes each example.";
        message(
          "Kept the original",
          budget ? "Don’t round up." : "No change needed.",
          budget ? "A spare seat is fine. Buying a ticket you can’t afford isn’t." : spec.task,
          why + " Mend keeps passing code unchanged.",
          "ok",
        );
        if (budget) act(buttons, "Try the neural editor →", () => run("height"), "primary", "next");
      } else {
        message(
          "No fit",
          "The rule didn’t work.",
          first
            ? "No placement passed all examples."
            : "No supported pair of variables matches this operation.",
          "The original is unchanged. Try the neural editor or teach a new example.",
          "warn",
        );
        if (ride) act(buttons, "Teach on photos →", () => run("photos"), "primary", "teach");
      }
      act(buttons, "Without the rule", retry, "soft", "without");
      if (ride && patch) act(extra, result ? "View test results" : "Test 74,016 inputs", grid, "link", "grid");
      act(extra, "View memory", vault, "link", "see");
    } else if (patch) {
      const same = preview && lesson && memory.pack(preview) === memory.pack(lesson);
      const neural = patch.origin === "model";
      const count = response
        ? info.options.filter((p, i) => question.outs[i] === response[1]).length
        : info.options.length;
      if (photos && preview) {
        const keep = "Keep rule · " + size(preview);
        if (failed) {
          message(
            "Failed the wider test",
            "The formula breaks.",
            counterexample(failed),
            "All four examples fit, including your answer. Only the wider test revealed the mistake. Those extra answers never feed the search.",
            "warn",
          );
          act(buttons, "Change answer", retry, "primary", "revise");
          if (!same) act(extra, "Keep anyway · " + size(preview), () => storeRule(preview), "link", "keep");
          else act(extra, "View saved rule", vault, "link", "see");
        } else if (same) {
          message(
            "Saved in this tab",
            size(lesson) + " of memory.",
            "Can the same fix work in a different program? Try it with the neural editor switched off.",
            "The rule carries the formula and four numeric examples. The model weights stay fixed.",
            "ok",
          );
          act(buttons, "Try it on van hire →", () => run("rides"), "primary", "next");
          act(buttons, "Save file ↓", saveRule, "soft", "save");
        } else {
          message(
            result ? "Passed the wider test" : "Formula found",
            result ? "It fits this range." : "Four examples fit.",
            result
              ? "Even a partly filled sheet counts. Keep the formula and try it with different variable names."
              : "Your answer picked one formula. Will it still work if we change the number of photos or slots?",
            result
              ? "We tested 0–2,000 photos with 1–50 slots. Other ranges are untested. The extra answers never feed the search."
              : "The neural edits missed. Arithmetic search supplied the formula. Test it before keeping the rule.",
            result ? "ok" : "",
          );
          if (!result) act(buttons, "Test 100,050 inputs", grid, "primary", "grid");
          act(buttons, keep, () => storeRule(preview), result ? "primary" : "soft", "keep");
        }
        if (!failed) act(extra, "Change answer", retry, "link", "revise");
        if (result || same) act(extra, result ? "View test results" : "Test 100,050 inputs", grid, "link", "grid");
        return;
      }
      const detail = neural
        ? "The editor ranked small changes. This one passes all the examples."
        : "The search found a calculation that fits your examples.";
      const credit = neural
        ? "This change came from the neural editor. No arithmetic search or stored rule was used."
        : "The neural edits missed. Arithmetic search supplied this suggestion.";
      message(
        same ? "Saved in this tab" : neural ? "Neural suggestion" : "Formula found",
        same
          ? size(lesson) + " of memory."
          : neural
            ? "One small change."
            : "A possible repair.",
        same
          ? "Can the same fix work in a different program? Try it with the neural editor switched off."
          : detail,
        credit +
          (count > 1
            ? " Showing the first of " + count + " matches."
            : " Check other inputs before relying on it."),
        "ok",
      );
      if (preview && !same)
        act(buttons, "Keep rule · " + size(preview), () => storeRule(preview), "primary", "keep");
      if (same) act(buttons, "Try it on van hire →", () => run("rides"), "primary", "next");
      if (same) act(buttons, "Save file ↓", saveRule, "soft", "save");
      if (neural || !preview) act(buttons, "Edit & test", () => edit(), "primary", "try");
      if (neural && mode === "height")
        act(buttons, "Try your code", () => edit(false, custom), "soft", "own");
      if (response) act(extra, "Change answer", retry, "link", "revise");
    } else if (!info.record.broken) {
      message(
        "Kept the original",
        "Examples pass.",
        spec.task,
        "Passing the examples can still miss a bug. Add more cases to test the boundaries.",
        "ok",
      );
      const room = currentTests().length < 12;
      act(buttons, room ? "Add an example" : "Edit examples", () => edit(room), "primary", "more");
    } else {
      const stopped = info.record.checks.findIndex((check) => check.error);
      const explain = mode === "custom" && info.skipped;
      message(
        "No fit",
        ride ? "A van too few." : "No repair found.",
        stopped >= 0
          ? "Example " + (stopped + 1) + " stopped. " + info.record.checks[stopped].error
          : explain
            ? "Arithmetic search skipped. " + info.skipped
            : mode === "custom" && info.search
              ? "The search tried " + fmt(info.search.trials) + " formulas. None passed every example."
              : spec.task,
        explain && stopped >= 0
          ? "Arithmetic search skipped. " + info.skipped
          : "None of the attempted changes pass every example. The original is unchanged.",
        "warn",
      );
      if (ride && !lesson) act(buttons, "Teach on photos →", () => run("photos"), "primary", "teach");
      else act(buttons, "Edit & test", () => edit(), "primary", "try");
      if (!lesson) act(extra, "Load a rule", vault, "link", "load");
    }
    if (lesson && !reuse && !photos && mode !== "height")
      act(buttons, "Use saved rule", () => run(mode, true), "primary", "with");
  }

  function displayRule(root, data) {
    el(
      root,
      "pre",
      "x " +
        data.op +
        " y  →  " +
        data.text +
        "\n\n" +
        data.checks.map(([x, y, z]) => x + "  " + y + "  →  " + z).join("\n"),
    );
    el(
      root,
      "p",
      size(data) +
        " including " +
        data.checks.length +
        " numeric examples. The file contains an operation and a formula tree. It omits the original variable names and script.",
    );
  }
  function storeRule(rule) {
    const verified = memory.verify(rule);
    const store = () => {
      lesson = verified;
      if (modal.open) close();
      if (reuse) run(mode, true);
      else render();
      focus();
      if (!preview || memory.pack(preview) !== memory.pack(lesson) || tested()?.first)
        say("Rule kept in this tab.");
      else text("notice", "");
    };
    if (!lesson || memory.pack(verified) === memory.pack(lesson)) return store();
    const root = open("Replace your current rule?");
    el(root, "p", "This tab holds one rule. Save your current file first if you want to keep both.");
    displayRule(root, verified);
    const bar = el(root, "div", "", "actions");
    act(bar, "Replace rule", store, "primary", "replace");
    act(bar, "Save old file ↓", saveRule, "soft");
    act(bar, "Cancel", close);
  }
  function saveRule() {
    download("rule.mend.json", memory.pack(lesson), "application/json");
  }
  function vault() {
    const root = open("Rule memory");
    el(
      root,
      "p",
      "Memory lasts until you close or reload this tab. Save a file to carry the rule to another tab or device.",
    );
    if (lesson) {
      displayRule(root, lesson);
      const bar = el(root, "div", "", "actions");
      act(bar, "Save rule ↓", saveRule, "primary", "download");
      act(
        bar,
        "Try on van hire",
        () => {
          close();
          run("rides", true);
        },
        "soft",
        "transfer",
      );
      act(
        bar,
        "Forget",
        () => {
          lesson = null;
          close();
          if (reuse) run(mode, false);
          else render();
          say("Rule forgotten.");
        },
        "plain",
        "forget",
      );
    }
    el(root, "h3", "Open a .mend.json file");
    el(
      root,
      "p",
      "Check the integer examples before sharing. Only import a rule you understand. Mend reruns its checks locally.",
    );
    const choose = el(root, "input");
    choose.id = "upload";
    choose.type = "file";
    choose.accept = ".json,application/json";
    choose.setAttribute("aria-label", "Load a saved rule");
    const err = el(root, "p", "", "bad");
    err.setAttribute("role", "alert");
    const previewArea = el(root, "div");
    let version = 0;
    choose.onchange = async () => {
      const step = ++version;
      err.textContent = "";
      previewArea.replaceChildren();
      const file = choose.files[0];
      if (!file) return;
      try {
        if (file.size > 4096) throw Error("Choose a rule of up to 4,096 bytes.");
        const imported = memory.unpack(await file.text());
        if (step !== version || !root.contains(choose) || !modal.open) return;
        displayRule(previewArea, imported);
        act(
          previewArea,
          "Load in this tab",
          () => {
            storeRule(imported);
          },
          "primary",
          "accept",
        );
      } catch (e) {
        if (step === version)
          err.textContent = e instanceof SyntaxError ? "This is not a JSON file." : e.message;
      }
    };
  }
  function details() {
    const root = open(reuse ? "The saved rule" : "Inside the search");
    el(root, "p", spec.task);
    const tests = currentTests();
    const report = (candidate, label) => {
      const d = el(root, "details");
      const rows = tests.map(([x, y]) => [x, editor.observed(candidate.compiled, x), editor.clean(y)]);
      const passed = rows.filter(([, a, b]) => a === b).length;
      el(d, "summary", label + " · " + passed + "/" + rows.length + " pass");
      el(
        d,
        "pre",
        candidate.code +
          "\n\n" +
          rows
            .map(([x, a, b]) => x + "  →  " + show(a) + (a === b ? "  ✓" : "  (want " + b + ")"))
            .join("\n"),
      );
    };
    if (reuse) {
      displayRule(root, lesson);
      el(
        root,
        "p",
        "Reuse runs with the neural editor disabled. A placement must fix a failing program and pass every example.",
      );
      if (!info.options.length) el(root, "p", "No supported placement.");
      info.options.forEach((p, i) => report(p, "Placement " + (i + 1)));
      if (info.options.length) root.querySelector("details").open = true;
      return;
    }
    const search = info.search;
    if (info.skipped) {
      el(root, "h3", "Arithmetic search skipped");
      el(root, "p", info.skipped);
    }
    if (info.probe) {
      const t = info.probe;
      el(root, "h3", "The question");
      el(
        root,
        "p",
        "Try up to " +
          info.probes.length +
          " new inputs without labels. Choose the first one that separates the most pairs of remaining programs.",
      );
      const options = info.record.broken ? info.options : info.options.concat([{ code: spec.src }]);
      options.forEach((p, i) => {
        el(root, "pre", (p.expression || p.code) + "\n" + t.x + "  →  " + show(t.outs[i]));
      });
      const d = el(root, "details");
      el(d, "summary", "View the input pool");
      el(d, "pre", info.probes.join("\n"));
    }
    if (search) {
      el(root, "h3", "Arithmetic search");
      el(
        root,
        "p",
        fmt(search.trials) +
          " expressions tried. " +
          fmt(search.distinct) +
          " distinct output patterns on the pool. " +
          info.options.length +
          " candidates passed the initial examples and were kept.",
      );
      if (!info.probe) info.options.forEach((p, i) => report(p, "Formula " + (i + 1)));
    }
    if (info.record.broken) {
      el(root, "h3", "The neural editor");
      el(
        root,
        "p",
        "The model scores 211 edit types at token positions. Up to eight distinct executable suggestions are tested. Expand one to see its code and outputs.",
      );
      info.record.list.forEach((p, i) => report(p, "Edit " + (i + 1)));
    } else {
      el(root, "h3", "The original passes");
      el(
        root,
        "p",
        "Mend can ask a question if an alternative that also passes gives a different answer elsewhere.",
      );
    }
  }
  function grid() {
    const photo = mode === "photos";
    const program = patch.compiled;
    const max = photo ? 2000 : 256,
      size = photo ? 50 : 24,
      charges = photo ? 1 : 12;
    const total = (max + 1) * size * charges;
    const root = open("Test the suggestion");
    el(
      root,
      "p",
      photo
        ? "Try 0–2,000 photos with 1–50 slots. Expected sheets round up to fit every photo."
        : "Try 0–256 riders, 1–24 seats and fees of 1–12. Expected cost rounds up the van count before multiplying by the fee.",
    );
    el(root, "pre", patch.code);
    const bar = el(root, "progress");
    bar.max = total;
    bar.value = 0;
    bar.setAttribute("aria-label", "Inputs checked");
    const report = el(root, "h3", "Checking " + fmt(total) + " inputs…");
    report.id = "checked";
    report.setAttribute("aria-live", "polite");
    const note = el(root, "p", "These extra answers are used only here. They never feed the search.");
    const result = {
      total,
      passed: 0,
      first: null,
      label: photo ? response[1] + (response[1] === "1" ? " sheet" : " sheets") : "Van hire",
    };
    function finish(row) {
      bar.remove();
      report.textContent = fmt(row.passed) + " of " + fmt(total) + " passed.";
      report.dataset.done = "true";
      report.className = row.first ? "bad" : "good";
      const graph = el(root, "div");
      note.before(graph);
      resultBar(graph, row);
      const first = row.first;
      if (first) el(graph, "p", counterexample(first));
      else if (photo && patch.expression === "-(images // -slots)")
        el(graph, "p", "With 7 photos and 4 slots, 7 // -4 rounds down to -2. Negating that gives 2 sheets.");
      note.textContent = first
        ? "Input " + first.x + " gives " + show(first.got) + ". Expected " + first.want + ". " +
          fmt(total - row.passed) + " inputs failed, even though the shown examples all passed."
        : "Every input in this range passed, including " + currentTests().length +
          " shown examples. Other ranges are untested.";
      const actions = el(root, "div", "", "actions");
      if (response)
        act(
          actions,
          "Change answer",
          () => {
            close();
            run(mode, false);
          },
          first ? "primary" : "soft",
          "change",
        );
      act(actions, "Back to script", close, first && response ? "soft" : "primary");
    }
    const previous = tested();
    if (previous) return finish(previous);
    let seen = 0;
    function batch() {
      if (!modal.open || !root.contains(bar)) return;
      const t = performance.now();
      do {
        const unit = Math.floor(seen / charges);
        const a = Math.floor(unit / size),
          b = 1 + (unit % size),
          fee = 1 + (seen % charges);
        const x = photo ? a + " " + b : a + " " + b + " " + fee;
        const want = String(Math.ceil(a / b) * fee);
        const got = editor.observed(program, x);
        if (got === want) result.passed++;
        else if (!result.first) result.first = { x, a, b, fee, got, want };
        seen++;
      } while (seen < total && (seen % 256 !== 0 || performance.now() - t < 12));
      bar.value = seen;
      if (seen !== total) {
        requestAnimationFrame(batch);
        return;
      }
      if (photo) photoRuns.set(patch.code, result);
      else vanRun = result;
      finish(result);
      render();
      // Rendering replaces the button that opened the dialog.
      modal.addEventListener("close", () => {
        if (document.activeElement === document.body) focus();
      }, { once: true });
    }
    requestAnimationFrame(batch);
  }
  function edit(include = false, base = spec) {
    const root = open("Try a short program");
    const form = el(root, "div", "", "program");
    el(form, "p", "Check your examples, then look for a repair. Everything runs offline.");
    const guide = el(form, "details");
    guide.id = "guide";
    el(guide, "summary", "Python guide and limits");
    el(guide, "p", "Use input() and print(), integers, short strings, flat lists, comparisons, if, for and while. Leave out imports, files and function definitions.");
    el(guide, "pre", "a, b = map(int, input().split())\nprint(a // b)");
    el(
      guide,
      "p",
      "With input 7 4, this prints 1. The // operator rounds down. Fractional division (/) is unavailable.",
    );
    el(
      guide,
      "p",
      "If the neural edits miss, arithmetic search can try formulas. End with print(a // b) or use +, -, * or % between two different variables. Give one integer output per example.",
    );
    el(guide, "p", "Use spaces for indentation. Keep the script to 1,024 ASCII characters and 256 tokens. Each example allows 360 input characters and 512 output characters. Case matters.");
    const entry = el(form, "div", "", "script");
    const title = el(entry, "div", "", "pair");
    el(title, "label", "Your script").htmlFor = "python";
    const count = el(title, "span");
    const src = el(entry, "textarea");
    src.id = "python";
    src.spellcheck = false;
    src.autocapitalize = "off";
    src.rows = Math.min(8, Math.max(3, base.src.split("\n").length));
    src.value = base.src;
    const error = el(form, "p", "", "bad");
    error.id = "err";
    error.setAttribute("role", "alert");
    if (base === spec && patch)
      act(
        form,
        "Use suggestion",
        () => {
          src.value = patch.code;
          clearFeedback();
          src.focus();
        },
        "link",
      );
    const heading = el(form, "div", "", "pair examples");
    el(heading, "h3", "Examples");
    const limit = el(heading, "span");
    const columns = el(form, "div", "", "columns");
    el(columns, "span", "Input");
    el(columns, "span", "Expected output");
    const list = el(form, "div", "", "samples");
    const more = act(form, "+ Add example", () => {
      const row = add();
      clearFeedback();
      row.querySelector("textarea").focus();
    }, "link", "add");
    function clearFeedback() {
      error.textContent = original.textContent = "";
      if (!error.isConnected) entry.after(error);
      const invalid = form.querySelector("[aria-invalid]");
      if (invalid) {
        invalid.removeAttribute("aria-invalid");
        invalid.removeAttribute("aria-describedby");
      }
      count.textContent = fmt(src.value.length) + " / 1,024";
      count.classList.toggle("over", src.value.length > 1024);
      limit.textContent = list.children.length + " / 12";
      more.disabled = list.children.length >= 12;
      Array.from(list.children).forEach((row, i) => {
        row.querySelector("output").textContent = "";
        row.querySelectorAll("textarea").forEach((a) =>
          a.setAttribute("aria-label", a.placeholder + " for example " + (i + 1)),
        );
        row.querySelector("button").setAttribute("aria-label", "Remove example " + (i + 1));
      });
    }
    form.addEventListener("input", clearFeedback);
    const add = (x = "", y = "") => {
      const row = el(list, "div", "", "row");
      ["Input", "Expected output"].forEach((hint, i) => {
        const a = el(row, "textarea");
        a.placeholder = hint;
        a.value = i ? y : x;
        a.rows = Math.min(3, a.value.split("\n").length);
        a.spellcheck = false;
        a.autocapitalize = "off";
      });
      act(row, "×", () => {
        const next = row.nextElementSibling || row.previousElementSibling;
        row.remove();
        clearFeedback();
        (next?.querySelector("textarea") || more).focus();
      }, "plain");
      el(row, "output").setAttribute("aria-live", "off");
      return row;
    };
    (base === spec ? currentTests() : base.tests).forEach(([x, y]) => add(x, y));
    const unanswered = include && !response && info.probe;
    const extra = include && (unanswered || list.children.length < 12) && add(unanswered?.x);
    const options = el(form, "details");
    el(options, "summary", "Optional inputs to ask about");
    const pool = el(options, "textarea");
    pool.setAttribute("aria-label", "Optional inputs to ask about");
    pool.placeholder = "One per line, up to 32. Leave blank to generate.";
    pool.rows = 2;
    pool.value = (base.pool || []).join("\n");
    options.open = !!pool.value;
    const controls = el(form, "div", "", "controls");
    const original = el(controls, "p");
    original.id = "original";
    original.setAttribute("role", "status");
    const bar = el(controls, "div", "", "actions");
    clearFeedback();
    const issue = (field, message) => {
      const row = field.closest(".row");
      if (row) row.append(error);
      else (field === src ? entry : field).after(error);
      error.textContent = message;
      field.setAttribute("aria-invalid", "true");
      field.setAttribute("aria-describedby", "err");
      field.focus({ preventScroll: true });
      field.scrollIntoView({ block: "center" });
    };
    const go = (action) => {
      clearFeedback();
      const tests = [];
      const seen = new Map();
      if (!list.children.length) return issue(more, "Add at least one example.");
      if (list.children.length > 12)
        return issue(list.lastElementChild.querySelector("textarea"), "Remove one example to run with up to 12.");
      for (const row of list.children) {
        const [input, expected] = row.querySelectorAll("textarea");
        const prefix = "Example " + (tests.length + 1);
        const key = input.value.replace(/\n+$/, "");
        if (!key.trim() || input.value.length > 360 || /[^\n\x20-\x7e]/.test(input.value))
          return issue(input, prefix + " needs 1–360 ASCII input characters.");
        if (seen.has(key)) return issue(input, prefix + " repeats the input from example " + seen.get(key) + ".");
        if (!editor.clean(expected.value) || expected.value.length > 512 || /[^\n\x20-\x7e]/.test(expected.value))
          return issue(expected, prefix + " needs 1–512 ASCII characters of expected output.");
        seen.set(key, tests.length + 1);
        tests.push([input.value, expected.value]);
      }
      const probes = pool.value
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const prev = custom;
      try {
        if (action === "check") {
          const { checks } = editor.inspect(src.value, tests);
          let passed = 0;
          checks.forEach(({ actual, y, error }, i) => {
            const output = list.children[i].querySelector("output");
            const ok = actual === y;
            passed += +ok;
            output.className = ok ? "good" : "bad";
            output.textContent = error ? "Stopped · " + error : (ok ? "Pass" : "Mismatch") + " · Printed " + show(actual);
          });
          original.textContent = "Original script · " + passed + " of " + checks.length + " pass";
          // Keep short results together. On a longer list, reveal the first mismatch.
          const problem = list.querySelector("output.bad")?.parentElement;
          const visible = modal.clientHeight - controls.offsetHeight - 85;
          const target = problem && list.offsetHeight > visible ? problem : list;
          target.scrollIntoView({ block: "nearest" });
          return;
        }
        if (probes.length > 32 || probes.some((x) => x.length > 360 || /[^\x20-\x7e]/.test(x))) {
          options.open = true;
          return issue(pool, "Use at most 32 lines of up to 360 ASCII characters each.");
        }
        custom = { ...examples.custom, src: src.value, tests, pool: probes };
        run("custom", action === "rule");
        close();
        focus();
      } catch (e) {
        custom = prev;
        issue(src, e.message);
        if (e.line && e.column) {
          const start = src.value.split("\n", e.line - 1).join("\n").length + (e.line > 1 ? 1 : 0) + e.column - 1;
          src.setSelectionRange(start, start + 1);
        }
      }
    };
    act(bar, "Run editor", () => go("run"), "primary", "go");
    act(bar, "Check original", () => go("check"), "soft", "check");
    if (lesson) act(bar, "Use rule only", () => go("rule"), "soft", "apply");
    act(bar, "Cancel", close);
    if (extra) extra.querySelectorAll("textarea")[unanswered ? 1 : 0].focus();
  }
  function about() {
    const root = open("How Mend works");
    for (const [h, p] of [
      [
        "1. A small model ranks changes",
        "A 123,027-parameter convolutional network trained on earlier and later Python submissions ranks local token edits. Its 8-bit weights and scales take up 127,635 bytes. Height limit is an example it solves.",
      ],
      [
        "2. Code runs the experiments",
        "A limited Python interpreter tests suggestions. If no edit fits, a separate search can try arithmetic formulas in scripts ending in print(a op b). The photo example uses this fallback.",
      ],
      [
        "3. You settle a disagreement",
        "If several programs fit, Mend tries to find an input that splits them. Your answer selects a candidate. You can keep a two-variable formula and its numeric checks as a tiny file.",
      ],
      [
        "4. Memory travels",
        "A saved operation can be tried in another program with different names. This path uses no neural inference. The model weights never change. Only the rule travels.",
      ],
      [
        "What could go wrong?",
        "These are chosen examples with related calculations. A rule can fit every example and still be wrong. This browser only supports part of Python. Check the code and test it independently before use.",
      ],
      [
        "Local by design",
        "Everything runs in this page. There is no account, network request or automatic storage. Keep your tab open or save your rule before leaving.",
      ],
    ]) {
      el(root, "h3", h);
      el(root, "p", p);
    }
  }
  function startOver() {
    if (!lesson && custom === examples.custom) return reset();
    const root = open("Start over?");
    el(root, "p", "Clear this tab’s rule and edits. Downloaded files stay on your device.");
    const bar = el(root, "div", "", "actions");
    act(
      bar,
      "Start over",
      () => {
        close();
        reset();
      },
      "primary",
      "reset",
    );
    if (lesson) act(bar, "Save rule ↓", saveRule, "soft");
    act(bar, "Cancel", close);
  }
  $("again").onclick = startOver;
  $("about").onclick = about;
  $("vault").onclick = vault;
  $("detail").onclick = details;
  $("edit").onclick = () => edit();
  $("export").onclick = () => download(spec.file, changed().trimEnd() + "\n", "text/plain");
  document.querySelectorAll("[data-job]").forEach((b) => (b.onclick = () => run(b.dataset.job)));
  $("custom").onclick = () => edit(false, custom);
  run("photos", false, true);
})();
