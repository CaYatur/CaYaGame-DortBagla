/*
 * Arayüz duman testi (tarayıcısız): oyunu küçük bir DOM'da açar, menüden oyun başlatır, bilgisayara ve
 * aynı cihazda oynar, özel hamleleri (bomba, döndürme, çekme), klavyeyi, tekrar izlemeyi ve panelleri dener.
 * Hareket azaltma açık: canlandırmalar atlanır. Canlandırmalı yol ui-anim.test.js'de.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEvent } from './helpers/mini-dom.js';
import { bootGame, playOut, sleep } from './helpers/boot.js';

test('menü, bilgisayara karşı oyun, özel hamleler, klavye, tekrar ve paneller hatasız çalışır', { timeout: 90000 }, async () => {
  const { doc, store, errors, restore, $ } = await bootGame({ reduced: true });
  try {
    assert.equal($('app').hidden, false, 'uygulama açıldı');
    assert.equal($('btn-start').textContent, 'Oyna', 'Türkçe metinler yüklendi');
    assert.equal($('modes').children.length, 5);
    assert.equal(doc.title, 'Dört Bağla · CaYaGame');

    // kip, boyut ve rakip seçimi
    $('modes').querySelector('[data-v="bomb"]').click();
    assert.match($('mode-rules').textContent, /2 bombası/);
    $('size').querySelector('[data-v="small"]').click();
    assert.match($('size').querySelector('[data-v="small"]').textContent, /6×5/);
    assert.match($('mode-rules').textContent, /1 bombası/);
    $('opp').querySelector('[data-v="ai"]').click();
    $('level').querySelector('[data-v="easy"]').click();
    $('btn-start').click();
    assert.equal($('screen-game').hidden, false, 'oyun ekranı açıldı');
    assert.equal($('board').querySelectorAll('.col').length, 6);
    assert.equal($('status').textContent, 'Sıra sende');
    assert.equal($('specials').hidden, false, 'bomba düğmesi görünür');
    assert.equal($('sp-rotl').hidden, true);

    // bomba hazırla ve bırak
    $('sp-bomb').click();
    assert.equal($('sp-bomb').getAttribute('aria-pressed'), 'true');
    assert.match($('substatus').textContent, /Bomba hazır/);
    $('board').querySelectorAll('.col')[2].click();
    await sleep(50);
    assert.equal($('sp-bomb').getAttribute('aria-pressed'), 'false');
    assert.match($('sp-bomb-n').textContent, /0 hak/);

    // oyunu bitir
    assert.ok(await playOut($), 'oyun bitti');
    await sleep(400);
    assert.equal($('result').hidden, false, 'sonuç paneli');
    assert.ok($('result-title').textContent.length > 0);

    // tekrar izleme
    $('btn-watch').click();
    assert.equal($('replay-bar').hidden, false);
    $('rp-next').click(); $('rp-last').click(); $('rp-first').click();
    assert.match($('rp-step').textContent, /Hamle 0\//);
    $('btn-menu').click(); // tekrardan sonuca dön
    $('btn-result-menu').click();

    // aynı cihazda dönen tahta
    $('modes').querySelector('[data-v="spin"]').click();
    $('size').querySelector('[data-v="normal"]').click();
    $('opp').querySelector('[data-v="local"]').click();
    $('btn-start').click();
    assert.equal($('board').querySelectorAll('.col').length, 7);
    assert.equal($('status').textContent, 'Sıra Kırmızı oyuncuda');
    $('board').querySelectorAll('.col')[0].click();
    $('board').querySelectorAll('.col')[0].click();
    assert.equal($('status').textContent, 'Sıra Kırmızı oyuncuda');
    $('sp-rotr').click();
    assert.equal($('status').textContent, 'Sıra Sarı oyuncuda');
    assert.match($('sp-rotl').querySelector('.sp-spins').textContent, /2 hak/, 'Sarı\'nın iki hakkı var');
    $('btn-undo').click();
    assert.equal($('status').textContent, 'Sıra Kırmızı oyuncuda');
    $('btn-hint').click();
    const hinted = $('board').querySelectorAll('.hint-col').length + doc.querySelectorAll('.sp-btn.hint').length;
    assert.equal(hinted, 1, 'ipucu gösterildi');

    // klavye: rakamla oyna, ok ve Enter ile oyna, Q ile döndür
    doc.dispatch(makeEvent('keydown', { key: '4', target: doc.body }));
    assert.equal($('status').textContent, 'Sıra Sarı oyuncuda');
    const col = $('board').querySelectorAll('.col')[3];
    col.focus();
    col.dispatchEvent(makeEvent('keydown', { key: 'ArrowRight' }));
    col.dispatchEvent(makeEvent('keydown', { key: 'Enter' }));
    assert.equal($('status').textContent, 'Sıra Kırmızı oyuncuda');
    doc.dispatch(makeEvent('keydown', { key: 'q', target: doc.body }));
    assert.equal($('status').textContent, 'Sıra Sarı oyuncuda');

    // aynı cihazda alttan çekme
    $('btn-menu').click();
    $('modes').querySelector('[data-v="pull"]').click();
    $('btn-start').click();
    const cols = () => $('board').querySelectorAll('.col');
    cols()[3].click(); cols()[3].click(); // R alt, Y üstünde
    assert.equal($('sp-pull').disabled, false);
    $('sp-pull').click();
    assert.match($('substatus').textContent, /Çekmek/);
    assert.equal($('board').querySelectorAll('.col.legal').length, 1, 'yalnız kendi alt taşının sütunu');
    cols()[3].click();
    assert.equal($('status').textContent, 'Sıra Sarı oyuncuda');
    assert.equal($('board').querySelector('.pieces').querySelectorAll('.piece').length, 1, 'çekilen taş gitti, üstteki aşağı kaydı');

    // tehdit uyarısı ve şekil ayarı
    $('btn-settings').click();
    $('sheet-body').querySelector('[data-toggle="threats"]').click();
    $('sheet-body').querySelector('[data-toggle="shapes"]').click();
    assert.equal(doc.documentElement.classList.contains('shapes'), false);
    $('sheet-close').click();
    $('btn-menu').click();
    $('modes').querySelector('[data-v="classic"]').click();
    $('btn-start').click();
    for (const c of [0, 6, 1, 6, 2]) cols()[c].click();
    assert.equal($('board').querySelectorAll('.threat').length, 1, 'rakibin kazanacağı sütun uyarıldı');

    // paneller
    for (const k of ['howto', 'replays', 'leaderboard', 'achievements']) {
      doc.querySelector(`[data-sheet="${k}"]`).click(); await sleep(30);
      assert.equal($('sheet').hidden, false, k);
      assert.ok($('sheet-body').children.length > 0, k + ' içerik');
      $('sheet-close').click();
    }
    $('btn-settings').click();
    $('sheet-body').querySelector('[data-theme-pick="wood"]').click();
    assert.equal(doc.documentElement.dataset.theme, 'wood');
    $('sheet-body').querySelector('[data-toggle="sound"]').click();
    $('sheet-close').click();

    // dil değişimi
    $('lang').value = 'en';
    $('lang').dispatchEvent(makeEvent('change'));
    await sleep(100);
    assert.equal($('status').textContent, 'Yellow to play');
    $('btn-menu').click();
    assert.equal($('btn-start').textContent, 'Play');
    assert.equal(doc.title, 'Four in a Row · CaYaGame');

    // kayıt: profil ve tekrarlar saklandı
    await sleep(400);
    const saved = JSON.parse(store.get('dortbagla:offline'));
    assert.ok(saved['save:profile'] && saved['save:profile'].stats.played >= 1, 'profil kaydı');
    assert.equal(saved['save:profile'].settings.theme, 'wood');
    assert.ok(Array.isArray(saved['save:replays']) && saved['save:replays'].length >= 1, 'tekrar kaydı');
  } finally { restore(); }
  assert.deepEqual(errors.map(String), []);
});
