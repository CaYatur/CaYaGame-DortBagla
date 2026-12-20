import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAll, findSystem } from '../tools/validate.js';

test('cayagame.json geçerli (game.cayadev.com denetleyicisi ve oyunun kendi denetimleri)', async () => {
  const r = await validateAll();
  if (!findSystem()) console.log('not: game.cayadev.com denetleyicisi bulunamadı, yalnız yerel denetimler çalıştı');
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
});
