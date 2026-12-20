/*
 * Gerçek CaYaGame SDK ile çevrim içi deneme: SDK'nın tek başına kipi iki "sekme" arasında
 * BroadcastChannel ile oda kurar. İki SDK örneği ayrı vm bağlamlarında çalışır.
 * SDK dosyası: CAYAGAME_SDK ortam değişkeni ya da yandaki GameCaYaDev-System klonu. Yoksa test atlanır.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { OnlineMatch } from '../game/js/net.js';
import { bomb } from '../game/js/engine/rules.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const candidates = [process.env.CAYAGAME_SDK, ...['GameCaYaDev-System', 'gamecayadev-system'].map((d) => path.join(here, '..', '..', d, 'public', 'sdk', 'v1', 'cayagame.js'))].filter(Boolean);
const SDK = candidates.find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function sdkInstance(code) {
  const sandbox = {
    module: { exports: {} }, console, setTimeout, clearTimeout, setInterval, clearInterval, Promise, Intl, URLSearchParams,
    BroadcastChannel, fetch, navigator: { languages: ['tr'], language: 'tr' }, Date, Math, JSON, Object, Array, String, Number, Error,
  };
  vm.runInNewContext(code, sandbox, { filename: 'cayagame.js' });
  return sandbox.module.exports;
}

test('iki oyuncu odada bomba kipinde tam bir el oynar (gerçek SDK, tek başına kip)', { skip: !SDK && 'SDK dosyası bulunamadı (CAYAGAME_SDK)', timeout: 20000 }, async (t) => {
  const code = fs.readFileSync(SDK, 'utf8');
  const A = sdkInstance(code); const B = sdkInstance(code);
  t.after(async () => { await A.rooms.leave().catch(() => {}); await B.rooms.leave().catch(() => {}); });
  const opts = { languages: { default: 'tr', supported: ['tr'] }, manifest: false };
  await A.init(opts); await B.init(opts);
  const ma = new OnlineMatch(A, { variant: 'bomb', size: 'normal', rating: 1100 });
  const mb = new OnlineMatch(B, { variant: 'bomb', size: 'normal', rating: 900 });
  await A.rooms.create({ mode: 'bomb' }); ma.start();
  await sleep(30);
  await B.rooms.join('LOCAL'); mb.start();
  await sleep(1300);
  assert.equal(A.rooms.isHost, true); assert.equal(B.rooms.isHost, false);
  const m0 = ma.match;
  assert.ok(m0 && m0.g, 'host eli başlattı');
  assert.equal(m0.g.v, 'bomb');
  assert.equal(mb.match && mb.match.round, m0.round, 'misafir aynı durumu görüyor');
  const rm = m0.r === A.rooms.me ? ma : mb; const ym = rm === ma ? mb : ma;
  // Y bir bomba kullanır, R alt satırda dörtlü kurar
  const seq = [[rm, 0], [ym, bomb(6)], [rm, 1], [ym, 6], [rm, 2], [ym, 6], [rm, 3]];
  for (const [who, mv] of seq) { assert.ok(who.move(mv) !== false); await sleep(70); }
  const fin = ma.match;
  assert.equal(fin.g.bombs.Y, 1, 'bomba hakkı düştü');
  assert.equal(fin.g.result.winner, 'R');
  assert.equal(mb.match.g.result.winner, 'R');
  assert.equal(fin.series[m0.r], 1);
  assert.equal(ma.ratingOf(B.rooms.me), 900);
  ym.move(5); await sleep(60);
  assert.equal(ma.match.g.moves.length, fin.g.moves.length, 'biten elde hamle yok');
  ma.rematch(); await sleep(60); mb.rematch(); await sleep(150);
  assert.equal(ma.match.round, m0.round + 1);
  assert.equal(ma.match.r, m0.y, 'renkler yer değiştirdi');
  // host kipi ve boyutu değiştirir (el başlamadan)
  const round = ma.match.round; const red = ma.match.r;
  assert.equal(ma.setVariant('spin', 'small'), true, 'hamle yapılmadan kip değişir');
  await sleep(120);
  assert.equal(mb.match.g.v, 'spin'); assert.equal(mb.match.g.cols, 6);
  assert.equal(mb.match.round, round, 'aynı el yeniden kuruldu'); assert.equal(mb.match.r, red);
  const who = ma.match.r === A.rooms.me ? ma : mb;
  who.move(2); await sleep(100);
  assert.equal(ma.setVariant('classic', 'normal'), false, 'el başladıktan sonra değişmez');
  assert.equal(mb.match.g.moves.length, 1);
  ma.dispose(); mb.dispose();
});
