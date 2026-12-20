/*
 * Dört Bağla kural motoru. Saf işlevler: tarayıcıya ve SDK'ya bağlı değil, testlerde ve yapay zekâda da kullanılır.
 *
 * Tahta: cols × rows, hücre i = r * cols + c, r = 0 en üst satır. Taşlar aşağı düşer (r büyür).
 * Oyuncular: 'R' (kırmızı) ve 'Y' (sarı). Boş hücre null.
 *
 * Hamleler küçük tamsayılarla yazılır (tekrar kayıtları ve ağ mesajları kısa kalsın diye):
 *   0..15   taşı c sütununa bırak
 *   16..31  bombayı c sütununa bırak       (bomba kipi)
 *   32..47  c sütununun en altındaki kendi taşını çek (alttan çekme kipi)
 *   48 / 49 tahtayı sola / sağa 90° döndür (dönen tahta kipi)
 */

export const VARIANT_IDS = ['classic', 'five', 'bomb', 'spin', 'pull'];
export const SIZE_IDS = ['small', 'normal', 'large'];

const STD = { small: [6, 5], normal: [7, 6], large: [9, 7] };
export const VARIANTS = {
  classic: { need: 4, sizes: STD },
  five: { need: 5, sizes: { small: [8, 7], normal: [9, 7], large: [11, 8] } },
  bomb: { need: 4, sizes: STD, bombs: { small: 1, normal: 2, large: 3 } },
  spin: { need: 4, sizes: { small: [6, 6], normal: [7, 7], large: [8, 8] }, spins: { small: 2, normal: 2, large: 3 }, limitFactor: 2 },
  pull: { need: 4, sizes: STD, pull: true, limitFactor: 2 },
};

export const ROT_L = 48;
export const ROT_R = 49;
export const drop = (c) => c;
export const bomb = (c) => 16 + c;
export const pull = (c) => 32 + c;

export const other = (m) => (m === 'R' ? 'Y' : 'R');

export function decode(mv) {
  if (mv === ROT_L) return { type: 'rot', dir: -1 };
  if (mv === ROT_R) return { type: 'rot', dir: 1 };
  if (!Number.isInteger(mv) || mv < 0 || mv > 49) return null;
  return { type: ['drop', 'bomb', 'pull'][mv >> 4], col: mv & 15 };
}

export function sizeOf(v, size) {
  const def = VARIANTS[v] || VARIANTS.classic;
  const s = def.sizes[size] || def.sizes.normal;
  return { cols: s[0], rows: s[1] };
}

/** Yeni oyun. first: ilk hamleyi yapan ('R' ya da 'Y'). */
export function createGame(v = 'classic', size = 'normal', first = 'R') {
  if (!VARIANTS[v]) v = 'classic';
  if (!SIZE_IDS.includes(size)) size = 'normal';
  const def = VARIANTS[v];
  const { cols, rows } = sizeOf(v, size);
  const nb = def.bombs ? def.bombs[size] : 0;
  const ns = def.spins ? def.spins[size] : 0;
  return {
    v, size, cols, rows, need: def.need, first,
    board: new Array(cols * rows).fill(null),
    turn: first, moves: [], result: null, anim: null,
    bombs: { R: nb, Y: nb }, spins: { R: ns, Y: ns },
    limit: def.limitFactor ? cols * rows * def.limitFactor : 0,
  };
}

/** Sütunda taşın ineceği satır; sütun doluysa -1. */
export function landingRow(board, cols, rows, c) {
  for (let r = rows - 1; r >= 0; r--) if (!board[r * cols + c]) return r;
  return -1;
}

export function legalMoves(g) {
  if (g.result) return [];
  const out = [];
  const { cols, rows, board, turn } = g;
  for (let c = 0; c < cols; c++) if (!board[c]) out.push(c);
  if (g.bombs[turn] > 0) for (let c = 0; c < cols; c++) if (!board[c]) out.push(16 + c);
  if (VARIANTS[g.v].pull) for (let c = 0; c < cols; c++) if (board[(rows - 1) * cols + c] === turn) out.push(32 + c);
  if (g.spins[turn] > 0) out.push(ROT_L, ROT_R);
  return out;
}

export function isLegal(g, mv) {
  if (!g || g.result) return false;
  const d = decode(mv);
  if (!d) return false;
  const { cols, rows, board, turn } = g;
  if (d.type === 'rot') return g.spins[turn] > 0 && g.cols === g.rows;
  if (d.col >= cols) return false;
  if (d.type === 'drop') return !board[d.col];
  if (d.type === 'bomb') return g.bombs[turn] > 0 && !board[d.col];
  if (d.type === 'pull') return Boolean(VARIANTS[g.v].pull) && board[(rows - 1) * cols + d.col] === turn;
  return false;
}

/** Taşları aşağı sıkıştırır (yerinde). Düşen taşlar: [eski, yeni] dizisi. */
export function gravity(board, cols, rows) {
  const falls = [];
  for (let c = 0; c < cols; c++) {
    let w = rows - 1;
    for (let r = rows - 1; r >= 0; r--) {
      const i = r * cols + c;
      if (board[i]) {
        if (r !== w) { const j = w * cols + c; board[j] = board[i]; board[i] = null; falls.push([i, j]); }
        w--;
      }
    }
  }
  return falls;
}

/** Kare tahtayı döndürür. dir 1 = saat yönü, -1 = ters. Yeni tahta ve [eski, yeni] eşlemesi. */
export function rotate(board, n, dir) {
  const out = new Array(n * n).fill(null);
  const map = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const i = r * n + c;
    // saat yönü: (r, c) -> (c, n-1-r); ters: (r, c) -> (n-1-c, r)
    const j = dir > 0 ? c * n + (n - 1 - r) : (n - 1 - c) * n + r;
    out[j] = board[i];
    if (board[i]) map.push([i, j]);
  }
  return { board: out, map };
}

const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

/** Hücreden geçen, en az `need` uzunluktaki dizi (yoksa null). */
export function lineThrough(board, cols, rows, need, idx) {
  const m = board[idx]; if (!m) return null;
  const r0 = Math.floor(idx / cols); const c0 = idx % cols;
  let best = null;
  for (const [dr, dc] of DIRS) {
    const cells = [idx];
    for (const s of [1, -1]) {
      let r = r0 + dr * s; let c = c0 + dc * s;
      while (r >= 0 && r < rows && c >= 0 && c < cols && board[r * cols + c] === m) { if (s > 0) cells.push(r * cols + c); else cells.unshift(r * cols + c); r += dr * s; c += dc * s; }
    }
    if (cells.length >= need && (!best || cells.length > best.length)) best = cells;
  }
  return best;
}

/** Tahtadaki tüm diziler: { R: [[i..]], Y: [[i..]] } (en uzun koşular). */
export function allLines(board, cols, rows, need) {
  const out = { R: [], Y: [] };
  for (const [dr, dc] of DIRS) {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c; const m = board[i]; if (!m) continue;
      const pr = r - dr; const pc = c - dc;
      if (pr >= 0 && pr < rows && pc >= 0 && pc < cols && board[pr * cols + pc] === m) continue; // koşunun başı değil
      const cells = [];
      let rr = r; let cc = c;
      while (rr >= 0 && rr < rows && cc >= 0 && cc < cols && board[rr * cols + cc] === m) { cells.push(rr * cols + cc); rr += dr; cc += dc; }
      if (cells.length >= need) out[m].push(cells);
    }
  }
  return out;
}

export function neighbors(idx, cols, rows) {
  const r0 = Math.floor(idx / cols); const c0 = idx % cols; const out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const r = r0 + dr; const c = c0 + dc;
    if (r >= 0 && r < rows && c >= 0 && c < cols) out.push(r * cols + c);
  }
  return out;
}

/**
 * Hamleyi uygular; geçersizse null. Yeni durum döner, eskisi değişmez.
 * g.anim: arayüzün canlandırması için ne olduğunu anlatır.
 *   { type, by, at, removed: [i], falls: [[eski, yeni]], rot: ±1, rotMap: [[eski, yeni]] }
 */
export function applyMove(g, mv) {
  if (!isLegal(g, mv)) return null;
  const d = decode(mv);
  const me = g.turn;
  const { cols, rows, need } = g;
  let board = g.board.slice();
  const anim = { type: d.type, by: me, at: -1, removed: [], falls: [], rot: 0, rotMap: null };
  const n = { ...g, board, moves: g.moves.concat([mv]), turn: other(me), anim, bombs: { ...g.bombs }, spins: { ...g.spins } };
  let result = null;

  if (d.type === 'drop') {
    const r = landingRow(board, cols, rows, d.col);
    const idx = r * cols + d.col;
    board[idx] = me; anim.at = idx;
    const line = lineThrough(board, cols, rows, need, idx);
    if (line) result = { winner: me, lines: [line] };
  } else {
    if (d.type === 'bomb') {
      const r = landingRow(board, cols, rows, d.col);
      const idx = r * cols + d.col;
      anim.at = idx;
      anim.removed = neighbors(idx, cols, rows).filter((i) => board[i]);
      anim.removed.forEach((i) => { board[i] = null; });
      anim.falls = gravity(board, cols, rows);
      n.bombs[me]--;
    } else if (d.type === 'pull') {
      const idx = (rows - 1) * cols + d.col;
      board[idx] = null; anim.at = idx;
      anim.falls = gravity(board, cols, rows);
    } else if (d.type === 'rot') {
      const rot = rotate(board, cols, d.dir);
      board = rot.board; n.board = board;
      anim.rot = d.dir; anim.rotMap = rot.map;
      anim.falls = gravity(board, cols, rows);
      n.spins[me]--;
    }
    const lines = allLines(board, cols, rows, need);
    const mine = lines[me].length > 0; const theirs = lines[other(me)].length > 0;
    if (mine && theirs) result = { winner: 'draw', both: true, lines: [...lines[me], ...lines[other(me)]] };
    else if (mine) result = { winner: me, lines: lines[me] };
    else if (theirs) result = { winner: other(me), lines: lines[other(me)], selfHarm: true };
  }

  if (!result && g.limit && n.moves.length >= g.limit) result = { winner: 'draw', limit: true, lines: [] };
  n.result = result;
  if (!result && legalMoves(n).length === 0) n.result = { winner: 'draw', full: true, lines: [] };
  return n;
}

/** Hamle listesini baştan oynatır (tekrar izleme). Geçersiz hamlede durur. */
export function replay(v, size, moves, first = 'R', upto = moves.length) {
  let g = createGame(v, size, first);
  for (let i = 0; i < Math.min(upto, moves.length); i++) {
    const n = applyMove(g, moves[i]);
    if (!n) break;
    g = n;
  }
  return g;
}

/** `mark` oyuncusunun bir sonraki taşla hemen kazanacağı sütunlar (tehdit uyarısı ve yapay zekâ için). */
export function winningDrops(g, mark) {
  const out = [];
  const { cols, rows, need } = g;
  const board = g.board.slice();
  for (let c = 0; c < cols; c++) {
    const r = landingRow(board, cols, rows, c);
    if (r < 0) continue;
    const i = r * cols + c;
    board[i] = mark;
    if (lineThrough(board, cols, rows, need, i)) out.push(c);
    board[i] = null;
  }
  return out;
}

/** Oyuncunun bu oyunda bıraktığı taş sayısı (kusursuz zafer başarımı için). */
export function dropsBy(g, mark) {
  let n = 0; let turn = g.first;
  for (const mv of g.moves) { if (turn === mark && mv < 16) n++; turn = other(turn); }
  return n;
}

export function cellRC(g, i) { return [Math.floor(i / g.cols), i % g.cols]; }
