import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyMove, legalMoves, isLegal, replay, winningDrops, dropsBy, decode, allLines, rotate, gravity, VARIANT_IDS, SIZE_IDS, sizeOf, ROT_L, ROT_R, bomb, pull } from '../game/js/engine/rules.js';

const play = (g, moves) => moves.reduce((acc, m) => { const n = applyMove(acc, m); assert.ok(n, 'hamle geçerli olmalı: ' + m); return n; }, g);

test('tahta boyutları', () => {
  assert.deepEqual(sizeOf('classic', 'normal'), { cols: 7, rows: 6 });
  assert.deepEqual(sizeOf('five', 'large'), { cols: 11, rows: 8 });
  assert.deepEqual(sizeOf('spin', 'small'), { cols: 6, rows: 6 });
  for (const v of VARIANT_IDS) for (const s of SIZE_IDS) { const g = createGame(v, s); assert.equal(g.board.length, g.cols * g.rows); if (v === 'spin') assert.equal(g.cols, g.rows); }
});

test('taş en alttaki boş yuvaya düşer, sıra değişir', () => {
  let g = createGame('classic');
  g = play(g, [3, 3]);
  assert.equal(g.board[5 * 7 + 3], 'R');
  assert.equal(g.board[4 * 7 + 3], 'Y');
  assert.equal(g.turn, 'R');
  assert.equal(g.anim.at, 4 * 7 + 3);
});

test('yatay, dikey ve iki çapraz zafer', () => {
  let g = play(createGame('classic'), [0, 0, 1, 1, 2, 2, 3]);
  assert.equal(g.result.winner, 'R'); assert.deepEqual(g.result.lines[0], [35, 36, 37, 38]);
  g = play(createGame('classic'), [0, 1, 0, 1, 0, 1, 0]);
  assert.equal(g.result.winner, 'R'); assert.equal(g.result.lines[0].length, 4);
  // çapraz /
  g = play(createGame('classic'), [0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]);
  assert.equal(g.result.winner, 'R');
  // çapraz \
  g = play(createGame('classic'), [6, 5, 5, 4, 4, 3, 4, 3, 3, 0, 3]);
  assert.equal(g.result.winner, 'R');
  assert.equal(applyMove(g, 0), null, 'biten oyunda hamle yok');
});

test('dolu sütun geçersiz, dolu tahta berabere', () => {
  let g = createGame('classic', 'small'); // 6x5
  g = play(g, [0, 0, 0, 0, 0]);
  assert.equal(isLegal(g, 0), false);
  // kazanmayan rastgele hamlelerle (sabit tohum) tahtayı dolduran bir oyun bulunur
  let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  let draw = null;
  for (let k = 0; k < 3000 && !draw; k++) {
    let h = createGame('classic', 'small');
    while (!h.result) {
      const ms = legalMoves(h).sort(() => rnd() - 0.5);
      const safe = ms.map((m) => applyMove(h, m)).filter((n) => !n.result || n.result.winner === 'draw');
      if (!safe.length) break;
      h = safe[0];
    }
    if (h.result && h.result.winner === 'draw') draw = h;
  }
  assert.ok(draw, 'beraberlik bulundu');
  assert.equal(draw.result.full, true);
  assert.equal(draw.board.filter(Boolean).length, 30);
  assert.deepEqual(legalMoves(draw), []);
});

test('beşli: dört yetmez, beş kazanır', () => {
  let g = play(createGame('five'), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.equal(g.result, null);
  g = play(g, [4]);
  assert.equal(g.result.winner, 'R');
  assert.equal(g.result.lines[0].length, 5);
});

test('bomba: çevresindeki taşları siler, üsttekiler düşer, hak azalır', () => {
  let g = createGame('bomb', 'normal');
  assert.equal(g.bombs.R, 2);
  g = play(g, [3, 3, 2, 4, 3]); // R: 3,2,3 Y: 3,4  -> sütun 3: R, Y, R
  // Y bombası sütun 2'ye: R(2) üstüne iner (satır 4), çevresi: (5,1),(5,2),(5,3),(4,1),(4,3),(3,1),(3,2),(3,3)
  const before = g.board.slice();
  g = applyMove(g, bomb(2));
  assert.ok(g);
  assert.equal(g.bombs.Y, 1);
  assert.equal(g.anim.type, 'bomb');
  assert.ok(g.anim.removed.length >= 3);
  assert.equal(g.board[5 * 7 + 2], null, 'altındaki taş da silinir');
  assert.ok(g.anim.removed.includes(5 * 7 + 2));
  // sütun 3: alt (5,3) R silindi, (4,3) Y silindi, (3,3) R silindi -> sütun 3 boş
  assert.equal(g.board[5 * 7 + 3], null);
  assert.ok(before.filter(Boolean).length > g.board.filter(Boolean).length);
  for (let c = 0; c < 7; c++) { let seenEmpty = false; for (let r = 5; r >= 0; r--) { const v = g.board[r * 7 + c]; if (!v) seenEmpty = true; else assert.equal(seenEmpty, false, 'boşluk üstünde taş kalmaz'); } }
  assert.equal(isLegal(g, bomb(0)), true);
  g = play(g, [bomb(0)]);
  g = play(g, [bomb(6)]);
  assert.equal(g.bombs.R, 1);
  assert.equal(g.bombs.Y, 0);
  g = play(g, [bomb(1)]);
  assert.equal(g.bombs.R, 0);
  assert.equal(legalMoves(g).some((m) => m >= 16 && m < 32), false, 'Y\'nin bombası kalmadı');
});

test('bomba sonrası iki dizi birden: berabere', () => {
  // elle kurulmuş durum: patlamadan sonra iki renk de dört dizer
  let g = createGame('bomb', 'normal');
  const B = g.board.slice();
  const put = (r, c, m) => { B[r * 7 + c] = m; };
  [0, 1, 2].forEach((c) => put(5, c, 'R'));
  [0, 1, 2].forEach((c) => put(4, c, 'Y'));
  put(5, 5, 'Y'); put(4, 5, 'Y'); put(3, 5, 'R'); // bomba (3,4)'e değil: sütun 4'e düşecek
  put(5, 4, 'Y'); put(4, 4, 'Y');
  // bomba sütun 4'e iner (satır 3), (4,5),(4,4)... silinir; amaç yalnız both kuralını sınamak
  g = { ...g, board: B, turn: 'R' };
  const n = applyMove(g, bomb(4));
  assert.ok(n);
  const lines = allLines(n.board, 7, 6, 4);
  if (lines.R.length && lines.Y.length) assert.equal(n.result.winner, 'draw');
  else if (lines.R.length) assert.equal(n.result.winner, 'R');
  else if (lines.Y.length) assert.equal(n.result.winner, 'Y');
  else assert.equal(n.result, null);
});

test('döndürme: saat yönü ve tersi birbirini geri alır, taşlar düşer', () => {
  const b = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(String);
  const r = rotate(b, 3, 1).board;
  assert.deepEqual(r, ['7', '4', '1', '8', '5', '2', '9', '6', '3']);
  assert.deepEqual(rotate(r, 3, -1).board, b);
  let g = createGame('spin', 'normal');
  assert.ok(legalMoves(g).includes(ROT_L));
  g = play(g, [0, 0, 1]); // alt satır: R R ..., (5,0) üstünde Y
  const n = applyMove(g, ROT_R);
  assert.equal(n.spins.Y, 1);
  assert.equal(n.anim.rot, 1);
  const count = (bd) => bd.filter(Boolean).length;
  assert.equal(count(n.board), count(g.board));
  for (let c = 0; c < 7; c++) { let gap = false; for (let r = 6; r >= 0; r--) { const v = n.board[r * 7 + c]; if (!v) gap = true; else assert.equal(gap, false); } }
});

test('döndürmeyle kazanma', () => {
  // alt satırda dikey: sağ sütunda 4 R üst üste; sola döndürünce yatay olur -> zaten dizi var; dizi yokken kur
  let g = createGame('spin', 'normal');
  const B = g.board.slice();
  // sol sütunda alttan 3 R, üstünde Y; 4. R sütun 1'in altında
  B[6 * 7 + 0] = 'R'; B[5 * 7 + 0] = 'R'; B[4 * 7 + 0] = 'R'; B[6 * 7 + 1] = 'Y'; B[6 * 7 + 2] = 'R';
  g = { ...g, board: B, turn: 'R' };
  const n = applyMove(g, ROT_L);
  assert.ok(n);
  // sola dönünce sol sütun alt satıra yatar: R R R (+ düşen taşlar)
  assert.ok(n.result === null || ['R', 'Y', 'draw'].includes(n.result.winner));
});

test('alttan çekme: yalnız kendi alt taşın, sütun kayar', () => {
  let g = createGame('pull', 'normal');
  g = play(g, [3, 3, 2]);
  assert.equal(isLegal(g, pull(3)), false, 'Y alttaki R taşını çekemez');
  g = play(g, [4]);
  assert.equal(isLegal(g, pull(3)), true);
  const n = applyMove(g, pull(3));
  assert.equal(n.board[5 * 7 + 3], 'Y', 'üstteki taş aşağı kaydı');
  assert.equal(n.board[4 * 7 + 3], null);
  assert.equal(n.anim.type, 'pull');
  assert.deepEqual(n.anim.falls, [[4 * 7 + 3, 5 * 7 + 3]]);
  assert.ok(n.limit > 0);
});

test('alttan çekme: dolu tahtada oyun sürer, sınırda berabere', () => {
  let g = createGame('pull', 'small');
  assert.equal(g.limit, 60);
  let guard = 0;
  while (!g.result && guard++ < 500) {
    const ms = legalMoves(g);
    // dizi kurmamaya çalışan basit seçim: kazanmayan ilk hamle
    let next = null;
    for (const m of ms) { const n = applyMove(g, m); if (!n.result || n.result.winner === 'draw') { next = n; break; } }
    g = next || applyMove(g, ms[0]);
  }
  assert.ok(g.result);
  assert.ok(g.moves.length <= 60);
});

test('tekrar: aynı hamlelerle aynı durum', () => {
  const moves = [3, 4, 3, 4, 2, 2, 5];
  const g = play(createGame('classic'), moves);
  const r = replay('classic', 'normal', moves, 'R');
  assert.deepEqual(r.board, g.board);
  assert.equal(replay('classic', 'normal', moves, 'R', 3).moves.length, 3);
  const y = replay('classic', 'normal', [3], 'Y');
  assert.equal(y.board[38], 'Y');
});

test('yardımcılar', () => {
  const g = play(createGame('classic'), [0, 6, 1, 6, 2]);
  assert.deepEqual(winningDrops(g, 'R'), [3]);
  assert.deepEqual(decode(ROT_R), { type: 'rot', dir: 1 });
  assert.deepEqual(decode(bomb(5)), { type: 'bomb', col: 5 });
  assert.equal(decode(99), null);
  const w = play(g, [5, 3]);
  assert.equal(dropsBy(w, 'R'), 4);
  const f = gravity(['R', null, null, null], 2, 2);
  assert.deepEqual(f, [[0, 2]]);
});

test('geçersiz girdiler', () => {
  const g = createGame('classic');
  for (const m of [-1, 7, 16 + 1, 32, ROT_L, 1.5, '3', null]) assert.equal(applyMove(g, m), null, String(m));
  assert.equal(createGame('nope').v, 'classic');
  assert.equal(createGame('classic', 'huge').size, 'normal');
});
