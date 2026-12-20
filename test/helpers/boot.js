/* Arayüz testleri için ortak kurulum: küçük DOM, sahte tarayıcı nesneleri, oyunu açma. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createDocument } from './mini-dom.js';

export const GAME = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'game');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function bootGame({ reduced = true } = {}) {
  const errors = [];
  const doc = createDocument(fs.readFileSync(path.join(GAME, 'index.html'), 'utf8'));
  const store = new Map();
  const win = {
    DORTBAGLA_SDK: 'offline', document: doc, location: { search: '' },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    matchMedia: () => ({ matches: reduced }), devicePixelRatio: 1, addEventListener() {}, scrollTo() {},
    requestAnimationFrame: (f) => setTimeout(() => f(Date.now()), 16),
  };
  Object.assign(globalThis, {
    window: win, document: doc, localStorage: win.localStorage, matchMedia: win.matchMedia,
    requestAnimationFrame: win.requestAnimationFrame, getComputedStyle: () => ({ getPropertyValue: () => '#ff0000' }),
  });
  Object.defineProperty(globalThis, 'navigator', { value: { languages: ['tr-TR'], language: 'tr-TR', vibrate: () => true }, configurable: true });
  globalThis.location = win.location;
  globalThis.fetch = async (url) => { const f = path.join(GAME, String(url)); return fs.existsSync(f) ? { ok: true, json: async () => JSON.parse(fs.readFileSync(f, 'utf8')) } : { ok: false, json: async () => ({}) }; };
  const onErr = (e) => errors.push(e);
  process.on('unhandledRejection', onErr);
  const origError = console.error; console.error = (...a) => { errors.push(a.join(' ')); };
  await import(pathToFileURL(path.join(GAME, 'js', 'main.js')).href);
  for (let i = 0; i < 100 && doc.getElementById('app').hidden; i++) await sleep(20);
  const restore = () => { process.off('unhandledRejection', onErr); console.error = origError; };
  return { doc, store, errors, restore, $: (id) => doc.getElementById(id) };
}

/** Bilgisayar oyun bitene kadar oynanabilir ilk sütunu tıklar. */
export async function playOut($, { pick = (cols) => cols[Math.floor(cols.length / 2)], max = 80, settle = 60 } = {}) {
  for (let k = 0; k < max; k++) {
    if ($('board').classList.contains('done')) return true;
    const legal = $('board').querySelectorAll('.col.legal');
    if (!legal.length) { await sleep(settle); continue; }
    pick(legal).click();
    await sleep(settle);
  }
  return $('board').classList.contains('done');
}
