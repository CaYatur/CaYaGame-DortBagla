import test from 'node:test';
import assert from 'node:assert/strict';
import { newRound, reduce, onLeave, hostSync, seated, slim } from '../game/js/net.js';

const P = (id, extra = {}) => ({ id, name: id.toUpperCase(), ...extra });

test('ilk el: iki oyuncu oturur, kırmızı önce oynar', () => {
  const m = newRound(null, [P('a'), P('b')], 'bomb', 'large');
  assert.equal(m.r, 'a'); assert.equal(m.y, 'b');
  assert.equal(m.g.v, 'bomb'); assert.equal(m.g.size, 'large'); assert.equal(m.g.cols, 9);
  assert.equal(m.g.turn, 'R');
  const w = newRound(null, [P('a')], 'classic');
  assert.equal(w.waiting, true); assert.equal(w.r, 'a');
});

test('hamle denetimi: sıra, el numarası, geçersiz hamle', () => {
  const players = [P('a'), P('b')];
  let m = newRound(null, players, 'classic', 'normal');
  assert.equal(reduce(m, { t: 'move', mv: 3 }, 'b', players), null, 'sırası olmayan');
  assert.equal(reduce(m, { t: 'move', mv: 3 }, 'z', players), null, 'oturmayan');
  assert.equal(reduce(m, { t: 'move', mv: 3, round: 9 }, 'a', players), null, 'eski el');
  assert.equal(reduce(m, { t: 'move', mv: 99 }, 'a', players), null, 'geçersiz hamle');
  m = reduce(m, { t: 'move', mv: 3, round: 1 }, 'a', players);
  assert.equal(m.g.moves.length, 1);
  assert.equal(m.g.anim, null, 'ağ durumu canlandırma taşımaz');
  for (const [mv, who] of [[4, 'b'], [3, 'a'], [4, 'b'], [3, 'a'], [4, 'b'], [3, 'a']]) m = reduce(m, { t: 'move', mv }, who, players);
  assert.equal(m.g.result.winner, 'R');
  assert.equal(m.series.a, 1);
});

test('rövanş: iki istek, renkler yer değiştirir', () => {
  const players = [P('a'), P('b')];
  let m = newRound(null, players, 'classic');
  m = reduce(m, { t: 'resign' }, 'b', players);
  assert.equal(m.g.result.winner, 'R'); assert.equal(m.g.result.resigned, 'Y');
  m = reduce(m, { t: 'rematch' }, 'a', players);
  assert.equal(m.round, 1);
  m = reduce(m, { t: 'rematch' }, 'b', players);
  assert.equal(m.round, 2); assert.equal(m.r, 'b'); assert.equal(m.y, 'a');
  assert.equal(m.series.a, 1);
});

test('ayrılan oyuncu, izleyici, host eşitlemesi', () => {
  const players = [P('a'), P('s', { spectator: true }), P('b')];
  assert.deepEqual(seated(players).map((p) => p.id), ['a', 'b']);
  let m = hostSync(null, players, 'spin', 'small');
  assert.equal(m.g.cols, 6);
  assert.equal(hostSync(m, players, 'spin', 'small'), null, 'değişiklik yok');
  const left = hostSync(m, [P('a')], 'spin', 'small');
  assert.equal(left.g.result.winner, 'R'); assert.equal(left.g.result.abandoned, 'Y');
  assert.equal(onLeave(m, 'zz'), null);
  const again = hostSync(left, [P('a'), P('c')], 'spin', 'small');
  assert.equal(again.y, 'c'); assert.equal(again.g.moves.length, 0);
  assert.equal(slim({ g: { anim: { x: 1 } } }).g.anim, null);
});
