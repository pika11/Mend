"use strict";

(() => {
  const api = acquireVsCodeApi();
  const el = (id) => document.getElementById(id);
  const make = (tag, content, cls) => {
    const n = document.createElement(tag);
    if (content !== undefined) n.textContent = content;
    if (cls) n.className = cls;
    return n;
  };
  let state = null;
  let selected = 0;

  function post(type, extras = {}) {
    api.postMessage({ type, generation: state?.generation, ...extras });
  }

  function action(title, type, cls = "", index) {
    const b = make("button", title, cls);
    b.dataset.action = type;
    if (index !== undefined) b.dataset.index = String(index);
    return b;
  }

  function codeLine(line, start, n, edited) {
    const wrapper = make("div", undefined, "code " + (edited ? "new" : "old"));
    wrapper.append(make("span", edited ? "+" : "−", "sign"));
    const code = make("code");
    if (!line) code.append("∅");
    code.append(line.slice(0, start));
    if (n) code.append(make("mark", line.slice(start, start + n)));
    code.append(line.slice(start + n));
    wrapper.append(code);
    return wrapper;
  }

  function summary(value) {
    if (value.length > 72) return value.trim().slice(0, 68) + "…";
    return value.trim() || (value.length ? "space" : "∅");
  }

  function choose(index) {
    selected = index;
    const item = state.changes[selected];
    if (!item) return;
    const active = item.memory != null;
    const n = state.changes.length;
    el("headline").textContent = active ? "From your lesson" : "Suggested edit";
    el("position").textContent = "Line " + (item.line + 1) + " · " + (index + 1) + " / " + n;
    el("diff").replaceChildren(
      codeLine(item.before, item.block ? 0 : item.column, item.removed.length, false),
      codeLine(item.after, item.block ? 0 : item.column, item.replacement.length, true),
    );
    for (const b of el("choices").querySelectorAll("button")) {
      b.setAttribute("aria-pressed", String(+b.dataset.pick === index));
    }
  }

  function guide() {
    const box = el("guide");
    box.replaceChildren();
    box.hidden = !state.guide;
    if (state.offer) {
      box.append(
        make("b", "01  /  Teach a missing operation"),
        make(
          "p",
          "Each take lasts 90 seconds. The model missed the conversion to whole minutes. Teach it with this worked example, rounding down.",
        ),
        action("Add * 3 // 2 and learn", "demoLearn", "primary"),
      );
    } else if (state.guide === "learned") {
      box.append(
        make("b", "02  /  One example stored"),
        make(
          "p",
          "Open a different script with the same timing rule. Turn off the model and try the lesson on a new variable.",
        ),
        action("Try with the model off", "transfer", "primary"),
      );
    } else if (state.guide === "transfer" && !state.canRemember) {
      box.append(
        make("b", "03  /  The names have changed"),
        make(
          "p",
          "Check the proposed line. Seven clips of 90 seconds should give 10 whole minutes. Switch to Model only to compare the suggestions.",
        ),
      );
    } else box.hidden = true;
  }

  function render() {
    const s = state;
    el("file").textContent = s.file || "No script linked";
    el("file").title = s.file;
    el("refresh").hidden = !s.file;
    el("explain").textContent =
      s.mode === "lessons"
        ? "Neural scoring off. Match saved changes by context."
        : s.mode === "model"
          ? "Rank with the bundled model. Ignore saved lessons."
          : "Try your session’s lessons, then the bundled model.";
    for (const b of document.querySelectorAll("[data-mode]")) {
      b.setAttribute("aria-pressed", String(s.mode === b.dataset.mode));
    }
    el("notice").hidden = !s.message && !s.progress;
    el("notice").textContent = s.progress ? "Checking the current script…" : s.message;
    el("notice").classList.toggle("bad", s.warning);
    guide();
    el("selection").hidden = !s.changes.length;
    el("choices").replaceChildren();
    for (const [i, item] of s.changes.entries()) {
      const label = item.memory == null ? "Model" : "Lesson " + (item.memory + 1);
      const b = make("button", undefined, "choice");
      b.dataset.pick = String(i);
      b.title = item.after;
      b.append(
        make("span", "L" + (item.line + 1), "number"),
        make("code", summary(item.removed) + " → " + summary(item.replacement)),
        make("span", label, "origin"),
      );
      el("choices").append(b);
    }
    choose(Math.min(selected, Math.max(0, s.changes.length - 1)));
    el("empty").hidden = !!(
      s.changes.length ||
      s.message ||
      s.progress ||
      s.canRemember ||
      s.guide === "learned"
    );
    el("empty").textContent =
      s.mode === "lessons" && !s.lessons.length
        ? "Memory is empty. Start teaching, make a change in the editor and choose Learn my edit."
        : "No local change fits here. Try a short, syntactically valid Python script.";
    el("lessons").replaceChildren();
    for (const [i, t] of s.lessons.entries()) {
      const row = make("div", undefined, "lesson");
      const details = make("div", undefined, "summary");
      details.append(
        make("code", t.title),
        make("span", t.outside ? "Beyond the model’s menu" : "Also in the model’s menu"),
      );
      const remove = action("Remove", "remove", "ghost", i);
      remove.setAttribute("aria-label", "Remove lesson " + (i + 1));
      row.append(details, make("span", t.bytes + " B", "size"), remove);
      el("lessons").append(row);
    }
    el("teach").replaceChildren();
    if (s.capture) {
      const finish = action("Learn my edit", "learn", "primary");
      finish.disabled = !s.canTeach;
      el("teach").append(finish, action("Cancel", "cancel"));
    } else if (s.canRemember) {
      el("teach").append(action("Keep this edit as a lesson", "remember"));
    } else if (s.file && !s.stale) {
      el("teach").append(action("Start teaching", "capture"));
    }
    el("reset").hidden = !s.lessons.length && !s.capture;
    for (const b of document.querySelectorAll("button")) {
      b.disabled =
        s.progress || (b.dataset.action === "learn" && !s.canTeach) || ("mode" in b.dataset && !s.file);
    }
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !state || state.progress || b.disabled) return;
    if ("pick" in b.dataset) choose(+b.dataset.pick);
    else if (b.dataset.mode) post("mode", { mode: b.dataset.mode });
    else if (b.dataset.action)
      post(b.dataset.action, { index: "index" in b.dataset ? +b.dataset.index : selected });
  });

  window.addEventListener("message", (e) => {
    if (!Number.isSafeInteger(e.data?.generation) || (state && e.data.generation < state.generation))
      return;
    if (state?.generation !== e.data.generation) selected = 0;
    state = e.data;
    render();
  });
  post("ready");
})();
