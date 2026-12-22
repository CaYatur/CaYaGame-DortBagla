/*
 * Menü sahnesi: dikey tahta masanın üstünde durur, taşlar yukarıdan düşer ve el kendi kendine oynanır.
 * Seçili kip ve boy kurulur; bomba patlar, tahta döner, alttan taş çekilir.
 */
import { createGame, applyMove, legalMoves, decode, landingRow } from './engine/rules.js';
import { chooseMove } from './engine/ai.js';
import { Iso, rrect, ease, loop, region } from './iso.js';
import { reducedMotion } from './fx.js';

const D = 0.3; // panelin kalınlığı
let RING; let STARP; let DOT; let DISC;
function shapes() {
  if (DISC) return;
  DISC = new Path2D(); DISC.arc(0, 0, 0.45, 0, 7);
  RING = new Path2D(); RING.arc(0, 0, 0.325, 0, 7); RING.closePath(); RING.moveTo(0.265, 0); RING.arc(0, 0, 0.265, 0, 7);
  DOT = new Path2D(); DOT.arc(0, 0, 0.12, 0, 7);
  STARP = new Path2D('M0 -.2 L.06 -.06 L.2 0 L.06 .06 L0 .2 L-.06 .06 L-.2 0 L-.06 -.06 Z');
}

export class MenuScene {
  constructor(canvas) {
    shapes();
    this.cv = canvas; this.iso = new Iso(canvas, { k: 0.4, up: 0.92, turn: 0.42 }); this.v = 'classic'; this.size = 'normal';
    this.loop = loop(canvas, (now, dt) => this.draw(now, dt), reducedMotion);
    window.addEventListener('resize', () => { if (!this.loop.running && this.shown) this.loop.once(); });
    this.theme(); this.reset();
  }
  theme() {
    const root = document.documentElement; const cs = getComputedStyle(root); const g = (n) => cs.getPropertyValue(n).trim();
    this.col = { table: g('--table'), p: g('--plate'), p2: g('--plate2'), p3: g('--plate3'), back: g('--back'), R: g('--red'), R2: g('--red2'), Y: g('--yel'), Y2: g('--yel2'), B: g('--bomb'), B2: '#000' };
    this.figs = root.classList.contains('shapes');
    if (this.shown && !this.loop.running) this.loop.once();
  }
  mode(v, size) { if (this.g && this.v === v && this.size === size) return; this.v = v; this.size = size; this.reset(); if (this.shown && !this.loop.running) this.loop.once(); }
  show(on) { this.shown = on; this.cv.hidden = !on; if (on) this.loop.start(); else this.loop.stop(); }

  reset() {
    let g; const pre = Math.round(createGame(this.v, this.size).board.length * 0.36);
    for (let k = 0; k < 12; k++) { g = createGame(this.v, this.size, 'R'); for (let i = 0; i < pre && !g.result; i++) g = applyMove(g, this.pick(g, true)); if (!g.result) break; }
    this.set(g); this.wait = 0.9; this.spin = 0; this.spinT = 0;
  }
  set(g) {
    this.g = g; this.end = 0; this.ps = []; this.clear = 0;
    g.board.forEach((m, i) => { if (m) this.ps.push({ m, c: i % g.cols, r: Math.floor(i / g.cols), y: Math.floor(i / g.cols), v: 0 }); });
    const { cols, rows } = g; const pad = 0.2; const w = cols + pad * 2; const h = rows + pad * 2;
    this.plate = new Path2D(); this.plate.roundRect(-w / 2, -h / 2, w, h, 0.22);
    this.backP = rrect(w, h, 0.22);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const x = c - cols / 2 + 0.5; const y = r - rows / 2 + 0.5; this.plate.moveTo(x + 0.4, y); this.plate.arc(x, y, 0.4, 0, 7); this.plate.closePath(); }
    this.foot = rrect(0.5, 2.3, 0.08); this.W = w; this.H = h;
  }
  pick(g, calm) {
    const lm = legalMoves(g);
    if (!calm && Math.random() < 0.22) { const sp = lm.filter((m) => m >= 16 && (m < 32 ? g.moves.length > 8 : true)); if (sp.length) return sp[Math.floor(Math.random() * sp.length)]; }
    const mv = chooseMove(g, 'easy'); if (calm && mv >= 16) return lm[Math.floor(Math.random() * lm.length)] & 15;
    return applyMove(g, mv) ? mv : lm[0];
  }

  play() {
    const g = this.g; const mv = this.pick(g); const n = applyMove(g, mv); if (!n) return; const d = decode(mv);
    if (d.type === 'drop' || d.type === 'bomb') {
      const r = landingRow(g.board, g.cols, g.rows, d.col); const p = { m: d.type === 'bomb' ? 'B' : g.turn, c: d.col, r, y: -2.2, v: 0 };
      this.ps.push(p); if (d.type === 'bomb') p.boom = n.anim;
    } else if (d.type === 'pull') { const p = this.ps.find((q) => q.c === d.col && q.r === g.rows - 1); if (p) p.out = 0.001; this.falls(n.anim.falls, g.cols, 0.25); } else { this.spin = d.dir; this.spinT = 0; this.after = n; }
    this.g = n; this.wait = d.type === 'rot' ? 2.6 : d.type === 'bomb' ? 2.4 : 1.25; if (n.result) this.end = 0.001;
  }
  falls(list, cols, delay = 0) { const at = new Map(this.ps.filter((p) => !p.out).map((p) => [p.r * cols + p.c, p])); list.forEach(([a, b]) => { const p = at.get(a); if (p) { p.r = Math.floor(b / cols); p.hold = delay; } }); }

  step(dt) {
    const g = this.g;
    for (const p of this.ps) {
      if (p.hold > 0) { p.hold -= dt; continue; }
      if (p.y < p.r || p.v) { p.v += 34 * dt; p.y += p.v * dt; if (p.y >= p.r) { p.y = p.r; p.v = p.v > 4 ? -p.v * 0.22 : 0; if (p.boom && !p.fuse) p.fuse = 0.45; } }
      if (p.fuse) { p.fuse -= dt; if (p.fuse <= 0) { const a = p.boom; p.out = 0.001; p.boom = null; p.fuse = 0; const gone = new Set(a.removed); for (const q of this.ps) if (q !== p && gone.has(q.r * g.cols + q.c)) q.out = 0.001; this.falls(a.falls, g.cols, 0.28); this.jolt = 0.4; } }
      if (p.out) p.out += dt;
    }
    this.ps = this.ps.filter((p) => !(p.out > 0.4)); if (this.jolt > 0) this.jolt -= dt;
    if (this.spin) { this.spinT += dt / 0.9; if (this.spinT >= 1) { const n = this.g; const c = n.cols; this.ps.forEach((p) => { const r = p.r; if (this.spin > 0) { p.r = p.c; p.c = c - 1 - r; } else { p.r = c - 1 - p.c; p.c = r; } p.y = p.r; }); this.spin = 0; this.falls(n.anim.falls, c); } }
    if (this.end) {
      this.end += dt;
      if (this.end > 4.2) { this.clear += dt; this.ps.forEach((p, i) => { if (!p.out && this.clear > ((g.rows - 1 - p.r) * 0.05 + p.c * 0.03)) p.out = 0.001; }); if (!this.ps.length) { this.set(createGame(this.v, this.size, 'R')); this.wait = 0.5; } }
      return;
    }
    this.wait -= dt; if (this.wait <= 0) this.play();
  }

  /** Taş: O merkez, U/V yüzün eksenleri, N kalınlık yönü. */
  disc(m, O, U, V, N, h, k = 1) {
    const I = this.iso; const C = this.col; const u = U.map((a) => a * k); const v = V.map((a) => a * k);
    I.solid(DISC, O, u, v, N, h, C[m], C[m + '2']); const T = O.map((a, i) => a + N[i] * h);
    if (m === 'B') { I.fill(DOT, T, u, v, '#ff8a2b'); return; }
    I.fill(RING, T, u, v, C[m + '2'], 'evenodd'); if (this.figs) I.fill(m === 'R' ? DOT : STARP, T, u, v, C[m + '2']);
  }
  flat(m, x, y, z) { const I = this.iso; if (!z) I.shadow(DISC, [x, y, 0.2], [1, 0, 0], [0, 1, 0], 0, 0.2); this.disc(m, [x, y, z], [1, 0, 0], [0, 1, 0], [0, 0, 1], 0.2); }

  draw(now, dt) {
    if (dt) this.step(dt);
    const I = this.iso; const C = this.col; const g = this.g; I.resize(); const R = region(I.w, I.h);
    I.s = R.phone ? Math.min(R.w * 0.86 / this.W, R.h * 1.2 / this.H) : Math.min(R.w * 0.86 / this.W, R.h * 0.72 / this.H);
    I.ox = R.x + Math.sin(now * 0.21) * 5 + (R.phone ? 0 : R.w * 0.03); I.oy = R.y + Math.cos(now * 0.17) * 4 + I.s * this.H * (R.phone ? 0.42 : 0.5); I.clear(C.table);
    const { cols, rows } = g; const spin = this.v === 'spin'; const lift = spin ? 0.9 : 0.28; const Z = lift + this.H / 2;
    let a = this.spin ? this.spin * ease(this.spinT) * Math.PI / 2 : 0; if (this.jolt > 0) a += Math.sin(this.jolt * 60) * this.jolt * 0.03;
    const ca = Math.cos(a); const sa = Math.sin(a); const U = [ca, 0, -sa]; const V = [-sa, 0, -ca]; const N = [0, 1, 0];
    const at = (c, r, y) => { const x = c - cols / 2 + 0.5; const q = r - rows / 2 + 0.5; return [U[0] * x + V[0] * q, y, Z + U[2] * x + V[2] * q]; };
    // arkadaki yığınlar
    const e = this.W / 2; const pile = (x, y, n, m) => { for (let i = 0; i < n; i++) this.flat(m, x + Math.sin(i * 5) * 0.03, y + Math.cos(i * 3) * 0.03, i * 0.2); };
    // gölge
    I.shadow(this.backP, [0, 0, Z], [1, 0, 0], [0, 0, -1], 0, 0.16);
    for (const x of [-e + 0.55, e - 0.55]) { I.shadow(this.foot, [x, 0, 0.3], [1, 0, 0], [0, 1, 0], 0, 0.18); }
    if (spin) { const post = rrect(0.5, Z, 0.05); for (const x of [0]) I.solid(post, [x, -D / 2 - 0.4, Z / 2], [1, 0, 0], [0, 0, -1], N, 0.3, C.p2, C.p3); I.solid(rrect(3.2, 1.6, 0.12), [0, -0.1, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], 0.25, C.p2, C.p3); } else for (const x of [-e + 0.55, e - 0.55]) I.solid(this.foot, [x, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], 0.3, C.p2, C.p3);
    pile(-e - 1.2, 0.4, 5, 'R'); pile(e + 1.2, -1.2, 4, 'Y');
    // arka yüz
    I.solid(this.backP, [0, -D / 2 - 0.06, Z], U, V, N, 0.08, C.back, C.p3);
    // taşlar
    const win = new Map(); if (g.result && g.result.lines) g.result.lines.forEach((l) => l.forEach((i, k) => win.set(i, k)));
    for (const p of this.ps) {
      let y = p.y; let k = 1; const w = win.get(p.r * cols + p.c);
      if (this.end && w !== undefined) { const d = this.end - 1.1 - w * 0.1; const q = d > 0 ? (d % 1.5) : 0; if (q > 0 && q < 0.4 && !p.out) y -= Math.sin((q / 0.4) * Math.PI) * 0.16; }
      if (p.out) { if (p.m === 'B' || this.v === 'bomb') k = Math.max(0, 1 - p.out / 0.3); else { y += p.out * p.out * 30; } }
      if (k > 0.02 && y < rows + 0.6) this.disc(p.m, at(p.c, y, -0.09), U, V, N, 0.18, k);
    }
    // ön panel
    I.solid(this.plate, [0, D / 2 - 0.1, Z], U, V, N, 0.16, C.p, C.p2, 'evenodd');
    if (this.end > 1.1) for (const [i] of win) { const p = this.ps.find((q) => q.r * cols + q.c === i); if (p && !p.out) { const ring = this.wring || (this.wring = (() => { const q = new Path2D(); q.arc(0, 0, 0.47, 0, 7); q.closePath(); q.moveTo(0.4, 0); q.arc(0, 0, 0.4, 0, 7); return q; })()); I.fill(ring, at(p.c, p.r, D / 2 + 0.061), U, V, '#fff', 'evenodd'); } }
    // öndeki taşlar
    this.flat('Y', -e + 1.1, 2.6, 0); this.flat('R', -e + 1.9, 2.9, 0); this.flat('Y', -e + 1.45, 2.72, 0.2); pile(e - 0.6, 2.7, 2, 'R'); this.flat('Y', 0.9, 3.7, 0);
  }
}
