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
    for (const [x, y] of checks) {
      const a = editor.observed(info.record.original, x),
        b = patch ? editor.observed(patch.compiled, x) : a;
      const correct = b === editor.clean(y);
      passed += +correct;
      const row = el($("cases"), "tr", "", x === response?.[0] ? "response" : "");
      const first = el(row, "td", x);
      if (x === response?.[0]) first.title = "Your answer";
      el(row, "td", editor.clean(y));
      el(row, "td", show(a), a === editor.clean(y) ? "" : "bad");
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
  function render() {
    const buttons = $("tools"),
      extra = $("extra");
    buttons.replaceChildren();
    extra.replaceChildren();
    $("art").innerHTML = mendPicture(mode, !!patch || (!info.record.broken && reuse));
    document.querySelectorAll("nav button").forEach((b) => {
      if ((b.dataset.job || "custom") === mode) b.setAttribute("aria-current", "step");
      else b.removeAttribute("aria-current");
    });
    text("size", lesson ? size(lesson) : "Memory");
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
      if (patch) {
        message(
          "Rule applied",
          ride ? "Same rule. New job." : "The rule fits.",
          ride
            ? "The rule counts whole vans. This script then multiplies by the hire fee. The neural editor is off."
            : "A saved calculation fits these examples with the neural editor off.",
          "Mend matched the operator, replaced its two variable names and ran every example. Check other inputs before using it.",
          "ok",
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
      }
      act(buttons, "Without the rule", retry, "soft", "without");
      if (ride && patch) act(extra, "Test 74,016 inputs", grid, "link", "grid");
      act(extra, "View memory", vault, "link", "see");
    } else if (patch) {
      const same = preview && lesson && memory.pack(preview) === memory.pack(lesson);
      const neural = patch.origin === "model";
      const count = response
        ? info.options.filter((p, i) => question.outs[i] === response[1]).length
        : info.options.length;
      const detail = neural
        ? "The editor ranked small changes. This one passes all the examples."
        : photos
          ? "Your answer chose a formula. Turn it into a rule that works with different variable names."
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
            : photos
              ? "One formula left."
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
      if (photos) act(extra, "Test 100,050 inputs", grid, "link", "grid");
    } else if (!info.record.broken) {
      message(
        "Kept the original",
        "Examples pass.",
        spec.task,
        "Passing the examples can still miss a bug. Add more cases to test the boundaries.",
        "ok",
      );
      act(buttons, "Add an example", () => edit(), "primary", "more");
    } else {
      message(
        "No fit",
        ride ? "A van too few." : "No repair found.",
        spec.task,
        "None of the attempted changes pass every example. The original is unchanged.",
        "warn",
      );
      if (ride && !lesson) act(buttons, "Teach on photos →", () => run("photos"), "primary", "teach");
      else act(buttons, "Edit & test", () => edit(), "soft", "try");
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
      say("Rule kept in this tab.");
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
    const report = el(root, "h3", "Checking…");
    report.id = "checked";
    report.setAttribute("aria-live", "polite");
    const note = el(root, "p", "These extra answers are used only here. They never feed the search.");
    let seen = 0,
      passed = 0,
      first = "";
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
        if (got === want) passed++;
        else if (!first) first = "Input " + x + " gives " + show(got) + ". Expected " + want + ".";
        seen++;
      } while (seen < total && (seen % 256 !== 0 || performance.now() - t < 12));
      bar.value = seen;
      report.textContent = fmt(passed) + " of " + fmt(seen) + " passed" + (seen === total ? "." : "…");
      if (seen !== total) {
        requestAnimationFrame(batch);
        return;
      }
      report.dataset.done = "true";
      report.className = first ? "bad" : "good";
      note.textContent =
        first ||
        "Every input in this range passed, including " +
          currentTests().length +
          " shown examples. One program, many inputs. Other ranges are untested.";
      const bar2 = el(root, "div", "", "actions");
      if (response)
        act(
          bar2,
          "Change answer",
          () => {
            close();
            run(mode, false);
          },
          "soft",
          "change",
        );
      act(bar2, "Back to script", close, "primary");
    }
    requestAnimationFrame(batch);
  }
  function edit(include = false, base = spec) {
    const root = open("Try a short program");
    el(
      root,
      "p",
      "Use simple integer Python with input and print. No imports or files. Up to 1,024 ASCII characters. Examples can use multiple lines.",
    );
    const entry = el(root, "label", "Your script");
    const src = el(entry, "textarea");
    src.id = "python";
    src.spellcheck = false;
    src.autocapitalize = "off";
    src.rows = 6;
    src.value = base.src;
    const reveal = el(root, "details");
    el(reveal, "summary", "Start from the suggested edit");
    if (base === spec && patch)
      act(
        reveal,
        "Use suggestion",
        () => {
          src.value = patch.code;
          src.focus();
        },
        "soft",
      );
    else reveal.hidden = true;
    el(root, "h3", "Examples");
    el(root, "p", "Enter input on the left and the expected output on the right. Case matters.");
    const list = el(root, "div");
    const add = (x = "", y = "") => {
      if (list.children.length >= 12) return;
      const row = el(list, "div", "", "row");
      ["Input", "Expected output"].forEach((hint, i) => {
        const a = el(row, "textarea");
        a.setAttribute("aria-label", hint);
        a.placeholder = hint;
        a.value = i ? y : x;
        a.rows = Math.min(3, a.value.split("\n").length);
        a.spellcheck = false;
        a.autocapitalize = "off";
      });
      act(row, "×", () => row.remove(), "plain").setAttribute("aria-label", "Remove example");
    };
    (base === spec ? currentTests() : base.tests).forEach(([x, y]) => add(x, y));
    if (include && info.probe) add(info.probe.x);
    act(root, "+ Add example", () => add(), "link", "add");
    const label = el(root, "label", "Optional inputs to ask about");
    const pool = el(label, "textarea");
    pool.placeholder = "One per line, up to 32. Leave blank to generate.";
    pool.rows = 2;
    pool.value = (base.pool || []).join("\n");
    const error = el(root, "p", "", "bad");
    error.id = "err";
    error.setAttribute("role", "alert");
    const bar = el(root, "div", "", "actions");
    const go = (savedOnly) => {
      const tests = Array.from(list.children, (row) =>
        Array.from(row.querySelectorAll("textarea"), (a) => a.value),
      );
      const probes = pool.value
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const prev = custom;
      try {
        if (probes.length > 32 || probes.some((x) => x.length > 360))
          throw Error("Use at most 32 short input lines.");
        custom = { ...examples.custom, src: src.value, tests, pool: probes };
        run("custom", savedOnly);
        close();
        focus();
      } catch (e) {
        custom = prev;
        error.textContent = e.message;
      }
    };
    act(bar, "Run editor", () => go(false), "primary", "go");
    if (lesson) act(bar, "Use rule only", () => go(true), "soft", "apply");
    act(bar, "Cancel", close);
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
