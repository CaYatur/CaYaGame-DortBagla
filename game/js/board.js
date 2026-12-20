/*
 * Tahta görünümü: delikli ön panel, arkasından düşen taşlar, sütun düğmeleri, hayalet taş, kazanma çizgisi ve parçacıklar.
 * Kural bilmez; durumu (rules.js oyunu) çizer ve tıklanan sütunu bildirir. Canlandırma için önceki durumla
 * yeni durumu karşılaştırır; ağdan gelen durumda canlandırma bilgisi yoksa son hamleyi yeniden oynatarak bulur.
 */
import { applyMove, landingRow, winningDrops } from './engine/rules.js';
import { Particles, reducedMotion } from './fx.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Taşın üstündeki şekil (renk körlüğü için): kırmızıda halka, sarıda yıldız. */
const EMBLEM = {
  R: '<svg class="em" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="24"/><circle class="dot" cx="50" cy="50" r="7"/></svg>',
  Y: '<svg class="em" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 22 L57 43 L78 50 L57 57 L50 78 L43 57 L22 50 L43 43 Z"/></svg>',
  B: '<svg class="em" viewBox="0 0 100 100" aria-hidden="true"><path class="fuse" d="M60 30 Q70 14 82 16"/><circle class="spark" cx="83" cy="15" r="6"/><circle class="core" cx="46" cy="54" r="10"/></svg>',
};

/** Menü, oyuncu kartı ve sonuç panelinde kullanılan tek taş. */
export function discHtml(mark, cls = '') {
  const m = mark === 'B' ? 'b' : mark === 'Y' ? 'y' : 'r';
  return `<span class="disc d-${m} ${cls}">${EMBLEM[mark === 'B' ? 'B' : mark === 'Y' ? 'Y' : 'R']}</span>`;
}

function pieceHtml(mark, i, cols, cls = '', vars = '') {
  const m = mark === 'B' ? 'b' : mark === 'Y' ? 'y' : 'r';
  const r = Math.floor(i / cols); const c = i % cols;
  return `<div class="piece p-${m} ${cls}" style="--c:${c};--r:${r};${vars}">${EMBLEM[mark === 'B' ? 'B' : mark]}</div>`;
}

const fallMs = (cells, rows) => Math.round(150 + 330 * Math.sqrt(Math.max(0, cells) / Math.max(1, rows)));

export class BoardView {
  /**
   * @param {HTMLElement} root  .board öğesi
   * @param {object} o  onPlay(col), colLabel(col, free), onFx(event, data)
   */
  constructor(root, { onPlay = () => {}, colLabel = (c) => String(c + 1), onFx = () => {} } = {}) {
    this.root = root; this.onPlay = onPlay; this.colLabel = colLabel; this.onFx = onFx;
    this.g = null; this.shape = ''; this.cursor = -1; this.hover = -1; this.timers = []; this.opts = {};
    this.busy = false;
  }

  // ------------------------------------------------------------ yapı
  build(g) {
    const { cols, rows } = g;
    this.shape = cols + 'x' + rows;
    const root = this.root;
    root.style.setProperty('--cols', cols); root.style.setProperty('--rows', rows);
    root.innerHTML = `
      <div class="rail" aria-hidden="true"><div class="ghost-top"></div><div class="threats"></div></div>
      <div class="frame">
        <div class="back"></div>
        <div class="pieces"></div>
        <div class="marks"></div>
        <div class="plate"></div>
        <div class="rims"></div>
        <svg class="winline" viewBox="0 0 ${cols} ${rows}" preserveAspectRatio="none" aria-hidden="true"></svg>
        <canvas class="fx" aria-hidden="true"></canvas>
        <div class="cols" role="group">${Array.from({ length: cols }, (_, c) => `<button type="button" class="col" data-col="${c}" tabindex="-1"></button>`).join('')}</div>
      </div>`;
    this.el = {
      rail: root.querySelector('.rail'), ghost: root.querySelector('.ghost-top'), threats: root.querySelector('.threats'),
      frame: root.querySelector('.frame'), pieces: root.querySelector('.pieces'), marks: root.querySelector('.marks'),
      win: root.querySelector('.winline'), canvas: root.querySelector('.fx'), cols: root.querySelector('.cols'),
    };
    this.fx = new Particles(this.el.canvas);
    const colsEl = this.el.cols;
    colsEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-col]'); if (!b) return;
      const c = Number(b.dataset.col); this.cursor = c; this.onPlay(c);
    });
    colsEl.addEventListener('pointerover', (e) => { const b = e.target.closest('[data-col]'); if (b && e.pointerType !== 'touch') this.setHover(Number(b.dataset.col)); });
    colsEl.addEventListener('pointerleave', () => this.setHover(-1));
    colsEl.addEventListener('focusin', (e) => { const b = e.target.closest('[data-col]'); if (b) { this.cursor = Number(b.dataset.col); this.setHover(this.cursor); } });
    colsEl.addEventListener('focusout', () => this.setHover(-1));
    colsEl.addEventListener('keydown', (e) => this.key(e));
  }

  key(e) {
    const g = this.g; if (!g) return;
    let c = this.cursor < 0 ? Math.floor(g.cols / 2) : this.cursor;
    if (e.key === 'ArrowLeft') c = (c + g.cols - 1) % g.cols;
    else if (e.key === 'ArrowRight') c = (c + 1) % g.cols;
    else if (e.key === 'Home') c = 0;
    else if (e.key === 'End') c = g.cols - 1;
    else if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') { e.preventDefault(); this.onPlay(c); return; }
    else return;
    e.preventDefault();
    this.focusCol(c);
  }

  focusCol(c) {
    if (!this.el) return;
    const btns = this.el.cols.querySelectorAll('.col');
    btns.forEach((b, i) => { b.tabIndex = i === c ? 0 : -1; });
    this.cursor = c;
    if (btns[c]) btns[c].focus();
    this.setHover(c);
  }

  focusBoard() { this.focusCol(this.cursor >= 0 ? this.cursor : Math.floor(((this.g && this.g.cols) || 7) / 2)); }

  // ------------------------------------------------------------ hayalet taş ve önizleme
  setHover(c) {
    this.hover = c;
    this.drawGhost();
  }

  drawGhost() {
    const g = this.g; const o = this.opts; if (!g || !this.el) return;
    const c = this.hover;
    const show = c >= 0 && o.interactive && !this.busy;
    const mark = o.armed === 'bomb' ? 'B' : o.myMark || g.turn;
    let ok = false;
    if (show) {
      if (o.armed === 'pull') ok = g.board[(g.rows - 1) * g.cols + c] === o.myMark;
      else ok = !g.board[c];
    }
    this.el.ghost.innerHTML = show && o.armed !== 'pull' ? `<div class="piece ghost-piece p-${mark === 'B' ? 'b' : mark === 'Y' ? 'y' : 'r'} ${ok ? '' : 'no'}" style="--c:${c};--r:0">${EMBLEM[mark]}</div>` : '';
    // tahtadaki önizleme: taşın ineceği yuva, bombanın etki alanı ya da çekilecek taş
    let marks = '';
    if (show && ok) {
      if (o.armed === 'pull') marks = `<div class="pull-mark" style="--c:${c};--r:${g.rows - 1}"></div>`;
      else {
        const r = landingRow(g.board, g.cols, g.rows, c);
        if (o.armed === 'bomb') marks = `<div class="blast" style="--c:${c - 1};--r:${r - 1}"></div>`;
        marks += `<div class="land l-${mark === 'B' ? 'b' : mark === 'Y' ? 'y' : 'r'}" style="--c:${c};--r:${r}"></div>`;
      }
    }
    if (o.hint >= 0 && o.interactive) {
      const hc = o.hint & 15;
      if (o.hint < 48) marks += `<div class="hint-col" style="--c:${hc}"></div>`;
    }
    this.el.marks.innerHTML = marks;
    this.el.cols.querySelectorAll('.col').forEach((b, i) => b.classList.toggle('hover', show && i === c));
  }

  // ------------------------------------------------------------ çizim
  /**
   * @param {object} g  oyun
   * @param {object} o  { interactive, myMark, armed: 'drop'|'bomb'|'pull', hint: hamle|-1, threats: bool, animate: bool }
   */
  render(g, o = {}) {
    const prev = this.g;
    if (this.shape !== g.cols + 'x' + g.rows || !this.el) { this.build(g); }
    const step = prev && o.animate !== false && !reducedMotion() && prev.v === g.v && prev.cols === g.cols
      && g.moves.length === prev.moves.length + 1 && prev.moves.every((m, i) => m === g.moves[i]) && prev.first === g.first;
    const same = prev && prev.moves.length === g.moves.length && prev.v === g.v && prev.cols === g.cols && prev.moves.every((m, i) => m === g.moves[i]) && Boolean(prev.result) === Boolean(g.result);
    this.g = g; this.opts = { armed: 'drop', hint: -1, ...o };

    if (same) { this.decorate(); return; }
    this.clearTimers();
    let anim = g.anim;
    if (step && !anim) { const re = applyMove(prev, g.moves[g.moves.length - 1]); anim = re && re.anim; }
    if (step && anim) this.animate(prev, g, anim);
    else { this.busy = false; this.drawPieces(g.board, {}); this.drawWin(false); this.flushSettled(); }
    this.decorate();
  }

  decorate() {
    const g = this.g; const o = this.opts; const root = this.root;
    root.classList.toggle('done', Boolean(g.result));
    root.classList.toggle('interactive', Boolean(o.interactive) && !this.busy);
    root.classList.toggle('armed-bomb', o.armed === 'bomb');
    root.classList.toggle('armed-pull', o.armed === 'pull');
    root.dataset.v = g.v;
    const btns = this.el.cols.querySelectorAll('.col');
    btns.forEach((b, c) => {
      const free = g.board.slice(0).filter((_, i) => i % g.cols === c && !g.board[i]).length;
      let legal = Boolean(o.interactive) && !this.busy;
      if (legal) legal = o.armed === 'pull' ? g.board[(g.rows - 1) * g.cols + c] === o.myMark : free > 0;
      b.classList.toggle('legal', legal);
      b.setAttribute('aria-disabled', legal ? 'false' : 'true');
      b.setAttribute('aria-label', this.colLabel(c, free, o.armed));
      if (this.cursor < 0 && c === Math.floor(g.cols / 2)) b.tabIndex = 0;
      else b.tabIndex = c === this.cursor ? 0 : -1;
    });
    // tehdit uyarısı: rakibin bir sonraki taşla kazanacağı sütunlar
    let th = '';
    if (o.threats && o.interactive && !g.result && !this.busy) {
      const opp = o.myMark === 'R' ? 'Y' : 'R';
      th = winningDrops(g, opp).map((c) => `<span class="threat" style="--c:${c}">!</span>`).join('');
    }
    this.el.threats.innerHTML = th;
    this.drawGhost();
  }

  /** Canlandırma bitince çağrılır (hemen, canlandırma yoksa). */
  afterSettle(fn) { if (!this.busy) { fn(); return; } (this.waiters = this.waiters || []).push(fn); }
  flushSettled() { const w = this.waiters || []; this.waiters = []; w.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); }

  clearTimers() { this.timers.forEach((t) => clearTimeout(t)); this.timers = []; }
  later(ms, fn) { this.timers.push(setTimeout(fn, ms)); }

  /** extra: { drop: {i, mark, from}, falls: [[eski, yeni]], gone: [{i, mark, cls}] } */
  drawPieces(board, extra) {
    const { cols, rows } = this.g;
    const fallTo = new Map((extra.falls || []).map(([a, b]) => [b, a]));
    let html = '';
    board.forEach((m, i) => {
      if (!m) return;
      if (extra.drop && extra.drop.i === i) {
        const r = Math.floor(i / cols); const dy = -(r + 1.15);
        html += pieceHtml(extra.drop.mark || m, i, cols, 'drop', `--dy:${dy};--dur:${fallMs(r + 1, rows)}ms`);
      } else if (fallTo.has(i)) {
        const from = fallTo.get(i); const dy = Math.floor(from / cols) - Math.floor(i / cols);
        html += pieceHtml(m, i, cols, 'drop fall', `--dy:${dy};--dur:${fallMs(-dy, rows)}ms;--delay:${extra.fallDelay || 0}ms`);
      } else html += pieceHtml(m, i, cols);
    });
    if (extra.drop && !board[extra.drop.i]) {
      const r = Math.floor(extra.drop.i / cols);
      html += pieceHtml(extra.drop.mark, extra.drop.i, cols, 'drop', `--dy:${-(r + 1.15)};--dur:${fallMs(r + 1, rows)}ms`);
    }
    (extra.gone || []).forEach((p) => { html += pieceHtml(p.mark, p.i, cols, 'gone ' + (p.cls || '')); });
    this.el.pieces.innerHTML = html;
  }

  center(i) {
    const { cols, rows } = this.g;
    return [((i % cols) + 0.5) / cols, (Math.floor(i / cols) + 0.5) / rows];
  }

  color(mark) {
    if (typeof getComputedStyle !== 'function') return '#fff';
    const v = getComputedStyle(this.root).getPropertyValue(mark === 'Y' ? '--y' : mark === 'B' ? '--warn' : '--r');
    return (v && v.trim()) || '#ffffff';
  }

  landFx(i, mark, cells, delay) {
    const { cols, rows } = this.g;
    this.later(delay, () => {
      const [x, y] = this.center(i);
      this.fx.dust(x, y + 0.45 / rows, 1 / cols, this.color(mark));
      this.onFx('land', { mark, depth: cells / rows });
      if (!reducedMotion()) this.later(110, () => this.onFx('bounce', { mark }));
    });
  }

  animate(prev, g, a) {
    const { cols, rows } = g;
    this.busy = true;
    this.drawWin(false);
    let total = 0;
    if (a.type === 'drop') {
      const r = Math.floor(a.at / cols);
      const d = fallMs(r + 1, rows);
      this.drawPieces(g.board, { drop: { i: a.at, mark: a.by } });
      this.landFx(a.at, a.by, r + 1, d);
      total = d + 60;
    } else if (a.type === 'pull') {
      this.onFx('pull', {});
      const above = a.falls.length;
      this.drawPieces(g.board, { falls: a.falls, gone: [{ i: a.at, mark: a.by, cls: 'pulled' }] });
      a.falls.forEach(([, to]) => { const m = g.board[to]; if (m) this.landFx(to, m, 1, fallMs(1, rows)); });
      total = Math.max(380, above ? fallMs(1, rows) + 80 : 380);
    } else if (a.type === 'bomb') {
      const r = Math.floor(a.at / cols);
      const d = fallMs(r + 1, rows);
      this.onFx('fuse', {});
      this.drawPieces(prev.board, { drop: { i: a.at, mark: 'B' } });
      this.later(d + 140, () => {
        const [x, y] = this.center(a.at);
        this.fx.burst(x, y, 1 / cols, ['#fde68a', '#fbbf24', '#f97316', '#ef4444', '#ffffff']);
        this.onFx('boom', {});
        this.root.classList.add('shake');
        this.later(420, () => this.root.classList.remove('shake'));
        const gone = a.removed.map((i) => ({ i, mark: prev.board[i], cls: 'boom' }));
        gone.push({ i: a.at, mark: 'B', cls: 'boom' });
        this.drawPieces(g.board, { falls: a.falls, gone, fallDelay: 180 });
        const landed = new Set();
        a.falls.forEach(([from, to]) => {
          const cells = Math.floor(to / cols) - Math.floor(from / cols);
          if (!landed.has(to % cols)) { landed.add(to % cols); this.landFx(to, g.board[to], cells, 180 + fallMs(cells, rows)); }
        });
        this.drawWin(false);
      });
      const maxFall = Math.max(0, ...a.falls.map(([f, t]) => Math.floor(t / cols) - Math.floor(f / cols)));
      total = d + 140 + 180 + (maxFall ? fallMs(maxFall, rows) : 200) + 60;
    } else if (a.type === 'rot') {
      this.onFx('spin', {});
      this.drawPieces(prev.board, {});
      this.el.pieces.classList.add(a.rot > 0 ? 'rot-r' : 'rot-l');
      this.root.classList.add(a.rot > 0 ? 'turn-r' : 'turn-l');
      const T = 520;
      this.later(T, () => {
        this.el.pieces.classList.remove('rot-r', 'rot-l');
        this.root.classList.remove('turn-r', 'turn-l');
        this.drawPieces(g.board, { falls: a.falls });
        const seen = new Set();
        a.falls.forEach(([from, to]) => {
          const cells = Math.floor(to / cols) - Math.floor(from / cols);
          if (!seen.has(to % cols)) { seen.add(to % cols); this.landFx(to, g.board[to], cells, fallMs(cells, rows)); }
        });
      });
      const maxFall = Math.max(0, ...a.falls.map(([f, t]) => Math.floor(t / cols) - Math.floor(f / cols)));
      total = T + (maxFall ? fallMs(maxFall, rows) : 0) + 80;
    }
    this.later(total, () => {
      this.busy = false;
      this.drawPieces(g.board, {});
      this.drawWin(true);
      this.decorate();
      this.flushSettled();
    });
  }

  drawWin(animate) {
    const g = this.g; const svg = this.el.win;
    this.el.pieces.querySelectorAll('.piece').forEach((p) => p.classList.remove('win'));
    if (!g || !g.result || !g.result.lines || !g.result.lines.length || this.busy) { svg.innerHTML = ''; return; }
    const { cols } = g;
    const pt = (i) => [(i % cols) + 0.5, Math.floor(i / cols) + 0.5];
    let html = '';
    const winners = new Set();
    g.result.lines.forEach((line) => {
      const [x1, y1] = pt(line[0]); const [x2, y2] = pt(line[line.length - 1]);
      const m = g.board[line[0]] === 'Y' ? 'y' : 'r';
      line.forEach((i) => winners.add(i));
      html += `<line class="line glow l-${m}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><line class="line l-${m}${animate ? ' new' : ''}" pathLength="1" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
    });
    svg.innerHTML = html;
    // kazanan taşlar parlar
    this.drawPieces(g.board, {});
    this.el.pieces.querySelectorAll('.piece').forEach((p) => {
      const m = /--c:(\d+);--r:(\d+)/.exec(p.getAttribute('style') || '');
      if (m && winners.has(Number(m[2]) * cols + Number(m[1]))) p.classList.add('win');
    });
    if (animate) {
      const pts = [...winners].map((i) => this.center(i));
      const mark = g.board[[...winners][0]];
      this.fx.sparkle(pts, 1 / cols, this.color(mark));
      this.onFx('line', {});
    }
  }
}

export { esc };
