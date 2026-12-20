/*
 * Çevrim içi maç: host yetkili model (CaYaGame SDK odaları).
 * Oyuncular hamlelerini host'a yollar; host kural motoruyla denetler ve odadaki "match" durumunu yazar.
 * Host ayrılırsa SDK host'luğu sıradakine verir; durum odada olduğu için maç kaldığı yerden sürer.
 */
import { VARIANT_IDS, SIZE_IDS, createGame, applyMove, other } from './engine/rules.js';

export const EMOTES = { gg: 'GG', clap: '👏', wow: '😮', fire: '🔥', think: '🤔', oops: '😅' };

/** Oturan iki oyuncu: izleyici olmayanlardan ilk ikisi (odaya giriş sırasıyla). */
export function seated(players) {
  return players.filter((p) => !p.spectator).slice(0, 2);
}

/** Yeni el. Önceki elde sarı olan bu elde kırmızı olur; kırmızı hep önce oynar. */
export function newRound(prev, players, variant, size) {
  const v = VARIANT_IDS.includes(variant) ? variant : (prev && prev.variant) || 'classic';
  const sz = SIZE_IDS.includes(size) ? size : (prev && prev.size) || 'normal';
  const base = {
    variant: v, size: sz,
    round: (prev ? prev.round : 0) + 1,
    series: prev ? { ...prev.series } : {},
    draws: prev ? prev.draws : 0,
    rematch: {},
  };
  const seats = seated(players);
  if (seats.length < 2) return { ...base, waiting: true, r: seats[0] ? seats[0].id : null, y: null, g: null, names: {} };
  const ids = seats.map((p) => p.id);
  let r = ids[0]; let y = ids[1];
  if (prev && prev.r && prev.y && ids.includes(prev.r) && ids.includes(prev.y)) { r = prev.y; y = prev.r; }
  const names = {}; seats.forEach((p) => { names[p.id] = p.name || '?'; });
  return { ...base, waiting: false, r, y, g: createGame(v, sz, 'R'), names };
}

function finish(m, g) {
  const next = { ...m, g };
  if (g.result) {
    next.series = { ...m.series };
    if (g.result.winner === 'draw') next.draws = (m.draws || 0) + 1;
    else { const id = g.result.winner === 'R' ? m.r : m.y; next.series[id] = (next.series[id] || 0) + 1; }
  }
  return next;
}

/** Ağdan gelen durum, canlandırma bilgisini taşımaz: boyut küçük kalsın diye yazmadan önce atılır. */
export function slim(m) {
  if (!m || !m.g || !m.g.anim) return m;
  return { ...m, g: { ...m.g, anim: null } };
}

/**
 * Host'un bir oyuncu isteğini işlemesi. Geçersiz istekte null döner (durum değişmez).
 * msg: { t: 'move', mv, round } | { t: 'rematch' } | { t: 'resign' }
 */
export function reduce(m, msg, from, players) {
  if (!m || !msg || typeof msg !== 'object') return null;
  const mark = from === m.r ? 'R' : from === m.y ? 'Y' : null;
  if (!mark) return null;
  if (msg.t === 'move') {
    if (!m.g || m.g.result || m.g.turn !== mark) return null;
    if (msg.round !== undefined && msg.round !== m.round) return null;
    const g = applyMove(m.g, msg.mv);
    return g ? finish(m, { ...g, anim: null }) : null;
  }
  if (msg.t === 'resign') {
    if (!m.g || m.g.result) return null;
    return finish(m, { ...m.g, anim: null, result: { winner: other(mark), lines: [], resigned: mark } });
  }
  if (msg.t === 'rematch') {
    if (!m.g || !m.g.result) return null;
    const rematch = { ...m.rematch, [from]: true };
    if (rematch[m.r] && rematch[m.y]) return newRound(m, players, m.variant, m.size);
    return { ...m, rematch };
  }
  return null;
}

/** Oturan oyunculardan biri ayrıldı: süren el kalan oyuncunun olur. Sonra yeni oyuncu beklenir. */
export function onLeave(m, leftId) {
  if (!m || (leftId !== m.r && leftId !== m.y) || !m.g || m.g.result) return null;
  const mark = leftId === m.r ? 'R' : 'Y';
  return finish(m, { ...m.g, anim: null, result: { winner: other(mark), lines: [], abandoned: mark } });
}

/** Host'un oda durumunu oyunculara göre düzeltmesi. Değişiklik yoksa null döner. */
export function hostSync(m, players, variant, size) {
  const ids = players.map((p) => p.id);
  if (!m) return newRound(null, players, variant, size);
  for (const id of [m.r, m.y]) {
    if (id && !ids.includes(id)) { const ended = onLeave(m, id); if (ended) return ended; }
  }
  const seats = seated(players).map((p) => p.id);
  const seatedOk = m.r && m.y && seats.includes(m.r) && seats.includes(m.y);
  if (seatedOk) return null;
  if (seats.length >= 2) return newRound(m.waiting ? { ...m, r: null, y: null } : m, players, variant, size);
  if (m.waiting) {
    const r = seats[0] || null;
    return r !== m.r ? { ...m, r } : null;
  }
  return null;
}

/**
 * Oda bağlantısı. `G` = CaYaGame. Olaylar: onChange(match), onEmote({from, e}), onToast(key, vars).
 */
export class OnlineMatch {
  constructor(G, { variant = 'classic', size = 'normal', rating = 1000, onChange = () => {}, onEmote = () => {}, onToast = () => {} } = {}) {
    this.G = G; this.pref = variant; this.prefSize = size; this.rating = rating;
    this.onChange = onChange; this.onEmote = onEmote; this.onToast = onToast;
    this.offs = [];
    this.dropTimers = new Map();
    const on = (ev, fn) => this.offs.push(G.on(ev, fn));
    on('message', (e) => this.message(e));
    on('state', (e) => { if (e.key === 'match' || e.key.startsWith('players.')) this.onChange(this.match); });
    on('player-join', (p) => { if (p && p.id) this.clearDrop(p.id); this.sync('join'); });
    on('player-update', (p) => this.onPlayerUpdate(p));
    on('player-disconnect', (p) => this.onDisconnect(p));
    on('player-reconnect', (p) => this.onReconnect(p));
    on('player-leave', (p) => this.leave(p));
    on('host', (hostId) => this.onHostChange(hostId));
    on('room', () => this.start());
    on('room-sync', () => this.onResync());
    on('net', (d) => { if (d && d.rejoined) this.onResync(); });
    on('start', () => this.sync('start'));
  }

  get match() { return this.G.rooms.state.match || null; }
  get me() { return this.G.rooms.me; }
  get myMark() { const m = this.match; if (!m) return null; return m.r === this.me ? 'R' : m.y === this.me ? 'Y' : null; }
  /** Odanın kipi: lobi kipi seçtiyse o, yoksa host'un tercihi. */
  get variant() {
    const info = this.G.rooms.info;
    if (info && VARIANT_IDS.includes(info.mode)) return info.mode;
    const m = this.match; return m ? m.variant : this.pref;
  }
  get size() { const m = this.match; return m ? m.size : this.prefSize; }
  get variantLocked() { const info = this.G.rooms.info; return Boolean(info && VARIANT_IDS.includes(info.mode)); }

  start() {
    this.clearAllDrops();
    this.G.rooms.setMyState('rating', this.rating).catch(() => {});
    this.sync('room');
    this.onChange(this.match);
    clearTimeout(this.askTimer);
    const ask = (n) => {
      if (!this.G.rooms.inRoom || this.G.rooms.isHost || (this.match && this.match.g && n > 0) || n > 4) return;
      this.G.rooms.send({ t: 'hello' }, { to: 'host' }).catch(() => {});
      this.askTimer = setTimeout(() => ask(n + 1), 700);
    };
    this.askTimer = setTimeout(() => ask(0), 450);
  }

  requestSync() {
    if (!this.G.rooms.inRoom) return;
    if (this.G.rooms.isHost) this.sync('resync');
    else this.G.rooms.send({ t: 'hello' }, { to: 'host' }).catch(() => {});
    this.onChange(this.match);
  }

  onResync() {
    if (!this.G.rooms.inRoom) return;
    this.requestSync();
  }

  report(playerId) {
    if (!playerId || playerId === this.me || !this.G.rooms || typeof this.G.rooms.report !== 'function') return Promise.resolve(false);
    try { return Promise.resolve(this.G.rooms.report(playerId)).catch(() => false); }
    catch (_) { return Promise.resolve(false); }
  }

  clearDrop(id) {
    const t = this.dropTimers.get(id);
    if (t) { clearTimeout(t); this.dropTimers.delete(id); }
  }

  clearAllDrops() {
    for (const t of this.dropTimers.values()) clearTimeout(t);
    this.dropTimers.clear();
  }

  onPlayerUpdate(p) {
    if (!p || !p.id) { this.onChange(this.match); return; }
    if (p.connected === false) this.onDisconnect(p);
    else if (this.dropTimers.has(p.id)) this.onReconnect(p);
    else this.onChange(this.match);
  }

  onDisconnect(p) {
    if (p && p.id && this.G.rooms.isHost && !this.dropTimers.has(p.id)) {
      const id = p.id;
      this.dropTimers.set(id, setTimeout(() => {
        this.dropTimers.delete(id);
        if (!this.G.rooms.inRoom || !this.G.rooms.isHost) return;
        const stillOff = this.G.rooms.players.find((x) => x.id === id && x.connected === false);
        if (!stillOff) return;
        const ended = onLeave(this.match, id);
        if (ended) this.write(ended);
      }, 25000));
    }
    this.onChange(this.match);
  }

  onReconnect(p) {
    if (p && p.id) this.clearDrop(p.id);
    if (p && p.id !== this.me) this.onToast('room.reconnected', { name: p.name || '?' });
    if (this.G.rooms.isHost && this.match) this.write(this.match);
    this.onChange(this.match);
  }

  onHostChange(hostId) {
    const p = this.G.rooms.players.find((x) => x.id === hostId);
    if (p) this.onToast('room.hostChanged', { name: p.name || '?' });
    if (this.G.rooms.isHost) {
      for (const pl of this.G.rooms.players) {
        if (pl.connected === false) this.onDisconnect(pl);
      }
    }
    this.sync('host');
  }

  ratingOf(id) {
    const v = this.G.rooms.state['players.' + id + '.rating'];
    return Number.isFinite(v) ? v : null;
  }

  sync() {
    const G = this.G;
    if (!G.rooms.inRoom) return;
    if (G.rooms.isHost) {
      const next = hostSync(this.match, G.rooms.players, this.variant, this.size);
      if (next) this.write(next);
    }
    this.onChange(this.match);
    this.syncStarted();
  }

  leave(p) {
    if (p && p.id) this.clearDrop(p.id);
    if (this.G.rooms.isHost) this.sync();
    this.onToast('room.left', { name: (p && p.name) || '?' });
    this.onChange(this.match);
  }

  write(m) { const r = this.G.rooms.setState('match', slim(m)).catch(() => {}); this.syncStarted(m); return r; }

  /**
   * Oda özelliği "started": site "Açık odalar" listesi buna göre Bekliyor / Oyunda ayırır.
   * İki oyuncu oturup el başladıysa (ya da biten el ekrandayken iki oyuncu hâlâ odadaysa) true;
   * rakip bekleniyorsa false. Yalnız değişince yazılır.
   */
  syncStarted(m = this.match) {
    const G = this.G;
    if (!G.rooms.inRoom || !G.rooms.isHost || typeof G.rooms.setProps !== 'function') return;
    const playing = Boolean(m && !m.waiting && m.g && seated(G.rooms.players).length >= 2);
    if (this.startedProp === playing) return;
    this.startedProp = playing;
    try { const pr = G.rooms.setProps({ started: playing }); if (pr && pr.catch) pr.catch(() => {}); } catch (_) { /* */ }
  }

  message({ from, data }) {
    if (!data || typeof data !== 'object') return;
    if (data.t === 'emote' && EMOTES[data.e]) { this.onEmote({ from, e: data.e }); return; }
    if (!this.G.rooms.isHost) return;
    if (data.t === 'hello') {
      const m = this.match;
      if (m) this.write(m); else this.sync();
      this.G.rooms.setMyState('rating', this.rating).catch(() => {});
      return;
    }
    const next = reduce(this.match, data, from, this.G.rooms.players);
    if (next) this.write(next);
  }

  /** Oyuncunun kendi isteği: host ise doğrudan uygular, değilse host'a yollar. */
  request(msg) {
    if (this.G.rooms.isHost) {
      const next = reduce(this.match, msg, this.me, this.G.rooms.players);
      if (next) { this.write(next); return true; }
      return false;
    }
    this.G.rooms.send(msg, { to: 'host' }).catch(() => {});
    return true;
  }

  move(mv) { const m = this.match; return this.request({ t: 'move', mv, round: m && m.round }); }
  rematch() { return this.request({ t: 'rematch' }); }
  resign() { return this.request({ t: 'resign' }); }
  emote(e) { if (!EMOTES[e]) return; this.G.rooms.send({ t: 'emote', e }, { to: 'others' }).catch(() => {}); this.onEmote({ from: this.me, e }); }

  /** Yalnız host, el aralarında ya da el başlamadan: kipi ve boyutu değiştirir (lobi kipi seçtiyse yalnız boyut). */
  setVariant(v, size) {
    if (!this.G.rooms.isHost) return false;
    if (!VARIANT_IDS.includes(v) || !SIZE_IDS.includes(size)) return false;
    if (this.variantLocked && v !== this.variant) return false;
    const m = this.match;
    if (m && m.g && !m.g.result && m.g.moves.length) return false;
    this.pref = v; this.prefSize = size;
    // henüz hamle yapılmadıysa aynı el yeniden kurulur (renkler değişmez); biten elden sonra renkler değişir
    const fresh = m && m.g && !m.g.result;
    this.write(newRound(m ? { ...m, round: fresh ? m.round - 1 : m.round, r: fresh ? m.y : m.r, y: fresh ? m.r : m.y } : null, this.G.rooms.players, v, size));
    return true;
  }

  dispose() { clearTimeout(this.askTimer); this.clearAllDrops(); this.offs.forEach((f) => f()); this.offs = []; }
}
