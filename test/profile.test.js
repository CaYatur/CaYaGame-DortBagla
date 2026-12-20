import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyProfile, mergeProfile, recordResult, ACHIEVEMENTS, pushReplay } from '../game/js/profile.js';
import { createGame, applyMove, ROT_L } from '../game/js/engine/rules.js';

const play = (g, moves) => moves.reduce((acc, m) => applyMove(acc, m), g);

test('boş ve bozuk kayıtlar', () => {
  const p = mergeProfile({ stats: { wins: 3, byVariant: { five: { w: 2 } } }, settings: { variant: 'nope', size: 'huge', theme: 'neon', shapes: 'x' }, rating: 1200 });
  assert.equal(p.stats.wins, 3); assert.equal(p.stats.byVariant.five.w, 2);
  assert.equal(p.settings.variant, 'classic'); assert.equal(p.settings.size, 'normal');
  assert.equal(p.settings.theme, 'neon'); assert.equal(p.settings.shapes, true);
  assert.equal(p.rating, 1200);
  assert.deepEqual(mergeProfile(null), emptyProfile());
});

test('galibiyet, puan ve başarımlar', () => {
  const p = emptyProfile();
  const g = play(createGame('classic'), [0, 6, 1, 6, 2, 6, 3]);
  const r = recordResult(p, { variant: 'classic', size: 'normal', outcome: 'win', kind: 'ai', level: 'expert', assisted: false, game: g, myMark: 'R' });
  assert.ok(r.counted); assert.ok(r.ratingChange > 0);
  assert.deepEqual(r.achievements.sort(), ['expert-win', 'first-win', 'flawless'].sort());
  const local = recordResult(p, { variant: 'classic', outcome: 'win', kind: 'local' });
  assert.equal(local.counted, false);
  const assisted = recordResult(p, { variant: 'five', size: 'large', outcome: 'win', kind: 'ai', level: 'easy', assisted: true, game: null });
  assert.equal(assisted.ratingChange, 0);
  assert.ok(assisted.achievements.includes('five-win') && assisted.achievements.includes('large-win'));
});

test('özel hamleyle biten oyun başarımı', () => {
  const p = emptyProfile();
  let g = createGame('spin');
  g = { ...g, moves: [3, ROT_L], result: { winner: 'R', lines: [] } };
  const r = recordResult(p, { variant: 'spin', size: 'normal', outcome: 'win', kind: 'online', game: g, myMark: 'R', oppRating: 1100 });
  assert.ok(r.achievements.includes('spin-win') && r.achievements.includes('online-win'));
});

test('seri, tüm kipler ve sayaçlar', () => {
  const p = emptyProfile();
  for (const v of ['classic', 'five', 'bomb', 'spin', 'pull']) recordResult(p, { variant: v, outcome: 'win', kind: 'ai', level: 'normal' });
  assert.ok(p.unlocked['all-modes']); assert.ok(p.unlocked['streak-5']);
  recordResult(p, { variant: 'classic', outcome: 'loss', kind: 'ai', level: 'normal' });
  assert.equal(p.stats.streak, 0); assert.equal(p.stats.bestStreak, 5);
  assert.equal(ACHIEVEMENTS.length, 15);
});

test('tekrar listesi en çok 12', () => {
  let l = [];
  for (let i = 0; i < 20; i++) l = pushReplay(l, { id: 'r' + i });
  assert.equal(l.length, 12); assert.equal(l[0].id, 'r19');
});
