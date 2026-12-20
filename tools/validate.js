#!/usr/bin/env node
/*
 * cayagame.json denetimi.
 * 1) game.cayadev.com'un kendi denetleyicisi (GameCaYaDev-System/src/games/manifest.js) bulunursa onunla,
 *    içe aktarmadaki gibi dosya varlığı denetimiyle.
 *    Yol: GAMECAYADEV_DIR ortam değişkeni ya da bu deponun yanındaki GameCaYaDev-System klonu.
 * 2) Her durumda oyunun kendi denetimleri: dil dosyaları eşit mi, başarım ve skor tablosu kimlikleri kodla aynı mı.
 * Kullanım: node tools/validate.js   (hata varsa çıkış kodu 1)
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function findSystem() {
  const dirs = [process.env.GAMECAYADEV_DIR, ...['GameCaYaDev-System', 'gamecayadev-system'].map((d) => path.join(ROOT, '..', d))].filter(Boolean);
  return dirs.find((d) => fs.existsSync(path.join(d, 'src', 'games', 'manifest.js'))) || null;
}

const flatten = (o, p = '', out = {}) => { for (const [k, v] of Object.entries(o)) { const key = p ? p + '.' + k : k; if (v && typeof v === 'object') flatten(v, key, out); else out[key] = v; } return out; };

export async function validateAll() {
  const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'cayagame.json'), 'utf8'));
  const errors = []; const warnings = []; let usedSystem = null;
  const root = path.join(ROOT, raw.root || '.');
  const hasFile = (p) => fs.existsSync(path.join(ROOT, p));

  const sys = findSystem();
  if (sys) {
    const require = createRequire(path.join(sys, 'package.json'));
    const { validate } = require(path.join(sys, 'src', 'games', 'manifest.js'));
    const r = validate(raw, { hasFile, readText: (p) => (hasFile(p) ? fs.readFileSync(path.join(ROOT, p), 'utf8') : null) });
    errors.push(...r.errors.map((e) => `[site] ${e.field}: ${e.msg}`));
    warnings.push(...r.warnings.map((w) => `[site] ${w.field}: ${w.msg}`));
    usedSystem = sys;
  }

  // oyunun kendi denetimleri
  const langs = raw.languages.supported;
  const msgs = {};
  for (const l of langs) {
    const f = path.join(root, raw.languages.files.replace('{lang}', l));
    if (!fs.existsSync(f)) { errors.push(`dil dosyası yok: ${l}`); continue; }
    msgs[l] = flatten(JSON.parse(fs.readFileSync(f, 'utf8')));
  }
  const base = Object.keys(msgs[raw.languages.default] || {});
  for (const l of langs) {
    const missing = base.filter((k) => !(k in (msgs[l] || {})));
    if (missing.length) errors.push(`${l} dilinde eksik anahtarlar: ${missing.slice(0, 10).join(', ')}`);
  }
  const { ACHIEVEMENTS } = await import(pathToFileURL(path.join(root, 'js', 'profile.js')).href);
  const { VARIANT_IDS } = await import(pathToFileURL(path.join(root, 'js', 'engine', 'rules.js')).href);
  const achIds = raw.achievements.map((a) => a.id);
  if (achIds.join() !== ACHIEVEMENTS.join()) errors.push('başarım kimlikleri kodla (profile.js) aynı değil');
  for (const a of raw.achievements) {
    if (a.icon && !fs.existsSync(path.join(root, a.icon))) errors.push(`başarım simgesi yok: ${a.icon}`);
    for (const l of langs) if (!msgs[l] || !msgs[l][`ach.${a.id}.name`]) errors.push(`${l}: ach.${a.id}.name çevirisi yok`);
  }
  const modeIds = (raw.multiplayer.modes || []).map((m) => m.id);
  if (modeIds.join() !== VARIANT_IDS.join()) errors.push('multiplayer.modes kural motorundaki kiplerle aynı değil');
  const main = fs.readFileSync(path.join(root, 'js', 'main.js'), 'utf8');
  for (const b of raw.leaderboards) if (!main.includes(`'${b.id}'`)) errors.push(`skor tablosu kodda kullanılmıyor: ${b.id}`);
  for (const f of ['index.html', raw.media.icon, raw.media.cover, raw.identity.defaultAvatar]) if (!fs.existsSync(path.join(root, f))) errors.push(`dosya yok: ${f}`);
  for (const [l, f] of Object.entries(raw.descriptionFiles || {})) if (!fs.existsSync(path.join(ROOT, f))) errors.push(`açıklama dosyası yok (${l}): ${f}`);
  return { errors, warnings, usedSystem };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const r = await validateAll();
  console.log(r.usedSystem ? `game.cayadev.com denetleyicisi: ${r.usedSystem}` : 'game.cayadev.com denetleyicisi bulunamadı (GAMECAYADEV_DIR); yalnız oyunun kendi denetimleri çalıştı.');
  r.warnings.forEach((w) => console.log('uyarı:', w));
  r.errors.forEach((e) => console.log('HATA:', e));
  console.log(r.errors.length ? `${r.errors.length} hata` : 'cayagame.json geçerli.');
  process.exit(r.errors.length ? 1 : 0);
}
