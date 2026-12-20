import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyMove, legalMoves, VARIANT_IDS, SIZE_IDS, bomb } from '../game/js/engine/rules.js';
import { chooseMove, analyse, ratingDelta, LEVELS, _internal } from '../game/js/engine/ai.js';

const play = (g, moves) => moves.reduce((acc, m) => applyMove(acc, m), g);
const seeded = (s) => () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);

test('arama motorunun hamleleri kural motoruyla aynı sonucu verir (her kip, her boyut)', () => {
  const rnd = seeded(7);
  let checked = 0;
  for (const v of VARIANT_IDS) for (const size of SIZE_IDS) {
    for (let k = 0; k < 6; k++) {
      let g = createGame(v, size);
      while (!g.result) {
        const s = _internal.fromGame(g);
        const order = [...Array(g.cols).keys()];
        assert.deepEqual(_internal.genMoves(s, order).sort((a, b) => a - b), legalMoves(g).sort((a, b) => a - b), 'yasal hamleler aynı');
        const ms = legalMoves(g);
        const mv = ms[Math.floor(rnd() * ms.length)];
        const before = s.b.slice();
        const { undo, outcome } = _internal.make(s, mv);
        const n = applyMove(g, mv);
        const enc = n.board.map((m) => (m === 'R' ? 1 : m === 'Y' ? 2 : 0));
        assert.deepEqual([...s.b], enc, `${v}/${size} tahta aynı (hamle ${mv})`);
        const me = g.turn;
        const expect = !n.result ? 0 : n.result.winner === 'draw' ? (n.result.full ? 0 : 2) : n.result.winner === me ? 1 : -1;
        assert.equal(outcome, expect, `${v}/${size} sonuç aynı (hamle ${mv})`);
        _internal.unmake(s, undo);
        assert.deepEqual([...s.b], [...before], 'geri alma tahtayı eski haline getirir');
        g = n; checked++;
      }
    }
  }
  assert.ok(checked > 500);
});

test('hemen kazanan hamleyi bulur, rakibin kazanmasını engeller', () => {
  const g = play(createGame('classic'), [0, 6, 1, 6, 2]); // Y sırada; R 3'te kazanır
  for (const lv of ['normal', 'hard', 'expert']) assert.equal(chooseMove(g, lv, { rng: seeded(1) }), 3, lv + ' savunur');
  const w = play(createGame('classic'), [0, 6, 1, 6, 2, 5]); // R sırada, 3'te kazanır
  for (const lv of LEVELS.slice(1)) assert.equal(chooseMove(w, lv, { rng: seeded(2) }), 3, lv + ' kazanır');
});

test('iki tehdit (çatal) kurmayı görür', () => {
  // R: alt satırda 2 ve 3; 1 ya da 4'e oynarsa iki ucu açık üçlü olur
  const g = play(createGame('classic'), [2, 2, 3, 3]);
  const a = analyse(g, { depth: 7, ms: 3000 });
  assert.ok([1, 4].includes(a.move), 'açık üçlü kurar: ' + a.move);
  assert.equal(a.forcedWin, true);
});

test('bomba kipinde bombayla kazanmayı görür', () => {
  // alt satır R R R Y; Y'nin üstünde bir Y ve bir R. Bomba 4. sütunun dibine düşer, iki Y'yi siler,
  // R aşağı kayar ve alt satırda dört R olur. Taş bırakarak kazanmak mümkün değil.
  let g = createGame('bomb');
  const B = g.board.slice();
  [0, 1, 2].forEach((c) => { B[5 * 7 + c] = 'R'; });
  B[5 * 7 + 3] = 'Y'; B[4 * 7 + 3] = 'Y'; B[3 * 7 + 3] = 'R'; B[5 * 7 + 6] = 'Y'; B[4 * 7 + 6] = 'Y';
  g = { ...g, board: B, turn: 'R' };
  for (let c = 0; c < 7; c++) { const n = applyMove(g, c); assert.ok(!n.result, 'taşla kazanılmaz: ' + c); }
  const mv = chooseMove(g, 'hard', { ms: 800 });
  assert.equal(mv, bomb(4));
  const n = applyMove(g, mv);
  assert.equal(n.result.winner, 'R');
});

test('usta, kolayı her kipte yener (sabit tohum)', { timeout: 120000 }, () => {
  for (const v of VARIANT_IDS) {
    let g = createGame(v, 'small');
    const rnd = seeded(v.length * 31);
    while (!g.result) {
      const lv = g.turn === 'R' ? 'expert' : 'easy';
      const mv = chooseMove(g, lv, { rng: rnd, ms: lv === 'expert' ? 250 : 40 });
      const n = applyMove(g, mv); assert.ok(n, v + ' geçerli hamle'); g = n;
    }
    assert.equal(g.result.winner, 'R', v + ': usta kazanır');
  }
});

test('süre sınırına uyar', () => {
  const g = createGame('five', 'large');
  const t0 = Date.now();
  chooseMove(g, 'expert', { ms: 300 });
  assert.ok(Date.now() - t0 < 1500, 'süre: ' + (Date.now() - t0));
});

test('puan değişimi', () => {
  assert.equal(ratingDelta(1000, 1000, 1), 12);
  assert.equal(ratingDelta(1000, 1000, 0), -12);
  assert.ok(ratingDelta(1000, 1500, 1) > ratingDelta(1000, 800, 1));
});
