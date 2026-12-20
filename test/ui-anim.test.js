/*
 * Canlandırmalı arayüz yolu: hareket azaltma kapalıyken taş düşmesi, bomba patlaması, döndürme ve çekme
 * zamanlayıcılarla oynar. Bilgisayar, canlandırma bitmeden oynamaz; sonuç paneli canlandırmadan sonra açılır.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { bootGame, playOut, sleep } from './helpers/boot.js';

test('canlandırmalar hatasız biter, sıralar karışmaz', { timeout: 120000 }, async () => {
  const { errors, restore, $ } = await bootGame({ reduced: false });
  try {
    const cols = () => $('board').querySelectorAll('.col');
    // bomba kipinde bilgisayara karşı
    $('modes').querySelector('[data-v="bomb"]').click();
    $('opp').querySelector('[data-v="ai"]').click();
    $('level').querySelector('[data-v="easy"]').click();
    $('btn-start').click();
    cols()[3].click();
    assert.ok($('board').querySelector('.piece.drop'), 'düşen taş');
    assert.equal($('board').classList.contains('interactive'), false, 'canlandırma sürerken tahta kilitli');
    cols()[4].click(); // yok sayılır
    await sleep(1500);
    assert.equal($('board').querySelector('.pieces').querySelectorAll('.piece').length, 2, 'bilgisayar canlandırmadan sonra oynadı');
    $('sp-bomb').click();
    cols()[3].click();
    await sleep(300);
    assert.ok($('board').querySelector('.piece.p-b'), 'bomba düşüyor');
    await sleep(1200);
    assert.ok($('board').querySelector('.pieces').querySelectorAll('.piece.p-b').length === 0, 'bomba patladı');
    assert.ok(await playOut($, { settle: 250, max: 120 }), 'oyun bitti');
    await sleep(1600);
    assert.equal($('result').hidden, false, 'sonuç paneli canlandırmadan sonra açıldı');

    // dönen tahta, aynı cihaz
    $('btn-result-menu').click();
    $('modes').querySelector('[data-v="spin"]').click();
    $('opp').querySelector('[data-v="local"]').click();
    $('btn-start').click();
    cols()[0].click(); await sleep(700);
    cols()[0].click(); await sleep(700);
    $('sp-rotr').click();
    assert.ok($('board').classList.contains('turn-r'), 'tahta dönüyor');
    await sleep(1400);
    assert.equal($('board').classList.contains('turn-r'), false);
    assert.equal($('board').querySelector('.pieces').querySelectorAll('.piece').length, 2);

    // alttan çekme
    $('btn-menu').click();
    $('modes').querySelector('[data-v="pull"]').click();
    $('btn-start').click();
    cols()[2].click(); await sleep(700);
    cols()[2].click(); await sleep(700);
    $('sp-pull').click(); cols()[2].click();
    assert.ok($('board').querySelector('.piece.pulled'), 'çekilen taş canlanıyor');
    await sleep(900);
    assert.equal($('board').querySelector('.pieces').querySelectorAll('.piece').length, 1);
  } finally { restore(); }
  assert.deepEqual(errors.map(String), []);
});
