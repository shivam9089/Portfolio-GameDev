// Every sound is synthesised here with Web Audio, so there are no audio files.
let ctx, master, music, on = false, timer = null, step = 0, root = 0;

const ROOTS = [57, 60, 62, 55, 53, 58, 50, 60];         // one key per level
const ARP = [0, 7, 12, 15, 19, 15, 12, 7, 3, 10, 15, 19, 22, 19, 15, 10];
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

function boot() {
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = 0.5;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp).connect(ctx.destination);
  music = ctx.createGain(); music.gain.value = 0.2; music.connect(master);
}

function tone({ f = 440, to = f, d = 0.12, type = 'square', v = 0.2, at = 0, out = master, a = 0.004 }) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + d);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(v, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + d + 0.02);
}
let noiseBuf;
function noise({ d = 0.15, v = 0.25, f = 1200, at = 0 }) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const b = noiseBuf.getChannelData(0);
    for (let i = 0; i < b.length; i++) b[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime + at, s = ctx.createBufferSource(), g = ctx.createGain(), fl = ctx.createBiquadFilter();
  s.buffer = noiseBuf; fl.type = 'lowpass'; fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(80, t + d);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(fl).connect(g).connect(master); s.start(t, Math.random() * 0.5, d + 0.02);
}

const FX = {
  shoot: () => tone({ f: 780, to: 180, d: 0.09, v: 0.09 }),
  hit: () => tone({ f: 240, to: 110, d: 0.06, v: 0.1, type: 'triangle' }),
  kill: () => { noise({ d: 0.2, v: 0.2, f: 1800 }); tone({ f: 320, to: 60, d: 0.18, v: 0.13 }); },
  hurt: () => { noise({ d: 0.25, v: 0.25, f: 700 }); tone({ f: 150, to: 50, d: 0.25, v: 0.2, type: 'sawtooth' }); },
  dash: () => noise({ d: 0.18, v: 0.16, f: 3200 }),
  jump: () => tone({ f: 260, to: 620, d: 0.16, v: 0.1 }),
  coin: () => { tone({ f: 988, d: 0.07, v: 0.09 }); tone({ f: 1319, d: 0.2, v: 0.09, at: 0.07 }); },
  click: () => tone({ f: 520, to: 340, d: 0.05, v: 0.08, type: 'triangle' }),
  flip: () => tone({ f: 420, to: 700, d: 0.07, v: 0.09, type: 'triangle' }),
  bad: () => tone({ f: 200, to: 130, d: 0.2, v: 0.1 }),
  unlock: () => [0, 4, 7, 12].forEach((n, i) => tone({ f: hz(69 + n), d: 0.2, v: 0.11, at: i * 0.08 })),
  win: () => [0, 4, 7, 12, 7, 12, 16].forEach((n, i) => tone({ f: hz(64 + n), d: 0.28, v: 0.13, at: i * 0.12 })),
  lose: () => [12, 8, 5, 0].forEach((n, i) => tone({ f: hz(52 + n), d: 0.34, v: 0.13, at: i * 0.17, type: 'sawtooth' })),
};
const last = {};
export function sfx(name) {
  if (!on || !ctx) return;
  const now = performance.now();
  if (now - (last[name] || 0) < 35) return;             // don't stack identical sounds
  last[name] = now;
  FX[name]?.();
}

function tick() {
  if (document.hidden) return;
  const base = ROOTS[root % ROOTS.length], i = step++ % 32;
  if (i % 2 === 0) tone({ f: hz(base + 12 + ARP[(i / 2) % 16]), d: 0.32, v: 0.13, type: 'triangle', out: music });
  if (i % 8 === 0) tone({ f: hz(base - 12 + (i >= 16 ? -4 : 0)), d: 0.85, v: 0.36, type: 'sine', out: music, a: 0.02 });
}
export const setKey = (i) => { root = i; };
export function setSound(v) {
  on = v;
  if (on && !ctx) boot();
  if (ctx) on ? ctx.resume() : ctx.suspend();
  clearInterval(timer);
  if (on) timer = setInterval(tick, 150);
}
export const soundOn = () => on;
