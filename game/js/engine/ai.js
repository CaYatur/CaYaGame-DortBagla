/*
 * Bilgisayar rakip: negamax + alfa-beta budama, yinelemeli derinleştirme, aktarım tablosu (Zobrist),
 * hamle sıralaması (önce tablodaki en iyi hamle, sonra ortadan kenara). Özel hamleler (bomba, döndürme,
 * alttan çekme) aynı aramaya girer; kural motoruyla aynı sonucu verir (testlerde karşılaştırılır).
 * Dört düzey: kolay (sığ ve hatalı), orta, zor, usta (süre sınırına kadar derinleşir).
 */
import { VARIANTS, decode, ROT_L, ROT_R } from './rules.js';

export const LEVELS = ['easy', 'normal', 'hard', 'expert'];
export const LEVEL_RATING = { easy: 800, normal: 1050, hard: 1300, expert: 1550 };
const PLAN = {
  easy: { depth: 2, ms: 60, blunder: 0.35, missWin: 0.25, missBlock: 0.45 },
  normal: { depth: 4, ms: 160, blunder: 0.08, missWin: 0, missBlock: 0.1 },
  hard: { depth: 9, ms: 450, blunder: 0, missWin: 0, missBlock: 0 },
  expert: { depth: 24, ms: 1100, blunder: 0, missWin: 0, missBlock: 0 },
};

/** Elo beklentisine göre puan değişimi. */
export function ratingDelta(mine, opp, outcome, k = 24) {
  const exp = 1 / (1 + 10 ** ((opp - mine) / 400));
  return Math.round(k * (outcome - exp));
}

const WIN = 1e6;
const ABORT = { abort: true };

// ------------------------------------------------------------ hızlı arama durumu
// b: Int8Array (0 boş, 1 = R, 2 = Y). Sıra: 1 ya da 2.
function fromGame(g) {
  const b = new Int8Array(g.cols * g.rows);
  g.board.forEach((m, i) => { b[i] = m === 'R' ? 1 : m === 'Y' ? 2 : 0; });
  const def = VARIANTS[g.v];
  return {
    b, cols: g.cols, rows: g.rows, need: g.need, turn: g.turn === 'R' ? 1 : 2,
    bombs: [0, g.bombs.R, g.bombs.Y], spins: [0, g.spins.R, g.spins.Y],
    pull: Boolean(def.pull), ply: g.moves.length, limit: g.limit || 0,
    windows: windowsFor(g.cols, g.rows, g.need), center: (g.cols - 1) / 2,
  };
}

const winCache = new Map();
function windowsFor(cols, rows, need) {
  const key = cols + 'x' + rows + 'x' + need;
  if (winCache.has(key)) return winCache.get(key);
  const w = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
      const er = r + dr * (need - 1); const ec = c + dc * (need - 1);
      if (er < 0 || er >= rows || ec < 0 || ec >= cols) continue;
      const cells = new Int16Array(need);
      for (let k = 0; k < need; k++) cells[k] = (r + dr * k) * cols + (c + dc * k);
      w.push(cells);
    }
  }
  winCache.set(key, w);
  return w;
}

function landing(s, c) { for (let r = s.rows - 1; r >= 0; r--) if (!s.b[r * s.cols + c]) return r; return -1; }

function lineAt(s, idx) {
  const { b, cols, rows, need } = s; const m = b[idx];
  const r0 = (idx / cols) | 0; const c0 = idx % cols;
  for (let d = 0; d < 4; d++) {
    const dr = d === 0 ? 0 : 1; const dc = d === 1 ? 0 : d === 3 ? -1 : 1;
    let n = 1;
    let r = r0 + dr; let c = c0 + dc;
    while (r >= 0 && r < rows && c >= 0 && c < cols && b[r * cols + c] === m) { n++; r += dr; c += dc; }
    r = r0 - dr; c = c0 - dc;
    while (r >= 0 && r < rows && c >= 0 && c < cols && b[r * cols + c] === m) { n++; r -= dr; c -= dc; }
    if (n >= need) return true;
  }
  return false;
}

function scanLines(s) {
  // [R'nin dizisi var mı, Y'nin dizisi var mı]
  let r1 = false; let r2 = false;
  for (const w of s.windows) {
    const m = s.b[w[0]]; if (!m) continue;
    let ok = true;
    for (let k = 1; k < w.length; k++) if (s.b[w[k]] !== m) { ok = false; break; }
    if (ok) { if (m === 1) r1 = true; else r2 = true; if (r1 && r2) break; }
  }
  return [r1, r2];
}

function compact(s) {
  const { b, cols, rows } = s;
  for (let c = 0; c < cols; c++) {
    let w = rows - 1;
    for (let r = rows - 1; r >= 0; r--) { const i = r * cols + c; if (b[i]) { if (r !== w) { b[w * cols + c] = b[i]; b[i] = 0; } w--; } }
  }
}

function rotateInPlace(s, dir) {
  const n = s.cols; const src = s.b.slice();
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const j = dir > 0 ? c * n + (n - 1 - r) : (n - 1 - c) * n + r;
    s.b[j] = src[r * n + c];
  }
}

function genMoves(s, order) {
  const out = [];
  for (const c of order) if (!s.b[c]) out.push(c);
  if (s.bombs[s.turn] > 0) for (const c of order) if (!s.b[c]) out.push(16 + c);
  if (s.pull) { const base = (s.rows - 1) * s.cols; for (const c of order) if (s.b[base + c] === s.turn) out.push(32 + c); }
  if (s.spins[s.turn] > 0 && s.cols === s.rows) out.push(ROT_L, ROT_R);
  return out;
}

/**
 * Hamleyi uygular, geri almak için kayıt döner. outcome: 0 sürüyor, 1 hamle yapan kazandı, -1 rakip kazandı, 2 berabere.
 */
function make(s, mv) {
  const me = s.turn; const undo = { mv, idx: -1, copy: null, me };
  let outcome = 0;
  if (mv < 16) {
    const r = landing(s, mv); const idx = r * s.cols + mv;
    s.b[idx] = me; undo.idx = idx;
    if (lineAt(s, idx)) outcome = 1;
  } else {
    undo.copy = s.b.slice();
    if (mv < 32) {
      const c = mv - 16; const r = landing(s, c); const idx = r * s.cols + c;
      const r0 = r; const c0 = c;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r0 + dr; const cc = c0 + dc;
        if (rr >= 0 && rr < s.rows && cc >= 0 && cc < s.cols) s.b[rr * s.cols + cc] = 0;
      }
      s.b[idx] = 0;
      compact(s); s.bombs[me]--;
    } else if (mv < 48) {
      s.b[(s.rows - 1) * s.cols + (mv - 32)] = 0; compact(s);
    } else {
      rotateInPlace(s, mv === ROT_R ? 1 : -1); compact(s); s.spins[me]--;
    }
    const [l1, l2] = scanLines(s);
    const mine = me === 1 ? l1 : l2; const theirs = me === 1 ? l2 : l1;
    if (mine && theirs) outcome = 2; else if (mine) outcome = 1; else if (theirs) outcome = -1;
  }
  s.turn = 3 - me; s.ply++;
  if (!outcome && s.limit && s.ply >= s.limit) outcome = 2;
  return { undo, outcome };
}

function unmake(s, u) {
  s.turn = u.me; s.ply--;
  if (u.copy) {
    s.b.set(u.copy);
    if (u.mv >= 16 && u.mv < 32) s.bombs[u.me]++;
    else if (u.mv >= 48) s.spins[u.me]++;
  } else s.b[u.idx] = 0;
}

// ------------------------------------------------------------ değerlendirme
const WEIGHTS = { 4: [0, 1, 9, 80], 5: [0, 1, 5, 30, 140] };
function evaluate(s) {
  const me = s.turn; const W = WEIGHTS[s.need] || WEIGHTS[4];
  let score = 0;
  const { b, windows } = s;
  for (let k = 0; k < windows.length; k++) {
    const w = windows[k];
    let a = 0; let o = 0;
    for (let j = 0; j < w.length; j++) { const v = b[w[j]]; if (v === me) a++; else if (v) o++; }
    if (a && !o) score += W[a] || 0;
    else if (o && !a) score -= (W[o] || 0) * 1.15;
  }
  // orta sütunlar daha çok diziye girer
  const { cols, rows, center } = s;
  for (let c = 0; c < cols; c++) {
    const wgt = 3 - Math.min(3, Math.abs(c - center));
    if (wgt <= 0) continue;
    for (let r = 0; r < rows; r++) { const v = b[r * cols + c]; if (v === me) score += wgt; else if (v) score -= wgt; }
  }
  score += (s.bombs[me] - s.bombs[3 - me]) * 18 + (s.spins[me] - s.spins[3 - me]) * 12;
  return score;
}

// ------------------------------------------------------------ Zobrist
const zCache = new Map();
function zobrist(size) {
  if (zCache.has(size)) return zCache.get(size);
  let seed = 0x9e3779b9 ^ size;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed >>> 0; };
  const t = { a: new Uint32Array(size * 3), b: new Uint32Array(size * 3), turn: [rnd(), rnd()], tok: new Uint32Array(64) };
  for (let i = 0; i < size * 3; i++) { t.a[i] = rnd(); t.b[i] = rnd(); }
  for (let i = 0; i < 64; i++) t.tok[i] = rnd();
  zCache.set(size, t);
  return t;
}
function hashOf(s, z) {
  let h1 = s.turn === 1 ? z.turn[0] : 0; let h2 = s.turn === 2 ? z.turn[1] : 0;
  const b = s.b;
  for (let i = 0; i < b.length; i++) if (b[i]) { const k = i * 3 + b[i]; h1 ^= z.a[k]; h2 ^= z.b[k]; }
  h1 ^= z.tok[(s.bombs[1] & 7)] ^ z.tok[8 + (s.bombs[2] & 7)] ^ z.tok[16 + (s.spins[1] & 7)] ^ z.tok[24 + (s.spins[2] & 7)];
  return (h1 >>> 0) * 2097152 + (h2 & 0x1fffff);
}

// ------------------------------------------------------------ arama
function search(g, { maxDepth, ms, now = () => Date.now(), exact = false }) {
  const s = fromGame(g);
  const order = [...Array(s.cols).keys()].sort((a, b) => Math.abs(a - s.center) - Math.abs(b - s.center));
  const z = zobrist(s.b.length);
  const tt = new Map();
  const deadline = now() + ms;
  let nodes = 0;
  let rootScores = null;

  function negamax(depth, alpha, beta, ply) {
    if ((++nodes & 1023) === 0 && now() > deadline) throw ABORT;
    const key = hashOf(s, z);
    const hit = tt.get(key);
    let best = -1;
    if (hit) {
      best = hit.best;
      if (hit.depth >= depth) {
        if (hit.flag === 0) return hit.score;
        if (hit.flag === 1 && hit.score >= beta) return hit.score;
        if (hit.flag === -1 && hit.score <= alpha) return hit.score;
      }
    }
    const moves = genMoves(s, order);
    if (!moves.length) return 0;
    if (best >= 0) { const k = moves.indexOf(best); if (k > 0) { moves.splice(k, 1); moves.unshift(best); } }
    // hemen kazandıran taş varsa aramaya gerek yok
    for (const mv of moves) {
      if (mv >= 16) continue;
      const r = landing(s, mv); const idx = r * s.cols + mv;
      s.b[idx] = s.turn; const won = lineAt(s, idx); s.b[idx] = 0;
      if (won) return WIN - ply - 1;
    }
    if (depth <= 0) return evaluate(s);
    const a0 = alpha;
    let bestScore = -Infinity; let bestMove = moves[0];
    for (const mv of moves) {
      const { undo, outcome } = make(s, mv);
      let sc;
      if (outcome === 1) sc = WIN - ply - 1;
      else if (outcome === -1) sc = -(WIN - ply - 1);
      else if (outcome === 2) sc = 0;
      else sc = -negamax(depth - 1, -beta, -alpha, ply + 1);
      unmake(s, undo);
      if (sc > bestScore) { bestScore = sc; bestMove = mv; }
      if (sc > alpha) alpha = sc;
      if (alpha >= beta) break;
    }
    tt.set(key, { depth, score: bestScore, flag: bestScore <= a0 ? -1 : bestScore >= beta ? 1 : 0, best: bestMove });
    if (tt.size > 400000) tt.clear();
    return bestScore;
  }

  function root(depth) {
    const moves = genMoves(s, order);
    const prevBest = rootScores ? rootScores[0].mv : -1;
    if (prevBest >= 0) { const k = moves.indexOf(prevBest); if (k > 0) { moves.splice(k, 1); moves.unshift(prevBest); } }
    const scores = [];
    let alpha = -Infinity;
    for (const mv of moves) {
      const { undo, outcome } = make(s, mv);
      let sc;
      try {
        if (outcome === 1) sc = WIN - 1;
        else if (outcome === -1) sc = -(WIN - 1);
        else if (outcome === 2) sc = 0;
        else sc = -negamax(depth - 1, -Infinity, exact ? Infinity : -alpha, 1);
      } finally { unmake(s, undo); }
      scores.push({ mv, score: sc });
      if (sc > alpha) alpha = sc;
    }
    scores.sort((a, b) => b.score - a.score);
    return scores;
  }

  let reached = 0;
  for (let d = 1; d <= maxDepth; d++) {
    try { rootScores = root(d); reached = d; } catch (e) { if (e !== ABORT) throw e; break; }
    if (Math.abs(rootScores[0].score) > WIN / 2) break; // zorunlu sonuç bulundu
    if (now() > deadline) break;
  }
  return { scores: rootScores || [], depth: reached, nodes };
}

/**
 * Bilgisayarın hamlesi. opts.rng: rastgelelik (testlerde sabitlenir), opts.ms: süre sınırı.
 * Dönüş: hamle (tamsayı).
 */
export function chooseMove(g, level = 'normal', opts = {}) {
  const plan = { ...(PLAN[level] || PLAN.normal) };
  if (opts.ms) plan.ms = opts.ms;
  const rng = opts.rng || Math.random;
  const res = search(g, { maxDepth: plan.depth, ms: plan.ms, now: opts.now, exact: level === 'easy' || level === 'normal' });
  const list = res.scores;
  if (!list.length) return -1;
  const best = list[0];
  if (level === 'easy' || level === 'normal') {
    const wins = list.filter((x) => x.score > WIN / 2);
    if (wins.length && rng() >= plan.missWin) return wins[0].mv;
    // kolay: bazen rastgele, bazen savunmayı kaçırır
    if (rng() < plan.blunder) {
      const safe = list.filter((x) => x.score > -WIN / 2);
      const pool = (safe.length && rng() > plan.missBlock ? safe : list).filter((x) => decode(x.mv).type === 'drop' || rng() < 0.3);
      const pick = pool.length ? pool : list;
      return pick[Math.floor(rng() * pick.length)].mv;
    }
    const near = list.filter((x) => x.score >= best.score - (level === 'easy' ? 60 : 12) && x.score > -WIN / 2);
    if (near.length > 1) return near[Math.floor(rng() * near.length)].mv;
  }
  return best.mv;
}

/** Testler ve ipucu için: en iyi hamle ve skoru. */
export function analyse(g, { depth = 8, ms = 1500 } = {}) {
  const r = search(g, { maxDepth: depth, ms });
  return { move: r.scores.length ? r.scores[0].mv : -1, score: r.scores.length ? r.scores[0].score : 0, depth: r.depth, nodes: r.nodes, forcedWin: r.scores.length > 0 && r.scores[0].score > WIN / 2, forcedLoss: r.scores.length > 0 && r.scores[0].score < -WIN / 2 };
}

export { ROT_L, ROT_R };

/** Yalnız testler için: aramanın iç hamle uygulayıcısı kural motoruyla karşılaştırılır. */
export const _internal = { fromGame, make, unmake, genMoves };
