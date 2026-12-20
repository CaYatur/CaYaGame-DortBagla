/*
 * Oyuncu profili: istatistik, puan (rating), seri ve başarım kuralları. Saf işlevler; kaydı main.js yapar.
 */
import { VARIANT_IDS, SIZE_IDS, dropsBy, decode } from './engine/rules.js';
import { LEVEL_RATING, ratingDelta } from './engine/ai.js';

export const START_RATING = 1000;

export function emptyProfile() {
  const byVariant = {};
  for (const v of VARIANT_IDS) byVariant[v] = { w: 0, l: 0, d: 0 };
  return {
    version: 1,
    stats: { played: 0, wins: 0, losses: 0, draws: 0, streak: 0, bestStreak: 0, onlineWins: 0, byVariant },
    rating: START_RATING, peak: START_RATING,
    settings: { theme: 'night', sound: true, volume: 0.7, variant: 'classic', size: 'normal', level: 'normal', opponent: 'ai', first: 'me', threats: false, shapes: true },
    unlocked: {},
  };
}

/** Kayıttan gelen profili eksik alanları tamamlayarak birleştirir. */
export function mergeProfile(data) {
  const p = emptyProfile();
  if (!data || typeof data !== 'object') return p;
  if (data.stats && typeof data.stats === 'object') {
    for (const k of Object.keys(p.stats)) if (k !== 'byVariant' && Number.isFinite(data.stats[k])) p.stats[k] = data.stats[k];
    for (const v of VARIANT_IDS) {
      const b = data.stats.byVariant && data.stats.byVariant[v];
      if (b) for (const k of ['w', 'l', 'd']) if (Number.isFinite(b[k])) p.stats.byVariant[v][k] = b[k];
    }
  }
  if (Number.isFinite(data.rating)) p.rating = data.rating;
  if (Number.isFinite(data.peak)) p.peak = data.peak;
  if (data.settings && typeof data.settings === 'object') {
    for (const k of Object.keys(p.settings)) if (typeof data.settings[k] === typeof p.settings[k]) p.settings[k] = data.settings[k];
  }
  if (!VARIANT_IDS.includes(p.settings.variant)) p.settings.variant = 'classic';
  if (!SIZE_IDS.includes(p.settings.size)) p.settings.size = 'normal';
  if (data.unlocked && typeof data.unlocked === 'object') p.unlocked = { ...data.unlocked };
  return p;
}

/** Oyunu bitiren hamlenin türü: 'drop' | 'bomb' | 'pull' | 'rot' */
function lastMoveType(g) {
  if (!g || !g.moves.length) return null;
  const d = decode(g.moves[g.moves.length - 1]);
  return d && d.type;
}

/**
 * Biten oyunu profile işler.
 * @param {object} p profil (değiştirilir)
 * @param {object} r { variant, size, outcome: 'win'|'loss'|'draw', kind: 'ai'|'online'|'local', level, assisted, game, myMark, oppRating }
 * @returns {{ ratingChange:number, counted:boolean, achievements:string[] }}
 */
export function recordResult(p, r) {
  const s = p.stats;
  const out = { ratingChange: 0, counted: false, achievements: [] };
  if (r.kind === 'local') return out; // aynı cihazda iki kişi: istatistiğe girmez
  out.counted = true;
  s.played++;
  const bv = s.byVariant[r.variant] || (s.byVariant[r.variant] = { w: 0, l: 0, d: 0 });
  if (r.outcome === 'win') { s.wins++; bv.w++; s.streak++; s.bestStreak = Math.max(s.bestStreak, s.streak); if (r.kind === 'online') s.onlineWins++; }
  else if (r.outcome === 'loss') { s.losses++; bv.l++; s.streak = 0; }
  else { s.draws++; bv.d++; s.streak = 0; }

  if (!r.assisted) {
    const opp = r.kind === 'online' ? (Number.isFinite(r.oppRating) ? r.oppRating : START_RATING) : LEVEL_RATING[r.level] || START_RATING;
    const outcome = r.outcome === 'win' ? 1 : r.outcome === 'draw' ? 0.5 : 0;
    out.ratingChange = ratingDelta(p.rating, opp, outcome, r.kind === 'online' ? 32 : 24);
    p.rating = Math.max(100, p.rating + out.ratingChange);
    p.peak = Math.max(p.peak, p.rating);
  }

  const a = (id) => { if (!p.unlocked[id]) { p.unlocked[id] = Date.now(); out.achievements.push(id); } };
  const strong = r.kind === 'online' || (r.level && r.level !== 'easy');
  const g = r.game;
  const finisher = g && g.result && !g.result.resigned && !g.result.abandoned ? lastMoveType(g) : null;
  if (r.outcome === 'win') {
    a('first-win');
    if (r.kind === 'online') a('online-win');
    if (s.wins >= 10) a('ten-wins');
    if (s.wins >= 50) a('fifty-wins');
    if (r.variant === 'five') a('five-win');
    if (r.size === 'large') a('large-win');
    if (finisher === 'bomb') a('bomb-win');
    if (finisher === 'rot') a('spin-win');
    if (finisher === 'pull') a('pull-win');
    if (r.kind === 'ai' && r.level === 'expert' && !r.assisted) a('expert-win');
    if (s.streak >= 5 && strong) a('streak-5');
    if (VARIANT_IDS.every((v) => s.byVariant[v] && s.byVariant[v].w > 0)) a('all-modes');
    if (g && r.myMark && finisher === 'drop' && strong && dropsBy(g, r.myMark) === g.need) a('flawless');
  }
  if (p.rating >= 1300) a('rating-1300');
  if (s.played >= 100) a('hundred-games');
  return out;
}

export const ACHIEVEMENTS = ['first-win', 'online-win', 'ten-wins', 'fifty-wins', 'expert-win', 'five-win', 'bomb-win', 'spin-win', 'pull-win', 'large-win', 'all-modes', 'streak-5', 'flawless', 'rating-1300', 'hundred-games'];

/** Son oyunlar listesi (tekrar izleme), en yenisi başta, en çok `max`. */
export function pushReplay(list, entry, max = 12) {
  const arr = Array.isArray(list) ? list.filter((x) => x && x.id !== entry.id) : [];
  arr.unshift(entry);
  return arr.slice(0, max);
}
