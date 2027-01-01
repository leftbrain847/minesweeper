// Playing a field: dig, pin, win, lose, and what is remembered between visits. Pure (no DOM, no clock).
import { MODES, SIZES, dailySeed, dailyStart, makeField, neighbours, nextSafe, spread } from './field.mjs';

// `start` null: the layout waits for the first dig, which is always safe.
export function newGame(mode, seed, start = null) {
  const size = SIZES[MODES[mode].size], n = size.cols * size.rows;
  const g = { mode, seed, size, field: null, open: new Uint8Array(n), pins: new Uint8Array(n), state: 'ready', hit: -1, ms: 0, hints: 0, tries: 1 };
  if (start !== null) { g.field = makeField(size, seed, start); spread(g.field, g.open, start); }
  return g;
}
export const dailyGame = (day) => newGame('daily', dailySeed(day), dailyStart(SIZES[MODES.daily.size], dailySeed(day)));
// The same field from the top. Hints and tries carry over, so a result never claims more than it was.
export const again = (g) => Object.assign(newGame(g.mode, g.seed, g.field ? g.field.start : null), { hints: g.hints, tries: g.tries + 1 });

export const isOver = (g) => g.state === 'won' || g.state === 'lost';
export const minesLeft = (g) => (g.state === 'won' ? 0 : (g.field ?? g.size).mines - g.pins.reduce((s, p) => s + p, 0));

function openTiles(g, tiles) {
  const opened = [];
  for (const t of tiles) {
    if (g.field.isMine[t]) { g.state = 'lost'; g.hit = t; break; }
    opened.push(...spread(g.field, g.open, t));
  }
  for (const t of opened) g.pins[t] = 0;
  if (g.state === 'lost') return opened;
  let covered = 0;
  for (const o of g.open) covered += 1 - o;
  g.state = covered === g.field.mines ? 'won' : 'playing';
  return opened;
}

// Dig a covered tile; on an open number with that many pins around it, dig the rest of its neighbours.
// Returns the tiles that opened (empty if nothing happened or it was a mine).
export function dig(g, i) {
  if (isOver(g) || g.pins[i]) return [];
  if (!g.field) { g.field = makeField(g.size, g.seed, i); return openTiles(g, [i]); }
  if (!g.open[i]) return openTiles(g, [i]);
  const near = neighbours(g.size.cols, g.size.rows)[i];
  const rest = near.filter((c) => !g.open[c] && !g.pins[c]);
  if (!g.field.near[i] || !rest.length || near.filter((c) => g.pins[c]).length !== g.field.near[i]) return [];
  return openTiles(g, rest);
}

export function pin(g, i) {
  if (isOver(g) || g.open[i] || !g.field) return false;
  g.pins[i] ^= 1;
  return true;
}

export function hint(g) {
  if (isOver(g) || !g.field) return null;
  const h = nextSafe(g.field, g.open);
  if (h) g.hints++;
  return h;
}

const bits = (a) => Array.from(a).join('');
export const pack = (g) => (g.field ? { seed: g.seed, start: g.field.start, open: bits(g.open), pins: bits(g.pins), state: g.state, hit: g.hit, ms: Math.round(g.ms), hints: g.hints, tries: g.tries } : null);

// A saved game, or null if it doesn't fit its field (edited, damaged, or from another version).
export function unpack(mode, s) {
  const size = SIZES[MODES[mode]?.size], n = size ? size.cols * size.rows : 0;
  const ok = (v) => typeof v === 'string' && v.length === n && /^[01]+$/.test(v);
  const whole = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  if (!size || !s || typeof s !== 'object' || typeof s.seed !== 'string' || s.seed.length > 60 || !whole(s.start, 0, n - 1) || !ok(s.open) || !ok(s.pins)) return null;
  if (!whole(s.ms, 0, 1e9) || !whole(s.hints, 0, 1e6) || !whole(s.tries, 1, 1e6) || !whole(s.hit, -1, n - 1) || !['ready', 'playing', 'won', 'lost'].includes(s.state)) return null;
  const g = newGame(mode, s.seed, s.start);
  g.open = Uint8Array.from(s.open, Number);
  g.pins = Uint8Array.from(s.pins, Number);
  Object.assign(g, { state: s.state, hit: s.hit, ms: s.ms, hints: s.hints, tries: s.tries });
  let covered = 0;
  for (let i = 0; i < n; i++) {
    if (g.open[i] && (g.field.isMine[i] || g.pins[i])) return null;
    covered += 1 - g.open[i];
  }
  if ((g.state === 'won') !== (covered === g.field.mines) || (g.state === 'lost') !== (g.hit >= 0 && g.field.isMine[g.hit] === 1)) return null;
  return g;
}

export const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

// Days in a row with the daily field cleared. Days are YYYY-MM-DD; clearing the same day twice counts once.
const dayNumber = (day) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86400000);
export function addToStreak(streak, day) {
  if (streak && streak.last >= day) return streak;
  const next = streak && dayNumber(day) - dayNumber(streak.last) === 1;
  return { last: day, count: next ? streak.count + 1 : 1 };
}
export const streakNow = (streak, day) => (streak && [0, 1].includes(dayNumber(day) - dayNumber(streak.last)) ? streak.count : 0);

export const STORE_KEY = 'clear-field.v1';
export function readStore(raw) {
  const out = { mode: 'daily', games: {}, best: {}, streak: null };
  let v;
  try { v = JSON.parse(raw); } catch { return out; }
  if (!v || typeof v !== 'object') return out;
  if (typeof v.mode === 'string' && Object.hasOwn(MODES, v.mode)) out.mode = v.mode;
  for (const m of Object.keys(MODES)) {
    if (v.games?.[m]) out.games[m] = v.games[m]; // checked by unpack when opened
    if (Number.isInteger(v.best?.[m]) && v.best[m] > 0) out.best[m] = v.best[m];
  }
  const s = v.streak;
  if (s && /^\d{4}-\d{2}-\d{2}$/.test(s.last) && Number.isInteger(s.count) && s.count > 0) out.streak = { last: s.last, count: s.count };
  return out;
}
