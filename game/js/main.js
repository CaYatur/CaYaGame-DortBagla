/*
 * Dört Bağla · CaYaGame: ekranlar ve oyun akışı.
 * Bilgisayara karşı, aynı cihazda iki kişi ve çevrim içi (CaYaGame SDK odaları) oyun; tekrar izleme.
 */
import { loadSdk } from './sdk.js';
import { VARIANTS, VARIANT_IDS, SIZE_IDS, createGame, applyMove, isLegal, replay, other, sizeOf, ROT_L, ROT_R, decode } from './engine/rules.js';
import { chooseMove, LEVELS } from './engine/ai.js';
import { BoardView, discHtml } from './board.js';
import { OnlineMatch, EMOTES } from './net.js';
import { emptyProfile, mergeProfile, recordResult, ACHIEVEMENTS, pushReplay } from './profile.js';
import { sfx, configure as configureSound, unlock as unlockSound } from './sound.js';
import { confetti, buzz, reducedMotion } from './fx.js';
import { picto, STAR } from './pictos.js';
import { MenuScene } from './scene.js';

const DEFAULT_AVATAR = 'assets/avatar.png';
const LANGS = { default: 'tr', supported: ['tr', 'en'], files: 'locales/{lang}.json' };
const THEMES = ['night', 'neon', 'wood', 'sunset'];
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let G; let t;
let profile = emptyProfile();
let replays = [];
let online = null;
let board = null;
let session = null; // { kind: 'ai'|'local'|'online'|'replay', ... }
let aiTimer = null; let replayTimer = null; let resultTimer = null;
let usingKeyboard = false;
let scene = null; let screen = 'menu'; let setupKind = 'solo';

(async function boot() {
  G = await loadSdk();
  await G.init({ languages: LANGS, manifest: '../cayagame.json' });
  t = (k, v) => G.t(k, v);

  try { const s = await G.save.load('profile'); profile = mergeProfile(s && s.data); } catch (_) { profile = emptyProfile(); }
  try { const r = await G.save.load('replays'); replays = Array.isArray(r && r.data) ? r.data : []; } catch (_) { replays = []; }
  if (!LEVELS.includes(profile.settings.level)) profile.settings.level = 'normal';
  if (!THEMES.includes(profile.settings.theme)) profile.settings.theme = 'night';

  applyTheme(); configureSound({ on: profile.settings.sound, vol: profile.settings.volume });
  try { scene = new MenuScene($('scene')); } catch (_) { scene = null; } // canvas yoksa düz zemin kalır
  board = new BoardView($('board'), { onPlay: onColumn, colLabel, onFx });
  online = new OnlineMatch(G, {
    variant: profile.settings.variant, size: profile.settings.size, rating: profile.rating,
    onChange: () => { if (session && session.kind === 'online') renderOnline(); },
    onEmote: showEmote,
    onToast: (k, v) => toast(t(k, v)),
  });
  G.on('room', enterOnline);
  G.on('room-closed', () => { if (session && session.kind === 'online') { toast(t('room.closed')); showMenu(); } });
  G.on('kicked', () => { if (session && session.kind === 'online') { toast(t('room.closed')); showMenu(); } });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && session && session.kind === 'online' && G.rooms.inRoom) {
      session.pending = null;
      online.requestSync();
      renderOnline();
    }
  });
  G.on('lang', relabel);
  G.on('player', renderMe);
  G.on('player-join', (p) => { if (session && session.kind === 'online' && p.id !== G.rooms.me) toast(t('room.joined', { name: p.name || '?' })); });

  wireMenu(); wireGame(); wireSheet(); wireKeys();
  document.addEventListener('pointerdown', () => { usingKeyboard = false; unlockSound(); }, { capture: true });

  $('boot').hidden = true; $('app').hidden = false;
  relabel();
  if (G.rooms.inRoom) enterOnline(); else showMenu();
  G.ready();
})();

// ================================================================ kayıt
let saveTimer = null;
function saveProfile() { clearTimeout(saveTimer); saveTimer = setTimeout(() => G.save.store('profile', profile).catch(() => {}), 300); }
function setting(k, v) { profile.settings[k] = v; saveProfile(); }

// ================================================================ yardımcılar
function toast(text) {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = text;
  $('toasts').appendChild(el); setTimeout(() => el.remove(), 3300);
}
function applyTheme() {
  document.documentElement.dataset.theme = THEMES.includes(profile.settings.theme) ? profile.settings.theme : 'night';
  document.documentElement.classList.toggle('shapes', profile.settings.shapes !== false);
  if (scene) scene.theme();
}
function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
function variantName(v) { return t('variants.' + v + '.name'); }
function sizeLabel(v, size) { const s = sizeOf(v, size); return t('sizes.' + size) + ' ' + s.cols + '×' + s.rows; }
function markName(m) { return t('marks.' + m); }
function colLabel(c, free, armed) {
  if (armed === 'pull') return t('game.colPull', { c: c + 1 });
  return free ? t('game.col', { c: c + 1, n: free }) : t('game.colFull', { c: c + 1 });
}
function onFx(ev, d) {
  if (ev === 'land') sfx.land(d.depth, d.mark);
  else if (ev === 'bounce') sfx.bounce(d.mark);
  else if (ev === 'boom') { sfx.boom(); buzz([30, 20, 40]); }
  else if (ev === 'fuse') sfx.fuse();
  else if (ev === 'spin') sfx.spin();
  else if (ev === 'pull') sfx.pull();
  else if (ev === 'line') sfx.line();
}
function setRadio(group, value) { group.querySelectorAll('[role="radio"]').forEach((b) => { const on = b.dataset.v === value; b.setAttribute('aria-checked', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; }); }
function wireRadio(group, onPick) {
  group.addEventListener('click', (e) => { const b = e.target.closest('[role="radio"]'); if (b) { onPick(b.dataset.v); sfx.tap(); } });
  group.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const items = [...group.querySelectorAll('[role="radio"]')];
    const i = items.findIndex((b) => b.getAttribute('aria-checked') === 'true');
    const n = items[(i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? items.length - 1 : 1)) % items.length];
    e.preventDefault(); onPick(n.dataset.v); n.focus();
  });
}

// ================================================================ menü
function wireMenu() {
  const sel = $('lang');
  sel.addEventListener('change', () => G.i18n.set(sel.value));
  $('brand').addEventListener('click', () => showMenu());
  $('go-solo').addEventListener('click', () => openSetup('solo'));
  $('go-online').addEventListener('click', () => openSetup('online'));
  $('setup-back').addEventListener('click', () => showMenu());
  $('btn-sound').addEventListener('click', () => { setting('sound', !profile.settings.sound); configureSound({ on: profile.settings.sound }); renderSoundBtn(); sfx.tap(); });
  $('btn-settings').addEventListener('click', () => openSheet('settings'));

  const modes = $('modes');
  modes.innerHTML = VARIANT_IDS.map((v) => `<button type="button" role="radio" data-v="${v}"></button>`).join('');
  wireRadio(modes, (v) => { setting('variant', v); online.pref = v; renderMenu(); });
  wireRadio($('size'), (v) => { setting('size', v); online.prefSize = v; renderMenu(); });
  wireRadio($('opp'), (v) => { setting('opponent', v); renderMenu(); });
  wireRadio($('level'), (v) => { setting('level', v); renderMenu(); });
  wireRadio($('first'), (v) => { setting('first', v); renderMenu(); });

  $('btn-start').addEventListener('click', () => { startLocal(); });
  $('btn-quick').addEventListener('click', () => goOnline('quick'));
  $('btn-create').addEventListener('click', () => goOnline('create'));
  $('btn-lobby').addEventListener('click', () => goOnline('lobby'));
  $('join-form').addEventListener('submit', (e) => { e.preventDefault(); const code = $('join-code').value.trim().toUpperCase(); if (code) goOnline('join', code); });

  $('name-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await G.player.setName($('name-input').value); toast(t('player.saved')); renderMe(); } catch (_) { toast(t('player.badName')); sfx.bad(); }
  });
  $('sign-in').addEventListener('click', (e) => { e.preventDefault(); G.ui.signIn(); });
  document.querySelectorAll('[data-sheet]').forEach((b) => b.addEventListener('click', () => openSheet(b.dataset.sheet)));
}

function relabel() {
  if (G.i18n.apply) G.i18n.apply();
  document.title = t('title') + ' · CaYaGame';
  const sel = $('lang');
  sel.innerHTML = G.i18n.languages.map((l) => `<option value="${esc(l)}">${esc(G.i18n.name(l))}</option>`).join('');
  sel.value = G.i18n.lang;
  $('emotes').innerHTML = EMOTES.map((k) => `<button type="button" data-e="${k}">${esc(t('emotes.' + k))}</button>`).join('');
  renderSoundBtn(); renderMenu(); renderMe();
  if (session) renderGame();
  if (!$('sheet').hidden) openSheet(sheetKind);
}

function renderSoundBtn() {
  const b = $('btn-sound'); b.setAttribute('aria-pressed', profile.settings.sound ? 'true' : 'false');
  const label = t(profile.settings.sound ? 'soundOn' : 'soundOff'); b.setAttribute('aria-label', label); b.title = label;
}

function renderMe() {
  $('me-name').textContent = G.player.name || t('player.guest');
  $('me-avatar').src = G.player.avatarOr(DEFAULT_AVATAR);
  $('me-rating').textContent = t('player.points', { n: profile.rating });
  const s = profile.stats;
  $('me-record').textContent = t('player.record', { w: s.wins, l: s.losses, d: s.draws }) + (s.streak > 1 ? ' · ' + t('player.streak', { n: s.streak }) : '');
  const showForm = !G.player.signedIn;
  $('name-form').hidden = !showForm;
  if (showForm && document.activeElement !== $('name-input')) $('name-input').value = G.player.name || '';
  $('sign-in').hidden = G.player.signedIn || G.env !== 'hub';
}

function rulesText(v, size) {
  const def = VARIANTS[v];
  return t('variants.' + v + '.rules', { n: def.bombs ? def.bombs[size] : def.spins ? def.spins[size] : 0, need: def.need });
}

function renderMenu() {
  const st = profile.settings;
  setRadio($('modes'), st.variant);
  $('modes').querySelectorAll('[role="radio"]').forEach((b) => { b.textContent = variantName(b.dataset.v); });
  $('mode-rules').textContent = rulesText(st.variant, st.size);
  $('size').querySelectorAll('[data-v]').forEach((b) => { b.textContent = sizeLabel(st.variant, b.dataset.v); });
  setRadio($('size'), st.size);
  if (scene) scene.mode(st.variant, st.size);
  const isOnline = setupKind === 'online';
  $('setup-title').textContent = t(isOnline ? 'menu.playOnline' : 'menu.playNow');
  setRadio($('opp'), st.opponent); setRadio($('level'), st.level); setRadio($('first'), st.first);
  $('opp-block').hidden = isOnline;
  $('ai-opts').hidden = isOnline || st.opponent !== 'ai';
  $('online-opts').hidden = !isOnline;
  $('btn-start').hidden = isOnline;
  const canOnline = G.env !== 'offline';
  ['btn-quick', 'btn-create', 'btn-lobby'].forEach((id) => { $(id).disabled = !canOnline; });
  $('join-form').querySelectorAll('input,button').forEach((el) => { el.disabled = !canOnline; });
  $('online-hint').textContent = !canOnline ? t('menu.onlineOnSite') : G.env === 'hub' ? t('menu.onlineHint') : t('menu.onlineLocal');
  $('offline-note').hidden = G.env !== 'offline';
}

function openSetup(kind) {
  setupKind = kind;
  if (kind === 'solo' && profile.settings.opponent === 'online') setting('opponent', 'ai');
  showScreen('setup'); renderMenu();
  if (usingKeyboard) $(kind === 'online' ? 'btn-quick' : 'btn-start').focus();
}

function showScreen(name) {
  screen = name;
  $('screen-menu').hidden = name !== 'menu'; $('screen-setup').hidden = name !== 'setup'; $('screen-game').hidden = name !== 'game';
  $('app').dataset.screen = name;
  if (scene) scene.show(name !== 'game');
  if (typeof window.scrollTo === 'function') window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
}

function showMenu() {
  stopTimers();
  if (session && session.kind === 'online' && G.rooms.inRoom) G.rooms.leave().catch(() => {});
  session = null;
  $('result').hidden = true;
  showScreen('menu'); renderMenu(); renderMe();
}

function stopTimers() { clearTimeout(aiTimer); clearInterval(replayTimer); clearTimeout(resultTimer); aiTimer = null; replayTimer = null; }

// ================================================================ yerel oyun (bilgisayar / aynı cihaz)
function startLocal(keepSeries) {
  stopTimers();
  const st = profile.settings;
  const kind = st.opponent === 'local' ? 'local' : 'ai';
  const prev = keepSeries && session && session.kind === kind ? session : null;
  let myMark = 'R';
  if (kind === 'ai') myMark = st.first === 'ai' ? 'Y' : st.first === 'random' ? (Math.random() < 0.5 ? 'R' : 'Y') : 'R';
  // aynı cihazda: her elde başlayan renk değişir
  const first = kind === 'local' && prev ? other(prev.g.first) : 'R';
  session = {
    kind, variant: st.variant, size: st.size, level: st.level, myMark, aiMark: other(myMark),
    g: createGame(st.variant, st.size, first), history: [], assisted: false, recorded: false, hint: -1, armed: 'drop',
    series: prev ? prev.series : { me: 0, them: 0, draws: 0, R: 0, Y: 0 }, startedAt: Date.now(),
  };
  $('result').hidden = true;
  showScreen('game'); renderGame();
  if (usingKeyboard) board.focusBoard();
  maybeAi();
}

function maybeAi() {
  const s = session;
  if (!s || s.kind !== 'ai' || s.g.result || s.g.turn !== s.aiMark) return;
  renderGame();
  board.afterSettle(() => {
    if (session !== s) return;
    const delay = reducedMotion() ? 60 : 220 + Math.random() * 260;
    aiTimer = setTimeout(() => {
      if (session !== s || s.g.turn !== s.aiMark || s.g.result) return;
      const mv = chooseMove(s.g, s.level);
      commitLocal(mv, true);
    }, delay);
  });
}

function commitLocal(mv, byAi) {
  const s = session;
  const next = applyMove(s.g, mv);
  if (!next) { sfx.bad(); buzz(30); return; }
  s.history.push(s.g);
  s.g = next; s.hint = -1; s.armed = 'drop';
  if (!byAi) buzz();
  renderGame();
  if (next.result) board.afterSettle(() => { if (session === s) finishLocal(); });
  else maybeAi();
}

/** Tahtadaki sütuna basıldı: seçili hamle türüne göre taş, bomba ya da çekme. */
function onColumn(c) {
  const s = session;
  if (!s || s.kind === 'replay') return;
  const armed = s.armed || 'drop';
  const mv = armed === 'bomb' ? 16 + c : armed === 'pull' ? 32 + c : c;
  playMove(mv);
}

function playMove(mv) {
  const s = session;
  if (!s || s.kind === 'replay') return;
  if (board.busy) return;
  if (s.kind === 'online') {
    const m = online.match;
    if (!m || !m.g || m.g.result || m.g.turn !== online.myMark || !isLegal(m.g, mv)) { sfx.bad(); return; }
    const opt = applyMove(m.g, mv);
    if (opt) { s.pending = opt; s.pendingAt = Date.now(); s.armed = 'drop'; renderOnline(); setTimeout(renderOnline, 2600); }
    online.move(mv);
    return;
  }
  if (s.g.result) return;
  if (s.kind === 'ai' && s.g.turn !== s.myMark) { sfx.bad(); return; }
  if (!isLegal(s.g, mv)) { sfx.bad(); buzz(30); return; }
  commitLocal(mv, false);
}

function finishLocal() {
  const s = session; if (s.recorded) return; s.recorded = true;
  const w = s.g.result.winner;
  let outcome = 'draw';
  if (s.kind === 'ai') outcome = w === 'draw' ? 'draw' : w === s.myMark ? 'win' : 'loss';
  if (w === 'draw') s.series.draws++;
  else if (s.kind === 'ai') { if (w === s.myMark) s.series.me++; else s.series.them++; }
  else s.series[w]++;
  const rec = recordResult(profile, { variant: s.variant, size: s.size, outcome, kind: s.kind, level: s.level, assisted: s.assisted, game: s.g, myMark: s.myMark });
  afterRecord(rec, s, outcome);
  const names = localNames();
  storeReplay({ v: s.variant, size: s.size, moves: s.g.moves, first: s.g.first, r: names.R, y: names.Y, w, kind: s.kind });
  presentResult(outcome, rec);
}

function localNames() {
  const s = session; const me = G.player.name || t('player.you');
  if (s.kind === 'ai') return s.myMark === 'R' ? { R: me, Y: t('game.computer') } : { R: t('game.computer'), Y: me };
  return { R: markName('R'), Y: markName('Y') };
}

function afterRecord(rec, s, outcome) {
  rec.from = profile.rating - rec.ratingChange;
  if (rec.counted) {
    saveProfile();
    G.scores.submit('wins', profile.stats.wins).catch(() => {});
    G.scores.submit('best-streak', profile.stats.bestStreak).catch(() => {});
    G.scores.submit('rating', profile.rating).catch(() => {});
    rec.achievements.forEach((id) => G.achievements.unlock(id).catch(() => {}));
    if (s.kind === 'online') { online.rating = profile.rating; G.rooms.setMyState('rating', profile.rating).catch(() => {}); }
  }
  const g = s.kind === 'online' ? online.match && online.match.g : s.g;
  if (outcome === 'win' || (s.kind === 'local' && g && g.result.winner !== 'draw')) {
    setTimeout(() => { sfx.win(); confetti($('confetti'), [cssVar('--red'), cssVar('--yel'), '#ffffff']); buzz([20, 40, 20]); }, 300);
  } else if (outcome === 'loss') setTimeout(() => sfx.lose(), 300);
  else setTimeout(() => sfx.draw(), 300);
  renderMe();
}

function storeReplay(e) {
  replays = pushReplay(replays, { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), ...e });
  G.save.store('replays', replays).catch(() => {});
}

// ================================================================ sonuç paneli
function presentResult(outcome, rec) {
  const s = session;
  const g = s.kind === 'online' ? online.match.g : s.g;
  const r = g.result; const w = r.winner;
  const myMark = s.kind === 'online' ? online.myMark : s.myMark;
  let title; const lines = [];
  if (s.kind === 'local' || (s.kind === 'online' && !online.myMark)) title = w === 'draw' ? t('game.draw') : t('game.markWins', { mark: markName(w) });
  else if (outcome === 'win') title = t('game.win');
  else if (outcome === 'loss') title = t('game.lose', { name: s.kind === 'ai' ? t('game.computer') : oppName() });
  else title = t('game.draw');
  if (r.resigned && s.kind === 'online' && online.myMark) title = r.resigned === online.myMark ? t('game.lose', { name: oppName() }) : t('game.resigned', { name: oppName() });
  if (r.abandoned) lines.push(t('game.abandoned'));
  else if (r.limit) lines.push(t('game.limit', { n: g.limit }));
  else if (r.both) lines.push(t('game.both'));
  else if (r.selfHarm) lines.push(t('game.selfHarm'));
  else if (r.full) lines.push(t('game.full'));
  if (s.kind === 'local') lines.push(t('game.unrated'));
  else if (rec && s.assisted) lines.push(t('game.assisted'));
  else if (rec && rec.counted) lines.push(t('game.rating', { from: rec.from, to: profile.rating, delta: (rec.ratingChange >= 0 ? '+' : '') + rec.ratingChange }));
  $('result-title').textContent = title;
  $('result-sub').textContent = lines.join(' · ');
  $('result').dataset.o = outcome;
  $('result-mark').innerHTML = w === 'draw' ? `${discHtml('R', 'half')}${discHtml('Y', 'half')}` : discHtml(w, 'big');
  $('result-ach').innerHTML = (rec ? rec.achievements : []).map((id) => `<li>${STAR}${esc(t('game.achievement', { name: t('ach.' + id + '.name') }))}</li>`).join('');
  $('btn-again').textContent = s.kind === 'online' ? t('game.rematch') : t('game.again');
  $('btn-again').hidden = s.kind === 'online' && !myMark;
  $('btn-again').disabled = false;
  clearTimeout(resultTimer);
  resultTimer = setTimeout(() => { $('result').hidden = false; if (usingKeyboard) $('btn-again').focus(); }, reducedMotion() ? 200 : 900);
}

// ================================================================ oyun ekranı
function wireGame() {
  $('btn-menu').addEventListener('click', () => {
    if (session && session.kind === 'replay' && session.back) { const b = session.back; session = b; stopTimers(); $('replay-bar').hidden = true; renderGame(); if (b.g && b.g.result) $('result').hidden = false; return; }
    showMenu();
  });
  $('btn-result-menu').addEventListener('click', showMenu);
  $('btn-again').addEventListener('click', () => {
    if (!session) return;
    if (session.kind === 'online') { online.rematch(); $('btn-again').disabled = true; toast(t('game.rematchSent')); return; }
    startLocal(true);
  });
  $('btn-watch').addEventListener('click', () => {
    const g = session.kind === 'online' ? online.match && online.match.g : session.g;
    if (!g) return;
    const names = session.kind === 'online' ? { R: nameOf(online.match.r), Y: nameOf(online.match.y) } : localNames();
    openReplay({ v: g.v, size: g.size, moves: g.moves, first: g.first, r: names.R, y: names.Y, w: g.result && g.result.winner }, session);
  });
  $('btn-undo').addEventListener('click', undo);
  $('btn-hint').addEventListener('click', hint);
  let resignArmed = 0;
  $('btn-resign').addEventListener('click', () => {
    if (Date.now() - resignArmed > 2500) { resignArmed = Date.now(); toast(t('game.resignConfirm')); return; }
    resignArmed = 0;
    if (session.kind === 'online') online.resign();
    else if (session.kind === 'ai' && !session.g.result) { clearTimeout(aiTimer); session.g = { ...session.g, anim: null, result: { winner: session.aiMark, lines: [], resigned: session.myMark } }; renderGame(); finishLocal(); }
  });
  $('sp-bomb').addEventListener('click', () => arm('bomb'));
  $('sp-pull').addEventListener('click', () => arm('pull'));
  $('sp-rotl').addEventListener('click', () => playMove(ROT_L));
  $('sp-rotr').addEventListener('click', () => playMove(ROT_R));
  $('emotes').addEventListener('click', (e) => { const b = e.target.closest('[data-e]'); if (b) online.emote(b.dataset.e); });
  const roomPick = () => { if (!online.setVariant($('room-variant').value, $('room-size').value)) renderOnline(); };
  $('room-variant').addEventListener('change', roomPick);
  $('room-size').addEventListener('change', roomPick);

  $('rp-first').addEventListener('click', () => replayStep(0));
  $('rp-prev').addEventListener('click', () => replayStep(session.step - 1));
  $('rp-next').addEventListener('click', () => replayStep(session.step + 1));
  $('rp-last').addEventListener('click', () => replayStep(session.entry.moves.length));
  $('rp-range').addEventListener('input', (e) => replayStep(Number(e.target.value)));
  $('rp-play').addEventListener('click', () => replayToggle());
}

/** Bomba ya da çekme kipini aç/kapat (bir sonraki sütun tıklaması için). */
function arm(kind) {
  const s = session; if (!s || s.kind === 'replay') return;
  const g = currentGame(); if (!g || g.result) return;
  const mine = s.kind === 'online' ? online.myMark : s.kind === 'local' ? g.turn : s.myMark;
  if (g.turn !== mine) { sfx.bad(); return; }
  if (kind === 'bomb' && !(g.bombs[mine] > 0)) { sfx.bad(); return; }
  s.armed = s.armed === kind ? 'drop' : kind;
  if (s.armed !== 'drop') sfx.arm(); else sfx.tap();
  renderGame();
}

function currentGame() {
  const s = session; if (!s) return null;
  if (s.kind === 'online') { const m = online.match; return m && m.g; }
  return s.g;
}

function wireKeys() {
  document.addEventListener('keydown', (e) => {
    usingKeyboard = true; unlockSound();
    if (e.key === 'Escape') { if (!$('sheet').hidden) { closeSheet(); return; } if (session && session.armed && session.armed !== 'drop') { session.armed = 'drop'; renderGame(); } else if (screen === 'setup') showMenu(); return; }
    if (!session || $('screen-game').hidden || !$('sheet').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target && e.target.tagName; if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const k = String(e.key || '').toLowerCase();
    if (/^[1-9]$/.test(k)) { const g = currentGame(); const c = Number(k) - 1; if (g && c < g.cols) { e.preventDefault(); onColumn(c); } return; }
    if (k === '0') { const g = currentGame(); if (g && g.cols >= 10) { e.preventDefault(); onColumn(9); } return; }
    if (k === 'b') arm('bomb');
    else if (k === 'p') arm('pull');
    else if (k === 'q') playMove(ROT_L);
    else if (k === 'e') playMove(ROT_R);
    else if (k === 'h' && session.kind !== 'online') hint();
    else if (k === 'u' && session.kind !== 'online') undo();
    else if (session.kind === 'replay' && (k === 'arrowleft' || k === 'arrowright') && !(e.target && e.target.closest && e.target.closest('.board'))) replayStep(session.step + (k === 'arrowleft' ? -1 : 1));
  });
}

function undo() {
  const s = session; if (!s || s.kind === 'online' || s.kind === 'replay' || s.g.result || !s.history.length) return;
  if (s.kind === 'ai') {
    clearTimeout(aiTimer);
    let g = s.history.pop();
    while (g && g.turn !== s.myMark && s.history.length) g = s.history.pop();
    if (!g || g.turn !== s.myMark) return;
    s.g = { ...g, anim: null }; s.assisted = true;
  } else s.g = { ...s.history.pop(), anim: null };
  s.hint = -1; s.armed = 'drop'; sfx.tap(); renderGame(); maybeAi();
}

function hint() {
  const s = session; if (!s || s.kind === 'online' || s.kind === 'replay' || s.g.result) return;
  if (s.kind === 'ai' && s.g.turn !== s.myMark) return;
  s.hint = chooseMove(s.g, 'hard', { ms: 400 });
  if (s.kind === 'ai') s.assisted = true;
  const d = decode(s.hint);
  if (d && d.type === 'bomb') s.armed = 'bomb'; else if (d && d.type === 'pull') s.armed = 'pull'; else s.armed = 'drop';
  if (d && d.type === 'rot') toast(t(d.dir > 0 ? 'game.hintRotR' : 'game.hintRotL'));
  sfx.tap(); renderGame();
}

function nameOf(id) {
  const p = G.rooms.players.find((x) => x.id === id);
  if (p) return p.name || '?';
  const m = online.match; return (m && m.names && m.names[id]) || '?';
}
function avatarOf(id) { const p = G.rooms.players.find((x) => x.id === id); return (p && p.avatar) || DEFAULT_AVATAR; }
function oppName() { const m = online.match; if (!m) return '?'; return nameOf(online.myMark === 'R' ? m.y : m.r); }

function renderSpecials(g, mine, interactive, armed) {
  const def = VARIANTS[g.v];
  const box = $('specials');
  const hasBomb = Boolean(def.bombs); const hasPull = Boolean(def.pull); const hasSpin = Boolean(def.spins);
  box.hidden = !(hasBomb || hasPull || hasSpin);
  $('sp-bomb').hidden = !hasBomb; $('sp-pull').hidden = !hasPull; $('sp-rotl').hidden = !hasSpin; $('sp-rotr').hidden = !hasSpin;
  const m = mine || g.turn;
  if (hasBomb) {
    $('sp-bomb-n').textContent = t('special.left', { n: g.bombs[m] });
    $('sp-bomb').disabled = !interactive || !(g.bombs[m] > 0);
    $('sp-bomb').setAttribute('aria-pressed', armed === 'bomb' ? 'true' : 'false');
  }
  if (hasPull) {
    const canPull = g.board.slice((g.rows - 1) * g.cols).some((x) => x === m);
    $('sp-pull').disabled = !interactive || !canPull;
    $('sp-pull').setAttribute('aria-pressed', armed === 'pull' ? 'true' : 'false');
  }
  if (hasSpin) {
    box.querySelectorAll('.sp-spins').forEach((el) => { el.textContent = t('special.left', { n: g.spins[m] }); });
    $('sp-rotl').disabled = !interactive || !(g.spins[m] > 0);
    $('sp-rotr').disabled = !interactive || !(g.spins[m] > 0);
  }
  const s = session;
  const hintRot = s && s.hint >= 48 ? s.hint : -1;
  $('sp-rotl').classList.toggle('hint', hintRot === ROT_L); $('sp-rotr').classList.toggle('hint', hintRot === ROT_R);
  $('sp-bomb').classList.toggle('hint', Boolean(s && s.hint >= 16 && s.hint < 32));
  $('sp-pull').classList.toggle('hint', Boolean(s && s.hint >= 32 && s.hint < 48));
  // rakibin hakları da görünsün
  const o = other(m);
  const opp = [];
  if (hasBomb) opp.push(t('special.oppBombs', { n: g.bombs[o] }));
  if (hasSpin) opp.push(t('special.oppSpins', { n: g.spins[o] }));
  box.dataset.opp = opp.join(' · ');
}

function renderGame() {
  const s = session; if (!s) return;
  if (s.kind === 'online') return renderOnline();
  if (s.kind === 'replay') return renderReplay();
  const g = s.g;
  const interactive = !g.result && (s.kind === 'local' || g.turn === s.myMark);
  const mark = s.kind === 'local' ? g.turn : s.myMark;
  board.render(g, { interactive, myMark: mark, hint: s.hint, armed: s.armed, threats: profile.settings.threats });
  const names = localNames();
  const sub = (m) => (s.kind === 'ai' ? (s.myMark === m ? t('player.rating') + ' ' + profile.rating : t('levels.' + s.level)) : '');
  const avatar = (m) => (s.kind === 'ai' && s.myMark === m ? G.player.avatarOr(DEFAULT_AVATAR) : DEFAULT_AVATAR);
  const score = (m) => (s.kind === 'ai' ? (s.myMark === m ? s.series.me : s.series.them) : s.series[m]);
  setChip('p-r', names.R, avatar('R'), sub('R'), score('R'));
  setChip('p-y', names.Y, avatar('Y'), sub('Y'), score('Y'));
  $('p-r').classList.toggle('turn', !g.result && g.turn === 'R'); $('p-y').classList.toggle('turn', !g.result && g.turn === 'Y');
  $('vs-label').textContent = variantName(g.v) + ' · ' + g.cols + '×' + g.rows;
  let status;
  if (g.result) status = g.result.winner === 'draw' ? t('game.draw') : s.kind === 'local' ? t('game.markWins', { mark: markName(g.result.winner) }) : g.result.winner === s.myMark ? t('game.win') : t('game.lose', { name: t('game.computer') });
  else if (s.kind === 'local') status = t('game.markTurn', { mark: markName(g.turn) });
  else status = g.turn === s.myMark ? t('game.yourTurn') : t('game.aiThinking');
  $('status').textContent = status;
  $('substatus').textContent = subStatus(g, s.armed, interactive);
  renderSpecials(g, mark, interactive, s.armed);
  $('btn-undo').hidden = false; $('btn-undo').disabled = !s.history.length || Boolean(g.result) || (s.kind === 'ai' && g.turn !== s.myMark);
  $('btn-hint').hidden = false; $('btn-hint').disabled = Boolean(g.result) || !interactive;
  $('btn-resign').hidden = s.kind !== 'ai' || Boolean(g.result);
  $('btn-menu').textContent = t('game.menu');
  $('online-bar').hidden = true; $('replay-bar').hidden = true; $('actions').hidden = false;
  $('keys-hint').hidden = false;
}

function subStatus(g, armed, interactive) {
  if (g.result) return t('game.moves', { n: g.moves.length });
  if (interactive && armed === 'bomb') return t('special.bombArmed');
  if (interactive && armed === 'pull') return t('special.pullArmed');
  if (g.limit) return t('game.left', { n: g.limit - g.moves.length });
  return t('game.need', { n: g.need });
}

function setChip(id, name, avatar, sub, score) {
  const el = $(id);
  el.querySelector('.pname').textContent = name;
  el.querySelector('.psub').textContent = sub || '';
  el.querySelector('img').src = avatar;
  el.querySelector('.pmark').innerHTML = discHtml(id === 'p-r' ? 'R' : 'Y');
  el.querySelector('.pscore').textContent = score === undefined || score === null ? '' : String(score);
}

// ================================================================ çevrim içi
async function goOnline(how, code) {
  if (G.env === 'offline') { toast(t('menu.onlineOnSite')); return; }
  online.pref = profile.settings.variant; online.prefSize = profile.settings.size; online.rating = profile.rating;
  try {
    if (how === 'quick') await G.rooms.quickJoin({ mode: profile.settings.variant });
    else if (how === 'create') await G.rooms.create({ mode: profile.settings.variant, private: true, maxPlayers: 2 });
    else if (how === 'join') await G.rooms.join(code);
    else await G.rooms.openLobby();
    if (G.rooms.inRoom) enterOnline();
  } catch (e) { if (e && e.code !== 'CANCELLED') toast(t('room.failed')); }
}

function enterOnline() {
  if (session && session.kind === 'online') { renderOnline(); return; }
  stopTimers();
  session = { kind: 'online', recordedRound: null, pending: null, armed: 'drop' };
  $('result').hidden = true;
  online.start();
  showScreen('game'); renderOnline();
}

function renderOnline() {
  const s = session; if (!s || s.kind !== 'online') return;
  const m = online.match;
  const myMark = online.myMark;
  let g = m && m.g ? m.g : createGame(online.variant, online.size);
  // host reddederse ya da yanıt gecikirse iyimser hamle 2.5 sn sonra geri alınır
  if (s.pending && m && m.g && s.pending.moves.length > m.g.moves.length && !m.g.result && s.pending.v === m.g.v && Date.now() - s.pendingAt < 2500) g = s.pending; else s.pending = null;
  const interactive = Boolean(m && m.g && !m.g.result && myMark && g.turn === myMark && !s.pending);
  board.render(g, { interactive, myMark, armed: s.armed, threats: profile.settings.threats });

  const rId = m && m.r; const yId = m && m.y;
  const isConn = (id) => { const p = G.rooms.players.find((x) => x.id === id); return !p || p.connected !== false; };
  const ratingSub = (id) => {
    if (id && !isConn(id)) return t('room.disconnected');
    const r = online.ratingOf(id); return r ? t('player.rating') + ' ' + r : '';
  };
  setChip('p-r', rId ? nameOf(rId) : t('room.waiting'), rId ? avatarOf(rId) : DEFAULT_AVATAR, rId ? ratingSub(rId) : '', m && rId ? (m.series[rId] || 0) : '');
  setChip('p-y', yId ? nameOf(yId) : '…', yId ? avatarOf(yId) : DEFAULT_AVATAR, yId ? ratingSub(yId) : '', m && yId ? (m.series[yId] || 0) : '');
  $('p-r').classList.toggle('turn', Boolean(m && m.g && !m.g.result && g.turn === 'R'));
  $('p-y').classList.toggle('turn', Boolean(m && m.g && !m.g.result && g.turn === 'Y'));
  $('vs-label').textContent = variantName(g.v) + ' · ' + g.cols + '×' + g.rows;

  let status; let sub = '';
  if (!m || m.waiting || !m.g) status = t('room.waiting');
  else if (m.g.result) {
    const w = m.g.result.winner;
    status = w === 'draw' ? t('game.draw') : !myMark ? t('game.markWins', { mark: markName(w) }) : w === myMark ? t('game.win') : t('game.lose', { name: oppName() });
    const oppId = myMark === 'R' ? yId : rId;
    if (myMark && m.rematch && m.rematch[oppId] && !m.rematch[G.rooms.me]) sub = t('game.rematchAsked', { name: oppName() });
    else if (!yId || !rId || !G.rooms.players.some((p) => p.id === oppId)) sub = t('room.waiting');
  } else if (!myMark) status = t('room.spectating') + ' · ' + t('game.markTurn', { mark: markName(g.turn) });
  else status = g.turn === myMark ? t('game.yourTurn') : t('game.theirTurn', { name: oppName() });
  $('status').textContent = status;
  $('substatus').textContent = sub || (m && m.g ? subStatus(g, s.armed, interactive) : '');
  renderSpecials(g, myMark || g.turn, interactive, s.armed);

  $('btn-undo').hidden = true; $('btn-hint').hidden = true;
  $('btn-resign').hidden = !(m && m.g && !m.g.result && myMark);
  $('btn-menu').textContent = t('room.leave');
  $('actions').hidden = false; $('replay-bar').hidden = true; $('online-bar').hidden = false; $('keys-hint').hidden = false;
  $('room-code').textContent = G.rooms.code ? t('room.code', { code: G.rooms.code }) : '';
  const rp = $('room-players');
  if (rp) {
    const pls = G.rooms.players || [];
    rp.hidden = !pls.length;
    rp.innerHTML = '';
    pls.forEach((p) => {
      const item = document.createElement('li');
      item.className = 'room-player' + (p.connected === false ? ' off' : '');
      const nm = document.createElement('span'); nm.className = 'nm';
      nm.textContent = (p.name || '?') + (p.id === G.rooms.me ? ' (' + t('player.you') + ')' : '');
      item.appendChild(nm);
      if (p.id === G.rooms.hostId) {
        const tg = document.createElement('span'); tg.className = 'room-tag'; tg.textContent = t('room.host'); item.appendChild(tg);
      }
      if (p.connected === false) {
        const tg = document.createElement('span'); tg.className = 'room-tag off'; tg.textContent = t('room.disconnected'); item.appendChild(tg);
      }
      if (p.id !== G.rooms.me) {
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'textlink';
        btn.textContent = t('room.report');
        btn.setAttribute('aria-label', t('room.reportAria', { name: p.name || '?' }));
        btn.dataset.reportId = p.id;
        btn.addEventListener('click', () => { online.report(p.id); });
        item.appendChild(btn);
      }
      rp.appendChild(item);
    });
  }
  const vp = $('variant-pick');
  vp.hidden = !(G.rooms.isHost && (!m || !m.g || m.g.result || m.waiting || !m.g.moves.length));
  if (!vp.hidden) {
    const rv = $('room-variant'); const rs = $('room-size');
    rv.innerHTML = VARIANT_IDS.map((v) => `<option value="${v}">${esc(variantName(v))}</option>`).join(''); rv.value = online.variant; rv.disabled = online.variantLocked;
    rs.innerHTML = SIZE_IDS.map((z) => `<option value="${z}">${esc(sizeLabel(online.variant, z))}</option>`).join(''); rs.value = online.size;
  }

  if (m && m.g && m.g.result && s.recordedRound !== m.round) {
    s.recordedRound = m.round;
    const round = m.round;
    board.afterSettle(() => {
      const mm = online.match; if (!session || session.kind !== 'online' || !mm || mm.round !== round || !mm.g || !mm.g.result) return;
      if (myMark) {
        const w = mm.g.result.winner;
        const outcome = w === 'draw' ? 'draw' : w === myMark ? 'win' : 'loss';
        const opp = myMark === 'R' ? yId : rId;
        const rec = recordResult(profile, { variant: mm.variant, size: mm.size, outcome, kind: 'online', assisted: false, game: mm.g, myMark, oppRating: online.ratingOf(opp) });
        afterRecord(rec, session, outcome);
        storeReplay({ v: mm.variant, size: mm.size, moves: mm.g.moves, first: mm.g.first, r: nameOf(rId), y: nameOf(yId), w, kind: 'online' });
        presentResult(outcome, rec);
      } else presentResult('draw', null);
    });
  } else if (m && m.g && !m.g.result) { $('result').hidden = true; clearTimeout(resultTimer); }
}

function showEmote({ from, e }) {
  const pop = $('emote-pop'); const span = document.createElement('span');
  span.textContent = t('emotes.' + e); pop.innerHTML = ''; pop.appendChild(span);
  if (from !== G.rooms.me) sfx.emote();
  setTimeout(() => { if (span.parentNode) span.remove(); }, 1700);
}

// ================================================================ tekrar izleme
function openReplay(entry, back) {
  stopTimers();
  session = { kind: 'replay', entry, step: entry.moves.length, back: back && back.kind !== 'replay' ? back : null, g: null, armed: 'drop' };
  $('result').hidden = true; closeSheet();
  showScreen('game'); renderReplay();
  if (entry.moves.length) { replayStep(0); replayToggle(true); }
}
function replayStep(i) {
  const s = session; if (!s || s.kind !== 'replay') return;
  const n = s.entry.moves.length;
  const step = Math.max(0, Math.min(n, i));
  const forward = step === s.step + 1;
  s.step = step;
  try { s.g = replay(s.entry.v, s.entry.size || 'normal', s.entry.moves, s.entry.first || 'R', step); } catch (_) { s.g = createGame(s.entry.v, s.entry.size); }
  if (step >= n) replayToggle(false);
  renderReplay(forward);
}
function replayToggle(force) {
  const s = session; if (!s || s.kind !== 'replay') return;
  const on = typeof force === 'boolean' ? force : !replayTimer;
  clearInterval(replayTimer); replayTimer = null;
  if (on) {
    if (s.step >= s.entry.moves.length) replayStep(0);
    replayTimer = setInterval(() => { if (!board.busy) replayStep(session.step + 1); }, 900);
  }
  const b = $('rp-play'); b.setAttribute('aria-pressed', on ? 'true' : 'false');
  const label = t(on ? 'replay.pause' : 'replay.play'); b.setAttribute('aria-label', label); b.title = label;
}
function renderReplay(animate) {
  const s = session; const e = s.entry;
  if (!s.g) s.g = replay(e.v, e.size || 'normal', e.moves, e.first || 'R', s.step);
  board.render(s.g, { interactive: false, animate: Boolean(animate) });
  setChip('p-r', e.r || markName('R'), DEFAULT_AVATAR, '', ''); setChip('p-y', e.y || markName('Y'), DEFAULT_AVATAR, '', '');
  $('p-r').classList.toggle('turn', !s.g.result && s.g.turn === 'R'); $('p-y').classList.toggle('turn', !s.g.result && s.g.turn === 'Y');
  $('vs-label').textContent = variantName(e.v) + ' · ' + s.g.cols + '×' + s.g.rows;
  $('status').textContent = t('replay.title') + (s.g.result ? ' · ' + t('replay.result.' + s.g.result.winner) : '');
  $('substatus').textContent = '';
  const n = e.moves.length;
  $('rp-range').max = String(n); $('rp-range').value = String(s.step);
  $('rp-step').textContent = t('replay.step', { i: s.step, n });
  $('replay-bar').hidden = false; $('online-bar').hidden = true; $('specials').hidden = true; $('keys-hint').hidden = true;
  $('btn-undo').hidden = true; $('btn-hint').hidden = true; $('btn-resign').hidden = true;
  $('btn-menu').textContent = s.back ? t('replay.close') : t('game.menu');
}

// ================================================================ paneller
let sheetKind = null; let lbTab = 'wins'; let resetArmed = 0;
function wireSheet() {
  $('sheet-close').addEventListener('click', closeSheet);
  $('sheet-back').addEventListener('click', closeSheet);
  $('sheet-body').addEventListener('click', onSheetClick);
  $('sheet-body').addEventListener('input', (e) => { if (e.target.id === 'vol') { setting('volume', Number(e.target.value)); configureSound({ vol: profile.settings.volume }); } });
  $('sheet-body').addEventListener('change', (e) => { if (e.target.id === 'vol') sfx.land(0.5, 'R'); });
}
function closeSheet() {
  if ($('sheet').hidden) return;
  $('sheet').hidden = true; $('sheet-back').hidden = true; sheetKind = null;
  if (lastFocus && document.contains(lastFocus) && lastFocus.focus) lastFocus.focus();
}
let lastFocus = null;
async function openSheet(kind) {
  if ($('sheet').hidden) lastFocus = document.activeElement;
  sheetKind = kind;
  $('sheet').hidden = false; $('sheet-back').hidden = false;
  const body = $('sheet-body'); const title = $('sheet-title');
  const st = profile.settings;
  if (kind === 'howto') {
    title.textContent = t('howto.title');
    body.innerHTML = `<p>${esc(t('howto.intro'))}</p>`
      + VARIANT_IDS.map((v) => `<h3>${picto(v)}${esc(variantName(v))}</h3><p>${esc(rulesText(v, v === st.variant ? st.size : 'normal'))}</p>`).join('')
      + `<h3>${esc(t('howto.controlsTitle'))}</h3><p>${esc(t('howto.controls'))}</p><p>${esc(t('howto.rating'))}</p><p>${esc(t('howto.shapes'))}</p>`;
  } else if (kind === 'replays') {
    title.textContent = t('replay.title');
    body.innerHTML = replays.length ? '<ul class="list">' + replays.map((r, i) => `<li><span class="ach-ico">${picto(r.v)}</span><span class="grow"><b>${esc(t('replay.vs', { a: r.r, b: r.y }))}</b><small>${esc(variantName(r.v))}, ${esc(t('replay.result.' + (r.w || 'draw')))}, ${esc(G.i18n.date ? G.i18n.date(new Date(r.at)) : new Date(r.at).toLocaleDateString())}</small></span><button class="btn small" type="button" data-replay="${i}">${esc(t('replay.watch'))}</button></li>`).join('') + '</ul>'
      : `<p>${esc(t('replay.empty'))}</p>`;
  } else if (kind === 'achievements') {
    title.textContent = t('ach.title');
    const n = ACHIEVEMENTS.filter((id) => profile.unlocked[id]).length;
    body.innerHTML = `<p>${esc(t('ach.progress', { n, total: ACHIEVEMENTS.length }))}</p><ul class="list">` + ACHIEVEMENTS.map((id) => `<li class="${profile.unlocked[id] ? '' : 'locked'}"><span class="ach-ico">${STAR}</span><span class="grow"><b>${esc(t('ach.' + id + '.name'))}</b><small>${esc(t('ach.' + id + '.desc'))}</small></span></li>`).join('') + '</ul>';
  } else if (kind === 'leaderboard') {
    title.textContent = t('board.title');
    const tabs = ['wins', 'best-streak', 'rating'];
    body.innerHTML = `<div class="seg" role="tablist">${tabs.map((b) => `<button type="button" role="tab" data-lb="${b}" aria-selected="${b === lbTab}">${esc(t('board.' + b))}</button>`).join('')}</div><div id="lb-list"><p>${esc(t('loading'))}</p></div>`;
    const mine = lbTab === 'wins' ? profile.stats.wins : lbTab === 'best-streak' ? profile.stats.bestStreak : profile.rating;
    try {
      const res = await G.scores.top(lbTab, { limit: 20 });
      if (sheetKind !== 'leaderboard') return;
      const list = $('lb-list');
      if (res.local || !res.top) list.innerHTML = `<p>${esc(t('board.local', { score: G.i18n.number(mine) }))}</p>`;
      else if (!res.top.length) list.innerHTML = `<p>${esc(t('board.empty'))}</p>`;
      else list.innerHTML = '<ul class="list">' + res.top.map((r) => `<li class="${res.me && res.me.rank === r.rank ? 'me' : ''}"><span class="rank">${esc(t('board.rank', { n: r.rank }))}</span><img class="avatar sm" alt="" src="${esc(r.avatar || DEFAULT_AVATAR)}"><span class="grow"><b>${esc(r.name)}</b></span><span class="score">${esc(G.i18n.number(r.score))}</span></li>`).join('') + '</ul>'
        + (res.me && !res.top.some((r) => r.rank === res.me.rank) ? `<ul class="list"><li class="me"><span class="rank">${esc(t('board.rank', { n: res.me.rank }))}</span><span class="grow"><b>${esc(G.player.name || t('player.you'))}</b></span><span class="score">${esc(G.i18n.number(res.me.score))}</span></li></ul>` : '');
    } catch (_) { const list = $('lb-list'); if (list) list.innerHTML = `<p>${esc(t('board.local', { score: G.i18n.number(mine) }))}</p>`; }
  } else if (kind === 'settings') {
    title.textContent = t('settings.title');
    body.innerHTML = `<h3 class="label">${esc(t('settings.theme'))}</h3><div class="themes" role="radiogroup">${THEMES.map((th) => `<button type="button" class="theme-btn" role="radio" data-theme-pick="${th}" aria-checked="${st.theme === th}"><span class="swatch" data-theme="${th}"><span class="sw-board"><i class="sd-r"></i><i class="sd-y"></i></span></span>${esc(t('settings.themes.' + th))}</button>`).join('')}</div>
      <div class="row"><span>${esc(t('settings.sound'))}</span><button type="button" class="switch" role="switch" data-toggle="sound" aria-checked="${st.sound}" aria-label="${esc(t('settings.sound'))}"></button></div>
      <div class="row"><label for="vol">${esc(t('settings.volume'))}</label><input type="range" class="vol" id="vol" min="0" max="1" step="0.05" value="${st.volume}"></div>
      <div class="row"><span>${esc(t('settings.shapes'))}</span><button type="button" class="switch" role="switch" data-toggle="shapes" aria-checked="${st.shapes}" aria-label="${esc(t('settings.shapes'))}"></button></div>
      <div class="row"><span>${esc(t('settings.threats'))}</span><button type="button" class="switch" role="switch" data-toggle="threats" aria-checked="${st.threats}" aria-label="${esc(t('settings.threats'))}"></button></div>
      <div class="row"><button class="btn" type="button" data-act="fullscreen">${esc(t('settings.fullscreen'))}</button><button class="btn danger-soft" type="button" data-act="reset">${esc(t('settings.reset'))}</button></div>`;
  }
  if (!$('sheet').contains(document.activeElement)) $('sheet-close').focus();
}

function onSheetClick(e) {
  const r = e.target.closest('[data-replay]'); if (r) { openReplay(replays[Number(r.dataset.replay)], null); return; }
  const lb = e.target.closest('[data-lb]'); if (lb) { lbTab = lb.dataset.lb; openSheet('leaderboard'); return; }
  const th = e.target.closest('[data-theme-pick]'); if (th) { setting('theme', th.dataset.themePick); applyTheme(); openSheet('settings'); sfx.tap(); return; }
  const tg = e.target.closest('[data-toggle]');
  if (tg) {
    const k = tg.dataset.toggle; setting(k, !profile.settings[k]); tg.setAttribute('aria-checked', String(profile.settings[k]));
    if (k === 'sound') { configureSound({ on: profile.settings.sound }); renderSoundBtn(); }
    if (k === 'shapes') applyTheme();
    if (session) renderGame();
    sfx.tap(); return;
  }
  const act = e.target.closest('[data-act]');
  if (act && act.dataset.act === 'fullscreen') G.ui.fullscreen(!document.fullscreenElement).catch(() => {});
  if (act && act.dataset.act === 'reset') {
    if (Date.now() - resetArmed > 3000) { resetArmed = Date.now(); toast(t('settings.resetConfirm')); return; }
    resetArmed = 0;
    const keep = profile.settings; profile = emptyProfile(); profile.settings = keep; saveProfile(); renderMe(); toast(t('settings.resetDone'));
  }
}
