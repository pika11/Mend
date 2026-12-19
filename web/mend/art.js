"use strict";
// Original vector cut-outs. Inputs, candidate counts and decisions come from the live repair session.
function mendPicture(mode, fixed) {
  const orange = "#ff6a38",
    ink = "#192446",
    blue = "#2c4afb",
    lime = "#c6ed73";
  const line = (d, s = ink, w = 2) =>
    '<path d="' +
    d +
    '" fill="none" stroke="' +
    s +
    '" stroke-width="' +
    w +
    '" stroke-linecap="round" stroke-linejoin="round"/>';
  const dot = (x, y, r, c) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + c + '"/>';
  const ticket = (color, stamp) =>
    '<path d="M10 3h164v32a10 10 0 0 0 0 20v32H10V55a10 10 0 0 0 0-20Z" fill="' +
    color +
    '" stroke="' +
    ink +
    '" stroke-width="2.6"/><path d="M134 4v83" stroke="' +
    ink +
    '" stroke-width="2" stroke-dasharray="4 4"/><path d="M30 21h78m-78 9h52m-52 40h84" stroke="' +
    ink +
    '" stroke-width="4"/><text x="29" y="60" font-family="monospace" font-size="25" fill="' +
    ink +
    '" font-weight="bold">' +
    stamp +
    '</text><path d="M145 21v47m6-47v47m4-47v47" stroke="' +
    ink +
    '" stroke-width="3"/>';
  const sparkle = (x, y, c, scale = 1) =>
    '<path transform="translate(' +
    x +
    " " +
    y +
    ") scale(" +
    scale +
    ')" d="M0 -14Q1 -1 14 0Q1 1 0 14Q-1 1 -14 0Q-1 -1 0 -14" fill="' +
    c +
    '" stroke="' +
    c +
    '" stroke-width="2" stroke-linejoin="round"/>';
  let body = "";
  if (mode === "photos") {
    body =
      '<g transform="rotate(-8 215 110)"><rect x="122" y="39" width="192" height="156" rx="4" fill="' +
      ink +
      '"/><rect x="117" y="33" width="192" height="156" rx="4" fill="#fffef6" stroke="' +
      ink +
      '" stroke-width="2.6"/>';
    for (const [x, y] of [
      [222, 47],
      [130, 115],
      [222, 115],
    ]) {
      body +=
        '<rect x="' +
        x +
        '" y="' +
        y +
        '" width="74" height="60" rx="2" fill="#eef0ff" stroke="#9baafa" stroke-width="1.7" stroke-dasharray="5 4"/>' +
        line("M" + (x + 32) + " " + (y + 30) + "h10m-5-5v10", "#9baafa");
    }
    body +=
      '<g class="slide"><clipPath id="pic"><rect x="130" y="47" width="74" height="60" rx="2"/></clipPath><g clip-path="url(#pic)"><path fill="#ffcf94" d="M130 47h74v60h-74z"/>' +
      dot(182, 65, 12, orange) +
      '<path d="M125 94l30-28 35 36v12h-65" fill="' +
      blue +
      '"/><path d="M142 110l48-33 20 8v30H145" fill="' +
      ink +
      '"/><path d="m147 74 8-8 9 9-7-2-3 2-3-2" fill="white"/></g></g>';
    body += '<path d="M176 24l78 4 -5 21 -78 -5Z" fill="#ffe478" fill-opacity=".88"/></g>';
    body +=
      line("M52 131q-4-37 41-44m-20-7 21 7-12 15", blue, 3) +
      sparkle(346, 101, orange, 1.1) +
      sparkle(366, 82, orange, 0.52);
  } else if (mode === "rides") {
    body +=
      '<g transform="translate(91 65) rotate(-3 125 54)">' +
      line("M-44 108H280M-21 56h-20m23 16h-42m70 13h-35", blue, 2.5) +
      '<rect x="32" y="-23" width="63" height="22" rx="5" fill="' +
      blue +
      '" stroke="' +
      ink +
      '" stroke-width="2.5"/>' +
      line("M50-23v22m27-22v22M59-23v-7h10v7", ink, 3) +
      '<path d="M90-1l19-26 18 26 20-38 22 38" fill="' +
      lime +
      '" stroke="' +
      ink +
      '" stroke-width="3"/><path d="M9 6h174q14 0 23 11l30 35q14 10 14 22v16H0V15Q0 6 9 6Z" fill="#ffad44" stroke="' +
      ink +
      '" stroke-width="3"/>';
    for (let i = 0; i < 3; i++) {
      const x = 13 + i * 50;
      body +=
        '<rect x="' +
        x +
        '" y="19" width="41" height="31" rx="4" fill="#fffefa" stroke="' +
        ink +
        '" stroke-width="2.4"/>' +
        dot(x + 20, 34, 7, ink) +
        line("M" + (x + 11) + " 47q10-16 19 0", ink, 5);
    }
    body +=
      '<path d="M171 19h21l27 31h-48Z" fill="#e0f2ff" stroke="' +
      ink +
      '" stroke-width="2.5"/>' +
      line("M165 19v64m7-23h9m-168 7h127", ink, 2.6) +
      dot(239, 67, 6, "#fffddf");
    for (let x of [46, 201])
      body += dot(x, 88, 21, ink) + dot(x, 88, 11, "#fffef4") + dot(x, 88, 4, ink);
    body += "</g>" + sparkle(360, 77, blue) + sparkle(380, 56, blue, 0.57);
  } else if (mode === "budget") {
    body =
      '<g transform="translate(110 83) rotate(-18 90 45)">' +
      ticket(orange, "02") +
      '</g><g transform="translate(141 48) rotate(10 90 45)">' +
      ticket("#ffeb81", "01") +
      "</g>" +
      sparkle(89, 82, blue) +
      sparkle(70, 66, blue, 0.54) +
      sparkle(348, 139, orange);
  } else {
    body =
      '<g transform="translate(110 54) rotate(-6 100 60)"><rect x="6" y="6" width="218" height="120" rx="10" fill="' +
      ink +
      '"/><rect width="218" height="120" rx="10" fill="#fffef5" stroke="' +
      ink +
      '" stroke-width="3"/>' +
      line("M1 28h216", ink, 2.6) +
      dot(17, 14, 4, orange) +
      dot(31, 14, 4, "#ffce5c") +
      dot(45, 14, 4, lime) +
      line("M65 52 36 74l29 22m87-44 29 22-29 22m-30-53-26 60", blue, 9) +
      "</g>" +
      sparkle(78, 105, orange) +
      sparkle(362, 84, blue, 1.25);
  }
  if (fixed)
    body +=
      '<g class="stamp">' +
      dot(310, 161, 25, lime) +
      '<circle cx="310" cy="161" r="25" fill="none" stroke="' +
      ink +
      '" stroke-width="2.7"/>' +
      line("M299 161l7 8 15-17", ink, 4) +
      "</g>";
  return '<svg aria-hidden="true" viewBox="0 0 430 223">' + body + "</svg>";
}
