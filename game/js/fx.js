/* Görsel efektler: tahta üstü parçacıklar, konfeti ve kısa titreşim. Hareket azaltma tercihine uyar. */
export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const raf = (f) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(f) : setTimeout(() => f(Date.now()), 16));
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Tahtanın üstündeki tuvalde parçacıklar: taş oturunca toz, bombada kıvılcım ve duman, kazanınca ışıltı.
 * Konumlar tuvalin göreli koordinatlarında (0..1).
 */
export class Particles {
  constructor(canvas) { this.canvas = canvas; this.parts = []; this.running = false; }

  ctx() {
    const cv = this.canvas; if (!cv || !cv.getContext) return null;
    const c = cv.getContext('2d'); if (!c) return null;
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const w = cv.clientWidth; const h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { c, w, h };
  }

  add(list) {
    if (reducedMotion() || !this.canvas) return;
    this.parts.push(...list);
    if (this.parts.length > 600) this.parts.splice(0, this.parts.length - 600);
    if (!this.running) { this.running = true; this.last = now(); raf((t) => this.frame(t)); }
  }

  /** Taşın oturduğu yerde iki yana savrulan toz. x, y: taşın alt orta noktası; s: hücre boyu (0..1). */
  dust(x, y, s, color) {
    const out = [];
    for (let i = 0; i < 12; i++) {
      const side = i % 2 ? 1 : -1;
      out.push({ x: x + side * s * 0.3, y, vx: side * (0.08 + Math.random() * 0.25) * s * 4, vy: -(Math.random() * 0.4) * s * 4, life: 0.45 + Math.random() * 0.2, age: 0, size: s * (0.05 + Math.random() * 0.05), color, g: 1.2, kind: 'dot' });
    }
    this.add(out);
  }

  /** Patlama: parlak kıvılcımlar, sıcak parçalar ve yavaş duman. */
  burst(x, y, s, colors) {
    const out = [];
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * Math.PI * 2; const sp = (0.4 + Math.random() * 1.8) * s * 3;
      out.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - s, life: 0.5 + Math.random() * 0.6, age: 0, size: s * (0.025 + Math.random() * 0.05), color: colors[i % colors.length], g: 1.6, kind: i % 3 ? 'spark' : 'dot' });
    }
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2; const sp = Math.random() * 0.35 * s * 3;
      out.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.2 * s, life: 1 + Math.random() * 0.6, age: 0, size: s * (0.25 + Math.random() * 0.25), color: 'smoke', g: -0.15, kind: 'smoke' });
    }
    this.add(out);
  }

  /** Kazanan dizi boyunca yükselen ışıltı. pts: [[x, y], ...] */
  sparkle(pts, s, color) {
    const out = [];
    pts.forEach(([x, y], k) => {
      for (let i = 0; i < 9; i++) {
        const a = Math.random() * Math.PI * 2; const sp = (0.15 + Math.random() * 0.6) * s * 2;
        out.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - s * 0.6, life: 0.7 + Math.random() * 0.6, age: -k * 0.06, size: s * (0.03 + Math.random() * 0.04), color: i % 3 ? color : '#ffffff', g: 0.4, kind: 'star' });
      }
    });
    this.add(out);
  }

  frame(t) {
    const env = this.ctx();
    const dt = Math.min(0.05, (t - this.last) / 1000 || 0.016); this.last = t;
    if (!env) { this.parts = []; this.running = false; return; }
    const { c, w, h } = env;
    c.clearRect(0, 0, w, h);
    this.parts = this.parts.filter((p) => (p.age += dt) < p.life);
    for (const p of this.parts) {
      if (p.age < 0) continue;
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.kind !== 'smoke') { p.vx *= 0.985; }
      const k = 1 - p.age / p.life;
      const px = p.x * w; const py = p.y * h; const r = Math.max(0.5, p.size * w);
      if (p.kind === 'smoke') {
        c.globalAlpha = 0.22 * k; c.fillStyle = '#9aa3b2';
        c.beginPath(); c.arc(px, py, r * (1.6 - k * 0.6), 0, Math.PI * 2); c.fill();
      } else if (p.kind === 'spark') {
        c.globalAlpha = k; c.strokeStyle = p.color; c.lineWidth = Math.max(1, r * 0.6); c.lineCap = 'round';
        c.beginPath(); c.moveTo(px, py); c.lineTo(px - p.vx * w * 0.03, py - p.vy * h * 0.03); c.stroke();
      } else if (p.kind === 'star') {
        c.globalAlpha = k; c.fillStyle = p.color;
        c.beginPath(); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; const rr = i % 2 ? r * 0.35 : r; c.lineTo(px + Math.cos(a) * rr, py + Math.sin(a) * rr); } c.closePath(); c.fill();
      } else {
        c.globalAlpha = k; c.fillStyle = p.color;
        c.beginPath(); c.arc(px, py, r, 0, Math.PI * 2); c.fill();
      }
    }
    c.globalAlpha = 1;
    if (this.parts.length) raf((tt) => this.frame(tt));
    else { c.clearRect(0, 0, w, h); this.running = false; }
  }
}

export function confetti(canvas, colors = ['#ef4444', '#fbbf24', '#60a5fa', '#34d399', '#ffffff']) {
  if (!canvas || reducedMotion() || !canvas.getContext) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.hidden = false;
  const w = canvas.clientWidth; const h = canvas.clientHeight;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const c = canvas.getContext('2d'); if (!c) { canvas.hidden = true; return; }
  c.scale(dpr, dpr);
  const parts = [];
  for (let i = 0; i < 150; i++) {
    const side = i % 2 ? -1 : 1;
    parts.push({ x: side > 0 ? w * 0.15 : w * 0.85, y: h * 0.75, vx: side * (Math.random() * 5 + 1.5), vy: -(Math.random() * 10 + 8), r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3, s: Math.random() * 6 + 4, col: colors[i % colors.length], shape: i % 3 });
  }
  const t0 = now();
  function frame(t) {
    const el = t - t0;
    c.clearRect(0, 0, w, h);
    for (const p of parts) {
      p.vy += 0.32; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      c.save(); c.translate(p.x, p.y); c.rotate(p.r); c.fillStyle = p.col; c.globalAlpha = Math.max(0, 1 - el / 2600);
      if (p.shape === 0) c.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      else if (p.shape === 1) { c.beginPath(); c.arc(0, 0, p.s / 3, 0, Math.PI * 2); c.fill(); }
      else { c.beginPath(); c.moveTo(0, -p.s / 2); c.lineTo(p.s / 2, p.s / 2); c.lineTo(-p.s / 2, p.s / 2); c.fill(); }
      c.restore();
    }
    if (el < 2600) raf(frame); else { c.clearRect(0, 0, w, h); canvas.hidden = true; }
  }
  raf(frame);
}

export function buzz(ms = 12) { try { if (navigator.vibrate && !reducedMotion()) navigator.vibrate(ms); } catch (_) { /* */ } }
