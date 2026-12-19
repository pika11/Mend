/* Each pitch indexes an authored motif with one script's actual output for (tick, 0, 16). */
"use strict";
function createSound(showFrame, problem) {
  const beat = 0.16,
    melody = [0, 7, 10, 14, 12, 7, 5, 2, 3, 7, 10, 12, 17, 14, 10, 7];
  let ctx = null,
    master,
    noise,
    job = null,
    runner = 0,
    base = 0,
    next = 0,
    sequence,
    channel = "both",
    pauseAt = 0,
    batch = 0;
  function instrument() {
    if (ctx) return;
    const klass = window.AudioContext || window.webkitAudioContext;
    if (!klass) throw Error("Audio is unavailable in this browser.");
    ctx = new klass();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.1), ctx.sampleRate);
    const samples = noise.getChannelData(0);
    let state = 14783;
    for (let i = 0; i < samples.length; i++) {
      state = (1664525 * state + 1013904223) >>> 0;
      samples[i] = state / 2147483648 - 1;
    }
  }
  function pluck(t, freq, shape, level, release, side, fall) {
    const osc = ctx.createOscillator(),
      env = ctx.createGain(),
      pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    osc.type = shape;
    osc.frequency.setValueAtTime(freq, t);
    if (fall) osc.frequency.exponentialRampToValueAtTime(fall, t + 0.085);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(level, t + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, t + release);
    osc.connect(env);
    if (pan) {
      pan.pan.value = side;
      env.connect(pan);
      pan.connect(master);
    } else env.connect(master);
    osc.start(t);
    osc.stop(t + release + 0.03);
  }
  function tap(t, strong) {
    const n = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      vol = ctx.createGain();
    n.buffer = noise;
    filter.type = "highpass";
    filter.frequency.value = strong ? 3800 : 7400;
    vol.gain.setValueAtTime(strong ? 0.065 : 0.025, t);
    vol.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    n.connect(filter);
    filter.connect(vol);
    vol.connect(master);
    n.start(t);
    n.stop(t + 0.09);
  }
  function schedule() {
    while (base + next * beat < ctx.currentTime + 0.105) {
      const at = base + next * beat,
        x = sequence[next % sequence.length],
        k = next++;
      if (at < ctx.currentTime - 0.02) continue;
      if (k % 4 === 0) pluck(at, 145, "sine", 0.25, 0.35, 0, 47);
      if (k % 2 === 0) tap(at + 0.008, k % 8 === 4);
      if (channel !== "b" && x.a != null) {
        const f = 130.8128 * 2 ** (melody[x.a] / 12);
        pluck(at, f, "triangle", 0.17, 0.38, -0.26);
        pluck(at, f / 2, "sine", 0.12, 0.36, -0.2);
      }
      if (channel !== "a" && x.b != null) {
        const f = 261.6256 * 2 ** (melody[x.b] / 12);
        pluck(at, f, "sine", 0.15, 0.58, 0.24);
        pluck(at, f * 2.007, "sine", 0.038, 0.22, 0.3);
        if (k % 3 === 1) pluck(at + beat * 1.5, f, "sine", 0.028, 0.4, 0.48);
      }
    }
  }
  let last = -1;
  function animate() {
    const time = Math.max(0, ctx.currentTime - base),
      k = Math.floor(time / beat) % sequence.length;
    if (time - last >= 1 / 36) {
      showFrame(sequence[k], k, time, true, channel);
      last = time;
    }
    runner = requestAnimationFrame(animate);
  }
  function stop(silent = false) {
    batch++;
    if (job != null) clearInterval(job);
    job = null;
    cancelAnimationFrame(runner);
    last = -1;
    if (ctx) master.gain.setTargetAtTime(0.00001, ctx.currentTime, 0.018);
    if (!silent && sequence) showFrame(sequence[pauseAt], pauseAt, 0, false, channel);
  }
  async function start() {
    stop(true);
    const id = batch;
    try {
      instrument();
      if (ctx.state !== "running") await ctx.resume();
      if (id !== batch) return;
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(0.55, t);
      base = t + 0.045;
      next = 0;
      schedule();
      job = setInterval(schedule, 25);
      animate();
    } catch {
      stop();
      problem("Couldn’t start audio. You can still try all three scripts.");
    }
  }
  function set(data, which = "both", tick = 0) {
    pauseAt = tick;
    stop(true);
    sequence = data;
    channel = which;
    showFrame(data[pauseAt], pauseAt, 0, false, channel);
  }
  function select(which) {
    channel = which;
    if (job == null) showFrame(sequence[pauseAt], pauseAt, 0, false, channel);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  });
  return {
    set,
    select,
    start,
    stop,
    get playing() {
      return job != null;
    },
    get channel() {
      return channel;
    },
  };
}
