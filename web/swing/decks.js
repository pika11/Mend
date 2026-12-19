/* A two-platter instrument. The needles, position lights and beat display follow interpreter output. */
"use strict";
function createDecks(canvas) {
  const W = 672,
    H = 355,
    TAU = Math.PI * 2,
    c = canvas.getContext("2d");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const warm = "#ff7548",
    cool = "#8bb1ff",
    green = "#d7f876";
  const textures = new Map();
  function circle(g, x, y, r, fill, stroke, w = 1) {
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    if (fill) {
      g.fillStyle = fill;
      g.fill();
    }
    if (stroke) {
      g.lineWidth = w;
      g.strokeStyle = stroke;
      g.stroke();
    }
  }
  function gradient(g, x, y, u, v, colors) {
    const grad = g.createLinearGradient(x, y, u, v);
    colors.forEach((s, i) => grad.addColorStop(i / (colors.length - 1), s));
    return grad;
  }
  function line(g, x, y, u, v, color, w = 1) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(u, v);
    g.strokeStyle = color;
    g.lineWidth = w;
    g.stroke();
  }
  function text(g, s, x, y, color, size, weight = 550, face = "Menlo, monospace") {
    g.font = weight + " " + size + "px " + face;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = color;
    g.fillText(s, x, y);
  }
  function disc() {
    if (textures.has("platter")) return textures.get("platter");
    const surface = document.createElement("canvas");
    surface.width = surface.height = 680;
    const g = surface.getContext("2d");
    g.scale(2, 2);
    g.translate(170, 170);
    g.shadowColor = "#0008";
    g.shadowBlur = 12;
    g.shadowOffsetY = 8;
    circle(g, 0, 0, 151, "#161719");
    g.shadowColor = "transparent";
    circle(
      g,
      0,
      0,
      151,
      null,
      gradient(g, -70, -140, 70, 135, ["#939495", "#303133", "#2d2e31", "#8f9190"]),
      1.8,
    );
    circle(g, 0, 0, 146, "#252627", "#09090a", 3);
    for (let k = 0; k < 128; k++) {
      const t = (k * TAU) / 128,
        r = 145;
      line(
        g,
        Math.cos(t) * (k % 4 === 0 ? 138 : 141),
        Math.sin(t) * (k % 4 === 0 ? 138 : 141),
        Math.cos(t) * r,
        Math.sin(t) * r,
        k % 4 === 0 ? "#e4e0ca" : "#90928d",
        k % 4 === 0 ? 1.65 : 1.15,
      );
    }
    circle(g, 0, 0, 135, "#0e1012", "#777978", 1.2);
    circle(g, 0, 0, 131, "#141518", "#020203", 1);
    for (let k = 0; k < 65; k++) {
      const r = 61 + k * 1.06;
      circle(
        g,
        0,
        0,
        r,
        null,
        k % 17 < 2 ? "#37383a" : k % 3 === 0 ? "#252627" : "#2d2e31",
        k % 15 === 0 ? 0.7 : 0.37,
      );
    }
    g.save();
    g.beginPath();
    g.arc(0, 0, 132, 0, TAU);
    g.clip();
    for (let angle of [0.83, 1.3, 3.97, 4.5]) {
      g.save();
      g.rotate(angle);
      const l = gradient(g, -52, 0, 52, 0, [
        "#cbc8d200",
        "#c9c8df12",
        "#c8c8d92c",
        "#e0e1f113",
        "#cccbee00",
      ]);
      g.fillStyle = l;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(-66, 151);
      g.lineTo(66, 151);
      g.fill();
      g.restore();
    }
    g.restore();
    circle(g, 0, 0, 62, "#111214", "#424348", 0.8);
    circle(g, 0, 0, 59, null, "#050508");
    textures.set("platter", surface);
    return surface;
  }
  function label(letter, col, angle) {
    c.save();
    c.rotate(angle);
    circle(c, 0, 0, 55, col, "#040506", 0.75);
    c.save();
    c.beginPath();
    c.arc(0, 0, 54, 0, TAU);
    c.clip();
    c.rotate(-0.55);
    for (let i = 0; i < 7; i++) {
      c.beginPath();
      c.arc(18, 42, 21 + i * 5, Math.PI * 1.05, Math.PI * 1.96);
      c.lineWidth = 2;
      c.strokeStyle = "#1b1b20";
      c.stroke();
    }
    c.restore();
    text(c, letter, -19, -15, "#17181a", 42, 900, "Arial, sans-serif");
    text(c, "45", 19, -32, "#17181a", 11, 700, "Arial, sans-serif");
    c.fillStyle = "#17181a";
    c.fillRect(-2, -51, 4, 9);
    circle(c, 0, 0, 5.7, "#17181a");
    c.restore();
    circle(c, 0, 0, 4, gradient(c, -2, -4, 3, 4, ["#f6f3e8", "#a8abb0", "#737679"]));
  }
  function tonearm(mirror, read, accent) {
    c.save();
    if (mirror) c.scale(-1, 1);
    c.translate(-127, -129);
    c.shadowColor = "#000b";
    c.shadowBlur = 8;
    c.shadowOffsetY = 6;
    circle(c, 0, 0, 20, "#17181a", "#515357", 1.8);
    circle(
      c,
      0,
      0,
      16,
      gradient(c, -15, -15, 15, 15, ["#a1a5a3", "#2c2d2d", "#4c4d51", "#acacac"]),
      "#19191b",
    );
    c.shadowColor = "transparent";
    c.rotate(-0.19 - (read || 0) * 0.007);
    c.fillStyle = "#242529";
    c.fillRect(-8, -22, 16, 37);
    for (let i = 0; i < 5; i++) line(c, -8, -21 + i * 2.3, 8, -21 + i * 2.3, "#aaa9a3", 0.8);
    c.shadowColor = "#000c";
    c.shadowOffsetY = 8;
    c.shadowBlur = 5;
    c.lineCap = "round";
    for (const [color, w, dx] of [
      ["#191a1b", 12, 0],
      ["#777a79", 8, 0],
      ["#dbdcd7", 4, -1],
      ["#fffff1", 1, -2.5],
    ]) {
      c.beginPath();
      c.moveTo(dx, 0);
      c.lineTo(dx, 80);
      c.quadraticCurveTo(dx, 94, dx + 14, 102);
      c.lineTo(dx + 32, 115);
      c.lineWidth = w;
      c.strokeStyle = color;
      c.stroke();
      c.shadowColor = "transparent";
    }
    circle(c, 0, 0, 10, gradient(c, 0, -9, 0, 10, ["#c5c7c5", "#555757", "#909294"]), "#24252a");
    circle(c, 0, 0, 5, "#333539", "#111", 0.7);
    c.translate(32, 115);
    c.rotate(-0.92);
    c.fillStyle = "#08090b";
    c.fillRect(-9, -6, 18, 30);
    c.fillStyle = accent;
    c.fillRect(-8, -4, 16, 24);
    c.fillStyle = "#17181b";
    c.fillRect(-4, 1, 8, 4);
    c.fillRect(-4, 9, 8, 4);
    c.restore();
  }
  function draw({
    a = 0,
    b = 1,
    fixed = false,
    rightFixed = false,
    changed = false,
    time = 0,
    active = "both",
    running = false,
    leftName = "A",
    rightName = "B",
  } = {}) {
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, W, H);
    const center = H / 2 - 3,
      angle = reduced.matches ? 0 : (time * TAU) / 4;
    for (let k = 0; k < 2; k++) {
      c.save();
      c.translate(k === 0 ? 161 : 511, center);
      const mark = k === 0 ? a : b,
        ok = k ? rightFixed : fixed,
        shade = ok ? green : k ? cool : warm;
      const on = active === "both" || active === (k ? "b" : "a");
      c.drawImage(disc(), -170, -170, 340, 340);
      label(k ? rightName : leftName, shade, angle);
      const t = mark == null ? 0 : mark;
      for (let j = 0; j < 16; j++) {
        const rad = TAU * (j / 16 - 0.25),
          cx = Math.cos(rad) * 116,
          cy = Math.sin(rad) * 116;
        if (j === t && on && mark != null) {
          c.shadowColor = shade;
          c.shadowBlur = 13;
          circle(c, cx, cy, 5, shade);
          c.shadowColor = "transparent";
          circle(c, cx, cy, 2.4, "#fffff5");
        } else circle(c, cx, cy, j % 4 === 0 ? 2.4 : 1.5, j % 4 === 0 ? "#87898a" : "#626365");
      }
      tonearm(Boolean(k), t, shade);
      if (!on) circle(c, 0, 0, 150, "#12131566");
      c.restore();
    }
    for (let i = 0; i < 19; i++) {
      const y = 90 + i * 8;
      c.fillStyle = "#202124";
      c.fillRect(330, y, 12, 4);
      if (i <= (changed ? 17 : running ? 9 + Math.floor(Math.sin(time * 8) * 6) : 6)) {
        c.fillStyle = i > 15 ? "#ff8056" : i > 12 ? "#ffe670" : "#d8ef91";
        c.fillRect(330, y, 12, 4);
      }
    }
    for (const y of [60, 267]) {
      circle(c, 336, y, 10, "#212225", "#19191a", 1.3);
      circle(c, 336, y, 7, gradient(c, 336, y - 8, 336, y + 7, ["#898b8c", "#414347"]));
      line(c, 336, y - 8, 336, y - 2, "#f5f2e9", 1.2);
    }
    c.lineCap = "round";
    for (let j = 0; j < 2; j++) {
      c.save();
      if (j === 1) {
        c.translate(W, 0);
        c.scale(-1, 1);
      }
      const color = changed ? green : j ? cool : warm;
      const dx = changed ? 336 : 317,
        dy = changed ? 326 : 307;
      for (const [w, col, off] of [
        [9, "#17181c", 2],
        [6, color, 0],
        [1.4, "#ffffff62", -1.6],
      ]) {
        c.beginPath();
        c.moveTo(58, 295 + off);
        c.bezierCurveTo(101, 344 + off, 228, 374 + off, dx, dy + off);
        c.lineWidth = w;
        c.strokeStyle = col;
        c.stroke();
      }
      for (const [x, y] of [
        [58, 295],
        [dx, dy],
      ]) {
        circle(c, x, y, 10, "#1a1b1e", "#6d6d6d", 1.5);
        circle(c, x, y, 6, color);
        circle(c, x, y, 2.8, "#252527");
      }
      c.restore();
    }
  }
  return draw;
}
if (typeof module !== "undefined" && module.exports) module.exports = { createDecks };
