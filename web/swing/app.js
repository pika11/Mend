"use strict";
(() => {
  const by = (id) => document.getElementById(id),
    story = by("story"),
    dialog = by("modal");
  const esc = (x) =>
    String(x).replace(
      /[&<>"']/g,
      (s) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[s],
    );
  const net = readMendNetwork(packet),
    editor = createMendEditor(net, consolePython);
  const engine = createExchange(editor);
  const off = () => {
    throw Error("No model calls during transfer.");
  };
  const memory = createExchange(
    createMendEditor({ ...net, forward: off, rank: off, profile: off }, consolePython),
  );
  const draw = createDecks(by("discs"));
  function notice(message = "") {
    by("notice").hidden = !message;
    by("notice").textContent = message;
  }
  const play = createSound(paintAudio, notice);
  const icons = (name) => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
  const btn = (action, title, style = "quiet") =>
    '<button class="' +
    style +
    '" data-do="' +
    action +
    '">' +
    title +
    (style === "primary" ? icons("arrow") : "") +
    "</button>";
  const title = (n, header, headline, type = "") =>
    '<div class="status ' +
    type +
    '"><i></i>' +
    header +
    "<span>0" +
    n +
    " / 04</span></div><h1>" +
    headline +
    "</h1>";
  const tag = (text, col = "") => '<b class="tag ' + col + '">' + text + "</b>";
  function row(letter, label, checks, color = "") {
    const passes = checks.filter((v) => v).length;
    return (
      '<div class="row">' +
      tag(letter, color) +
      esc(label) +
      '<div class="dots" aria-hidden="true">' +
      checks.map((v) => '<i class="' + (v ? "good" : "bad") + '"></i>').join("") +
      "</div><span>" +
      passes +
      " / " +
      checks.length +
      " passed</span></div>"
    );
  }
  const card = (content) => '<div class="card">' + content + "</div>";
  const codeBox = (s) => '<div class="codeBox">' + esc(s) + "</div>";
  const bottom = (s) => '<div class="bottom">' + s + "</div>";
  const score = (program, rows) => rows.map(([x, y]) => editor.observed(program, x) === y);
  const line = (p, joined = false) => {
    if (!p) return "";
    const {
      seq,
      change: { i, k },
    } = p;
    const n = seq.slice(0, i).filter((s) => s === "@line").length;
    const s = p.code.split("\n")[n] || p.code;
    const inserted = editor.sourceFor(seq.slice(i, k)) || "";
    const at = s.indexOf(inserted);
    const marked =
      inserted && at >= 0
        ? esc(s.slice(0, at)) + "<mark>" + esc(inserted) + "</mark>" + esc(s.slice(at + inserted.length))
        : esc(s);
    return '<div class="' + (joined ? "sample" : "codeBox") + '">' + marked + "</div>";
  };
  const saveLink = () =>
    btn("save", icons("down") + " Save " + new TextEncoder().encode(saved).length + " bytes");
  const meter = Array.from({ length: 16 }, () =>
    by("meter").appendChild(document.createElement("span")),
  );
  const channels = ["soloA", "all", "soloB"].map((v) => document.querySelector('[data-do="' + v + '"]'));
  const rate = by("rate"),
    preferred = [
      [3, 2],
      [5, 4],
      [4, 3],
      [7, 4],
      [2, 3],
      [3, 4],
      [5, 3],
    ];
  for (let i = 1; i <= 9; i++)
    for (let j = 1; j <= 9; j++)
      if (i !== j && !preferred.some(([n, d]) => n === i && d === j)) preferred.push([i, j]);
  for (let [n, d] of preferred) {
    const opt = document.createElement("option");
    opt.value = n + "-" + d;
    opt.textContent = n + "∶" + d;
    rate.appendChild(opt);
  }
  let task,
    phase,
    result,
    saved,
    question,
    trial,
    final,
    choice,
    loaded = false,
    changed = false;
  let mode,
    mixNames,
    activeFrame = -1,
    activePower = null,
    playing = null;
  function reset(preserve = false) {
    play.stop(true);
    if (!preserve) {
      task = swingTasks(...rate.value.split("-").map(Number));
      changed = false;
    }
    phase = "initial";
    result = null;
    saved = null;
    question = null;
    trial = null;
    final = null;
    choice = null;
    loaded = false;
    notice();
    render();
  }
  function paintAudio(frame, k, time, running, channel) {
    draw({ ...frame, time, running, active: channel, ...mode });
    if (playing !== running) {
      activeFrame = -1;
      playing = running;
      by("play").setAttribute("aria-pressed", String(running));
      by("play").innerHTML = icons(running ? "stopIcon" : "playIcon") + (running ? " Stop" : " Listen");
    }
    if (activeFrame === k && activePower === channel) return;
    activeFrame = k;
    activePower = channel;
    const [a, b] = [channel === "b" ? null : frame.a, channel === "a" ? null : frame.b];
    meter.forEach(
      (el, i) =>
        (el.className =
          i === a && i === b
            ? mode.changed
              ? "c"
              : "ab"
            : i === a
              ? mode.fixed
                ? "c"
                : "a"
              : i === b
                ? mode.rightFixed
                  ? "c"
                  : "b"
                : ""),
    );
    by("readout").textContent =
      channel === "both" ? mixNames[1] : channel === "a" ? mixNames[0] : mixNames[2];
    by("step").textContent = "Tick " + String(k).padStart(2, "0");
    by("transport").textContent = !running
      ? a === null && b === null
        ? "REST"
        : a === b
          ? "LIGHT " + a
          : a !== null && b !== null
            ? a + "  /  " + b
            : "LIGHT " + (a ?? b)
      : a == null && b == null
        ? "REST"
        : a === b
          ? "IN SYNC"
          : a == null || b == null
            ? "SOLO"
            : "DRIFT";
    channels.forEach((el, i) =>
      el.setAttribute("aria-pressed", String(["a", "both", "b"][i] === channel)),
    );
  }
  function audition(first, second, a = "A", b = "B", firstOK = false, secondOK = false) {
    const timeline = Array.from({ length: 64 }, (_, k) => {
      function sample(program) {
        const out = editor.observed(program, k + " 0 16");
        return out !== null && /^(?:[0-9]|1[0-5])$/.test(out) ? +out : null;
      }
      return { a: sample(first), b: sample(second) };
    });
    mode = {
      leftName: a,
      rightName: b,
      fixed: firstOK,
      rightFixed: secondOK,
      changed: firstOK || secondOK,
    };
    activePower = null;
    activeFrame = -1;
    mixNames = [a, a + "+" + b, b];
    channels.forEach((node, i) => (node.textContent = mixNames[i]));
    by("trackA").setAttribute("aria-label", "Listen to " + a);
    by("trackB").setAttribute("aria-label", "Listen to " + b);
    play.set(timeline, "both", question ? Number(question.x.split(" ")[0]) : 10);
  }
  function pairRecords() {
    return [editor.inspect(task.left, task.tests), editor.inspect(task.right, task.tests)];
  }
  function render() {
    const { tests } = task;
    const transfer = ["question", "done", "old", "nomatch"].includes(phase);
    by("power").textContent = transfer ? "Model off" : "Local";
    by("device").textContent = transfer ? "Model off · local rule only" : "Offline · 123,027 parameters";
    if (phase === "initial") {
      const [a, b] = pairRecords();
      story.innerHTML =
        title(1, "A tiny coding experiment", "Two broken loops.<br><em>One good beat?</em>") +
        "<p>" +
        (changed
          ? "Both scripts should follow the same rhythm. Run the tests to see if one can teach the other."
          : "One script gets the speed wrong. The other loops too soon. Can a tiny editor make a working program from the two failures?") +
        "</p>" +
        card(
          row("A", changed ? "First script" : "Wrong speed", score(a.original, tests)) +
            row("B", changed ? "Second script" : "Short loop", score(b.original, tests), "b"),
        ) +
        btn("learn", "Mix the two scripts", "primary") +
        '<p class="note">Listen first, or change the rate to try another rhythm.</p>';
      audition(a.original, b.original);
    } else if (phase === "mixed" || phase === "failed") {
      const total = result.a.list.length + result.b.list.length;
      const passing = result.a.solutions.length + result.b.solutions.length;
      const count = result.options.length;
      if (result.patch) {
        story.innerHTML =
          title(2, "Practice complete", "It borrowed<br><em>the missing part.</em>", "good") +
          "<p>" +
          passing +
          " of " +
          total +
          " standard edits passed. Trading fragments produced " +
          count +
          " more candidates. <b>" +
          result.accepted.length +
          " passed every check.</b></p>" +
          line(result.patch) +
          card(row("✓", "New script", score(result.patch.compiled, tests), "c")) +
          btn("keep", "Keep rule & turn model off", "primary") +
          bottom(btn("audit", "Inspect the edits") + saveLink());
        audition(result.patch.compiled, result.patch.compiled, "A", "B", true, true);
      } else {
        story.innerHTML =
          title(2, "No new rule", "No exchange<br><em>passed.</em>") +
          "<p>None of " +
          count +
          " fragment exchanges passed all the checks. Of " +
          total +
          " standard edits, " +
          passing +
          " worked. No new rule was saved.</p>" +
          btn("editor", "Review the scripts", "primary") +
          bottom(btn("audit", "Inspect the edits") + btn("restart", "Start over"));
        audition(result.a.original, result.b.original);
      }
    } else if (phase === "question") {
      const tick = question.x.split(" ")[0];
      story.innerHTML =
        title(
          3,
          "Model off · a third script",
          "They disagree<br><em>on tick " + esc(tick) + ".</em>",
          "ask",
        ) +
        "<p>The light controller passes both checks, with or without the edit. Swing found their first disagreement. <b>Which light should turn on?</b></p>" +
        codeBox("tick " + tick + "   ·   offset 0   ·   16 lights") +
        '<div class="answers"><button class="choice" data-do="old"><span>Keep original</span>Light ' +
        esc(question.old) +
        '</button><button class="choice green" data-do="alt"><span>Use the rule</span>Light ' +
        esc(question.alt) +
        "</button></div>" +
        '<p class="note">Lights start at zero. Match the ' +
        task.n +
        "∶" +
        task.d +
        " rhythm, or keep the original timing.</p>" +
        bottom(btn("audit", "See both programs") + saveLink());
      const alt = trial.options.find((p) => editor.passes(p.compiled, task.transfer));
      audition(trial.original, alt.compiled, "C", "Δ", false, true);
    } else if (phase === "nomatch") {
      story.innerHTML =
        title(3, "Model off", "No useful<br><em>difference.</em>") +
        "<p>No safe suggestion emerged from this rule on the new script. Try another rate or review the two initial checks.</p>" +
        btn("editor", "Review the code", "primary") +
        bottom(btn("restart", "Reset"));
      audition(trial.original, trial.original, "C", "C");
    } else {
      const accepted = phase === "done";
      const tests = task.verify;
      const patch = accepted ? final.patch.compiled : trial.original;
      const passed = score(patch, tests),
        valid = passed.every(Boolean);
      const text = accepted
        ? valid
          ? "One rule.<br><em>Zero model calls.</em>"
          : "This rule<br><em>missed a check.</em>"
        : "You kept<br><em>the original.</em>";
      story.innerHTML =
        title(4, "Model off · extra checks", text, accepted && valid ? "good" : "") +
        "<p>" +
        (accepted
          ? "A " +
            new TextEncoder().encode(saved).length +
            "-byte edit changed a third program with different names. "
          : "The controller kept its old speed. ") +
        (valid
          ? "It now matches all six extra checks for this rhythm."
          : "The extra checks below use the rhythm from the first two programs.") +
        "</p>" +
        (accepted ? line(final.patch) : codeBox(task.target.split("\n")[1] || task.target)) +
        card(
          row("C", "Before", score(trial.original, tests), "b") +
            row(accepted ? "✓" : "C", "Your choice", passed, accepted ? "c" : "b"),
        ) +
        btn(
          accepted && valid ? "forget" : accepted ? "old" : "alt",
          accepted && valid ? "Compare without memory" : "Try the other answer",
          "primary",
        ) +
        bottom(saveLink() + btn("python", icons("down") + " Save .py") + btn("restart", "Reset"));
      const original = loaded ? trial.original : result.patch.compiled;
      audition(original, patch, loaded ? "C" : "✓", "C", !loaded, Boolean(accepted && valid));
    }
  }
  function teach() {
    result = engine.learn(task.left, task.right, task.tests);
    if (result.patch) {
      saved = engine.writeLesson(result.patch);
      phase = "mixed";
    } else phase = "failed";
    render();
  }
  function reuse() {
    trial = memory.inquire(saved, task.target, task.transfer, task.probes);
    question = trial.question;
    phase = question ? "question" : "nomatch";
    render();
  }
  function choose(use) {
    const y = use ? question.alt : question.old;
    final = memory.apply(saved, task.target, task.transfer.concat([[question.x, y]]));
    choice = y;
    if (use && !final.patch) throw Error("The proposed edit failed the chosen example.");
    phase = use ? "done" : "old";
    render();
  }
  function save(name, text, type) {
    const address = URL.createObjectURL(new Blob([text], { type })),
      a = document.createElement("a");
    a.href = address;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(address), 5000);
  }
  function modal(title, html) {
    by("title").textContent = title;
    by("body").innerHTML = html;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  function about() {
    modal(
      "How Swing works",
      '<div class="prose"><h3>Two broken programs</h3><p>Each script takes a tick, an offset and a loop length. It should return a position starting at zero. For 3∶2, move three steps every two ticks and round down. Each deck indexes the same melody with that script’s answer at offset zero and length 16. The two voices differ by an octave. After a successful mix, the same corrected program plays both voices. Compare C with the proposed edit on the Δ deck.</p><h3>Where learning happens</h3><p>A small neural editor trained on earlier Python corrections proposes up to eight changes per script. It also helps rank fragments from B that fit a gap in A. Swing tries up to eight exchanges outside the original 211 edits, and keeps the first to pass seven labeled examples. It saves an edit pattern and nearby symbols. The neural weights stay fixed.</p><h3>What this shows</h3><p>After practice, a new script gets the saved edit and two starting examples. The program asks about the earliest disagreement among 32 other inputs. Six more answers stay outside the choice. All three scripts share one timing rule. These are designed examples. Matching fragments works here even without neural ranking.</p><h3>What stays local</h3><p>The whole experiment runs in this file. Changing the rate restores the starter scripts. It uses a limited Python interpreter, integer inputs and a synthesized music loop. It drops invalid notes. It never runs Python as JavaScript. Your edits and rule stay in this tab until reset or reload. Downloads remain on your device. Review downloaded code before using it.</p></div>',
    );
  }
  function table(rows, pairs) {
    return (
      "<table><thead><tr><th>Input</th><th>Goal</th>" +
      pairs.map(([k]) => "<th>" + esc(k) + "</th>").join("") +
      "</tr></thead><tbody>" +
      rows
        .map(
          ([x, y]) =>
            "<tr><td>" +
            esc(x) +
            "</td><td>" +
            esc(y) +
            "</td>" +
            pairs
              .map(([, p]) => {
                const a = editor.observed(p, x);
                return '<td class="' + (a === y ? "ok" : "fail") + '">' + esc(a ?? "—") + "</td>";
              })
              .join("") +
            "</tr>",
        )
        .join("") +
      "</tbody></table>"
    );
  }
  function inspect() {
    const [a, b] = pairRecords();
    const phase2 = trial && ["question", "done", "old", "nomatch"].includes(phase);
    let text = '<div class="prose">';
    if (phase2) {
      const item = trial.options.find((p) => editor.passes(p.compiled, task.transfer)),
        matched = item
          ? [
              ["Original", trial.original],
              ["Rule", item.compiled],
            ]
          : [["Original", trial.original]];
      text +=
        "<h3>Third script</h3>" +
        codeBox(task.target) +
        (item ? line(item) : "") +
        table(task.transfer, matched);
      if (question)
        text +=
          "<p>First disagreement at input <b>" +
          esc(question.x) +
          "</b>. The original gives " +
          esc(question.old) +
          ", and the learned edit gives " +
          esc(question.alt) +
          ".</p>";
      if (phase === "done" || phase === "old")
        text += "<h3>After your choice</h3>" + table(task.verify, matched);
      text +=
        "<p>Model calls during transfer <b>0</b>. Up to eight applications of the rule are considered. " +
        (loaded ? "You supplied this rule from disk." : "") +
        "</p>";
    }
    if (!loaded) {
      const list = [
        ["A", a.original],
        ["B", b.original],
      ];
      if (result && result.patch) list.push(["New", result.patch.compiled]);
      text +=
        "<h3>Practice checks</h3>" +
        table(task.tests, list) +
        "<h3>A</h3>" +
        codeBox(task.left) +
        "<h3>B</h3>" +
        codeBox(task.right);
      if (result) {
        text +=
          "<p>The editor compared " +
          result.compared +
          " pairs of gaps. " +
          result.proposed +
          " distinct changes outside the menu survived the pattern filter. " +
          result.options.length +
          " were tried after syntax and duplicate checks.</p>";
        if (result.patch) text += "<h3>Selected program</h3>" + codeBox(result.patch.code);
        for (const [label, li] of [
          ["Standard edits for A", result.a.list],
          ["Standard edits for B", result.b.list],
          ["Exchanges", result.options],
        ]) {
          text +=
            "<details><summary>" +
            label +
            " (" +
            li.length +
            ")</summary>" +
            li
              .map(
                (p, i) =>
                  "<p>" +
                  (i + 1) +
                  " · " +
                  score(p.compiled, task.tests).filter(Boolean).length +
                  " / " +
                  task.tests.length +
                  " passed</p>" +
                  codeBox(p.code),
              )
              .join("") +
            "</details>";
        }
      }
    }
    if (saved)
      text +=
        "<h3>Portable edit</h3>" +
        codeBox(saved) +
        "<p>The stored edit includes symbol context. Opening a rule applies it to this demo’s third script. It is possible for a different rate to fail the checks.</p>";
    modal("Execution record", text + "</div>");
  }
  function fields() {
    modal(
      "Edit the scripts",
      '<div class="prose"><p>Use short integer programs with three inputs. Swing keeps the same checks for the selected ' +
        task.n +
        "∶" +
        task.d +
        " rate. A and B must both fail. Saving clears any previous rule.</p></div>" +
        [
          ["left", "A · The receiving program"],
          ["right", "B · The source of fragments"],
          ["target", "C · Transfer with the model off"],
        ]
          .map(
            ([id, label]) =>
              '<label class="field" for="src-' +
              id +
              '">' +
              label +
              '</label><textarea rows="4" maxlength="1024" id="src-' +
              id +
              '" autocomplete="off" autocapitalize="off" spellcheck="false">' +
              esc(task[id]) +
              "</textarea>",
          )
          .join("") +
        '<div class="editorError" id="editError" role="alert"></div>' +
        btn("apply", "Use these scripts", "primary") +
        '<div class="toolbar">' +
        btn("restore", "Restore the original examples") +
        "</div>",
    );
  }
  function update() {
    try {
      const next = { ...task };
      for (const id of ["left", "right", "target"]) {
        const src = by("src-" + id).value.trim();
        const test = id === "target" ? task.transfer : task.tests;
        const item = editor.inspect(src, test);
        if (item.seq.length > 128 || item.checks.some((r) => r.actual === null))
          throw Error("Use at most 128 symbols and print a result for every input.");
        if (id === "target" && item.broken)
          throw Error("The third script needs to pass its two initial checks.");
        if (id !== "target" && !item.broken)
          throw Error("Both practice scripts must fail at least one check.");
        next[id] = src;
      }
      if (JSON.stringify(editor.tokens(next.left)) === JSON.stringify(editor.tokens(next.right)))
        throw Error("A and B must differ.");
      task = next;
      changed = true;
      dialog.close();
      reset(true);
    } catch (err) {
      by("editError").textContent = err.message;
    }
  }
  function compare() {
    const picks = task.transfer.concat([[question.x, choice]]);
    const cold = memory.apply(null, task.target, picks);
    const warm = memory.apply(saved, task.target, picks);
    if (cold.patch || !warm.patch) throw Error("Unexpected comparison.");
    modal(
      "The same script, twice",
      '<div class="prose"><p>Both runs use the starting examples and your answer. The model stays off. Without the edit the controller has no proposal to try. With the edit it can reuse the timing rule.</p>' +
        table(task.verify, [
          ["Empty", cold.original],
          ["Saved", warm.patch.compiled],
        ]) +
        "<p>This comparison removes the rule for one run. Use Reset to clear it from this tab.</p>" +
        btn("close", "Back to the mix", "primary") +
        "</div>",
    );
  }
  const commands = {
    restart: () => reset(),
    restore: () => {
      dialog.close();
      reset();
    },
    close: () => dialog.close(),
    editor: fields,
    learn: teach,
    apply: update,
    keep: reuse,
    old: () => choose(false),
    alt: () => choose(true),
    save: () => save("tempo.swing.json", saved, "application/json"),
    load: () => by("upload").click(),
    forget: compare,
    about,
    audit: inspect,
    python: () => save("lights.py", (final.patch ? final.patch.code : task.target) + "\n", "text/plain"),
    play: () => (play.playing ? play.stop() : play.start()),
    soloA: () => play.select("a"),
    soloB: () => play.select("b"),
    all: () => play.select("both"),
    deckA: () => {
      play.select("a");
      if (!play.playing) play.start();
    },
    deckB: () => {
      play.select("b");
      if (!play.playing) play.start();
    },
  };
  document.addEventListener("click", (e) => {
    const node = e.target.closest("[data-do]");
    if (!node || node.disabled) return;
    notice();
    try {
      commands[node.dataset.do]();
    } catch (err) {
      notice(err.message || "Unable to use this script.");
    }
  });
  rate.addEventListener("change", () => reset());
  by("upload").addEventListener("change", async function () {
    const file = this.files[0];
    this.value = "";
    if (!file) return;
    try {
      if (file.size > 1024) throw Error("The rule must fit in 1 KB.");
      const data = await file.text();
      memory.readLesson(data);
      const probe = memory.inquire(data, task.target, task.transfer, task.probes);
      if (!probe.question) throw Error("That rule does not separate two behaviors here.");
      result = null;
      saved = data;
      loaded = true;
      notice();
      reuse();
    } catch {
      notice("Can't use that rule here. Open a small Swing JSON file with a compatible change.");
    }
  });
  reset();
})();
