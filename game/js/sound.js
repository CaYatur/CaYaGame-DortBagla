/*
 * Ses efektleri: hepsi WebAudio ile anlık üretilir, ses dosyası yok.
 * Tarayıcılar sesi ilk dokunuştan sonra açar; unlock() ilk tıklamada çağrılır.
 */
let ctx = null; let master = null;
let enabled = true; let volume = 0.7;

function ac() {
  if (ctx) return ctx;
  const C = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!C) return null;
  try { ctx = new C(); } catch (_) { return null; }
  master = ctx.createGain(); master.gain.value = volume * 0.6; master.connect(ctx.destination);
  return ctx;
}

export function configure({ on, vol } = {}) {
  if (typeof on === 'boolean') enabled = on;
  if (Number.isFinite(vol)) { volume = Math.max(0, Math.min(1, vol)); if (master) master.gain.value = volume * 0.6; }
}
export function unlock() { const c = ac(); if (c && c.state === 'suspended') c.resume().catch(() => {}); }

function tone({ f = 440, f2 = null, type = 'sine', t = 0, d = 0.15, a = 0.005, g = 0.5, q = null }) {
  const c = ac(); if (!c || !enabled) return;
  const now = c.currentTime + t;
  const o = c.createOscillator(); const v = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f, now);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, now + d);
  v.gain.setValueAtTime(0.0001, now);
  v.gain.exponentialRampToValueAtTime(g, now + a);
  v.gain.exponentialRampToValueAtTime(0.0001, now + d);
  let node = o;
  if (q) { const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = q; o.connect(fl); node = fl; }
  node.connect(v); v.connect(master);
  o.start(now); o.stop(now + d + 0.05);
}

function noise({ t = 0, d = 0.08, g = 0.25, hp = 2000, lp = null }) {
  const c = ac(); if (!c || !enabled) return;
  const len = Math.max(1, Math.floor(c.sampleRate * d));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const s = c.createBufferSource(); s.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
  let node = f;
  s.connect(f);
  if (lp) { const l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = lp; f.connect(l); node = l; }
  const v = c.createGain(); v.gain.value = g;
  node.connect(v); v.connect(master);
  s.start(c.currentTime + t);
}

const NOTES = { C4: 261.63, E4: 329.63, G4: 392, A4: 440, C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, E6: 1318.5 };

export const sfx = {
  /** Taş yuvasına oturur. depth: kaç satır düştü (0..1 arası oran), mark: renk. */
  land(depth = 0.5, mark = 'R', delay = 0) {
    const base = mark === 'R' ? 210 : 260;
    noise({ t: delay, d: 0.05, g: 0.22, hp: 1200, lp: 5000 });
    tone({ f: base + depth * 60, f2: base * 0.6, type: 'triangle', t: delay, d: 0.12, g: 0.45, q: 1800 });
    tone({ f: base * 2.02, type: 'sine', t: delay + 0.005, d: 0.08, g: 0.12 });
  },
  /** küçük ikinci sekme */
  bounce(mark = 'R', delay = 0) { tone({ f: mark === 'R' ? 300 : 360, type: 'triangle', t: delay, d: 0.05, g: 0.12, q: 2000 }); },
  boom(delay = 0) {
    noise({ t: delay, d: 0.6, g: 0.55, hp: 40, lp: 900 });
    tone({ f: 120, f2: 38, type: 'sine', t: delay, d: 0.55, g: 0.7 });
    noise({ t: delay + 0.02, d: 0.25, g: 0.2, hp: 3000 });
  },
  fuse() { noise({ d: 0.35, g: 0.08, hp: 5000 }); },
  spin() { noise({ d: 0.4, g: 0.12, hp: 600, lp: 2400 }); tone({ f: 200, f2: 520, type: 'sine', d: 0.35, g: 0.18 }); },
  pull() { tone({ f: 520, f2: 180, type: 'triangle', d: 0.22, g: 0.25, q: 1600 }); noise({ d: 0.12, g: 0.1, hp: 2500 }); },
  hover() { tone({ f: 1500, type: 'sine', d: 0.025, g: 0.04 }); },
  bad() { tone({ f: 160, type: 'square', d: 0.09, g: 0.12, q: 900 }); },
  tap() { tone({ f: 1200, type: 'sine', d: 0.04, g: 0.12 }); },
  arm() { tone({ f: 660, f2: 990, type: 'triangle', d: 0.12, g: 0.18 }); },
  win() { [NOTES.C5, NOTES.E5, NOTES.G5, NOTES.C6, NOTES.E6].forEach((f, i) => tone({ f, type: 'triangle', t: i * 0.09, d: 0.35, g: 0.32 })); tone({ f: NOTES.C4, type: 'sine', t: 0.36, d: 0.6, g: 0.3 }); },
  lose() { [NOTES.A4, NOTES.G4, NOTES.E4, NOTES.C4].forEach((f, i) => tone({ f, type: 'sine', t: i * 0.13, d: 0.32, g: 0.28 })); },
  draw() { tone({ f: NOTES.E5, type: 'triangle', d: 0.2, g: 0.25 }); tone({ f: NOTES.E5, type: 'triangle', t: 0.16, d: 0.25, g: 0.2 }); },
  emote() { tone({ f: 980, f2: 1400, type: 'sine', d: 0.12, g: 0.2 }); },
  line() { [NOTES.G5, NOTES.C6].forEach((f, i) => tone({ f, type: 'sine', t: i * 0.07, d: 0.2, g: 0.18 })); },
};
