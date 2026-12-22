/*
 * Canlandırmalı arayüz yolu: hareket azaltma kapalıyken taş düşmesi, bomba patlaması, döndürme ve çekme
 * zamanlayıcılarla oynar. Bilgisayar, canlandırma bitmeden oynamaz; sonuç paneli canlandırmadan sonra açılır.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { bootGame, playOut, sleep } from './helpers/boot.js';

test('canlandırmalar hatasız biter, sıralar karışmaz', { timeout: 120000 }, async () => {
  const { errors, restore, $ } = await bootGame({ reduced: false });
  // Sabit süre beklemek yerine duruma bak: bilgisayarın düşünme süresi rastgele
  const until = async (ok, what, ms = 8000) => { for (const end = Date.now() + ms; !ok();) { assert.ok(Date.now() < end, 'beklenirken süre doldu: ' + what); await sleep(20); } };
  const ready = (what) => until(() => $('board').classList.contains('interactive'), what);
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
    await ready('bilgisayarın hamlesi');
    // Kolay bilgisayar ilk hamlede taş bırakabilir (2 taş) ya da bombasını kullanabilir (1 ya da 0 taş)
    const n = $('board').querySelector('.pieces').querySelectorAll('.piece').length;
    assert.ok(n <= 2, 'kilitliyken yapılan tıklama yok sayıldı, bilgisayar oynadı');
    $('sp-bomb').click();
    cols()[3].click();
    await until(() => $('board').querySelector('.piece.p-b'), 'bomba düşüyor');
    await ready('bomba ve bilgisayarın hamlesi');
    assert.ok($('board').querySelector('.pieces').querySelectorAll('.piece.p-b').length === 0, 'bomba patladı');
    assert.ok(await playOut($, { settle: 250, max: 120 }), 'oyun bitti');
    await until(() => !$('result').hidden, 'sonuç paneli');
    assert.equal($('result').hidden, false, 'sonuç paneli canlandırmadan sonra açıldı');

    // dönen tahta, aynı cihaz
    $('btn-result-menu').click();
    $('modes').querySelector('[data-v="spin"]').click();
    $('opp').querySelector('[data-v="local"]').click();
    $('btn-start').click();
    cols()[0].click(); await ready('taş düştü');
    cols()[0].click(); await ready('taş düştü');
    $('sp-rotr').click();
    assert.ok($('board').classList.contains('turn-r'), 'tahta dönüyor');
    await ready('dönme bitti');
    assert.equal($('board').classList.contains('turn-r'), false);
    assert.equal($('board').querySelector('.pieces').querySelectorAll('.piece').length, 2);

    // alttan çekme
    $('btn-menu').click();
    $('modes').querySelector('[data-v="pull"]').click();
    $('btn-start').click();
    cols()[2].click(); await ready('taş düştü');
    cols()[2].click(); await ready('taş düştü');
    $('sp-pull').click(); cols()[2].click();
    assert.ok($('board').querySelector('.piece.pulled'), 'çekilen taş canlanıyor');
    await ready('çekme bitti');
    assert.equal($('board').querySelector('.pieces').querySelectorAll('.piece').length, 1);
  } finally { restore(); }
  assert.deepEqual(errors.map(String), []);
});
