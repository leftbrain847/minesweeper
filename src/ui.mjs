// The page: draws the field, turns taps into digs and pins, keeps the clock and the saved games.
import { MODES, SIZES, dailySeed, dayKey, neighbours } from './field.mjs';
import { STORE_KEY, again, clock, dailyGame, dig, addToStreak, hint, isOver, minesLeft, newGame, pack, pin, readStore, streakNow, unpack } from './game.mjs';
import { DEMO, demoMove } from './demo.mjs';

const UI = {
  holdMs: 340, moveCancelPx: 12, maxTile: 54, gap: 0.06, round: 0.2,
  openMs: 190, openDelayMs: 22, hintMs: 6000, sureMs: 2600, tickMs: 250,
  colours: {
    light: { tile: '#7f8d9b', tileEdge: '#6c7987', open: '#e9e7e1', pin: '#b8663f', mine: '#3a3a40', hit: '#b04a3a', ring: '#1d1d1f', numbers: ['', '#2f6672', '#7d5a14', '#7a3f72', '#4c6420', '#9a3d22', '#3d4f8f', '#1d1d1f', '#5b5751'] },
    dark: { tile: '#55626f', tileEdge: '#434e59', open: '#1f1f23', pin: '#d9875c', mine: '#c9c9cf', hit: '#d4604d', ring: '#ececec', numbers: ['', '#86c1cd', '#dcb25c', '#d597cb', '#aecb7a', '#ee9274', '#9fb0ee', '#ececec', '#b3aea6'] },
  },
};
const TEXT = {
  ready: 'Dig anywhere. The first tile is always safe.',
  daily: 'Same field for everyone today.',
  playing: '',
  won: (g) => `Field clear in ${clock(g.ms)}${g.hints ? `, ${g.hints} hint${g.hints > 1 ? 's' : ''}` : ''}`,
  lost: 'That was a mine.',
  hint: 'Ringed tile is safe. See the marked numbers.',
  hintTotal: 'Ringed tile is safe. Count all the mines left.',
  hintBoth: 'Ringed tile is safe. Use the mark and mines left.',
  needDig: 'Dig a tile first.',
};

const $ = (id) => document.getElementById(id);
const canvas = $('board'), ctx = canvas.getContext('2d');
const calm = matchMedia('(prefers-reduced-motion: reduce)'), darkMode = matchMedia('(prefers-color-scheme: dark)');
let store = readStore(read()), game, tool = 'dig', tile = 30, cursor = -1, shown = null, opening = new Map(), frame = 0;
let runningFrom = null, sureTimer = 0, hintTimer = 0, press = null;

function read() { try { return localStorage.getItem(STORE_KEY); } catch { return null; } }
function save() {
  const p = pack(game);
  if (p) store.games[game.mode] = { ...p, ms: Math.round(elapsed()) }; else delete store.games[game.mode];
  try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch { /* private mode: play on without saving */ }
}

// The clock runs from the first dig, and stops while the page or the game is out of sight.
const elapsed = () => game.ms + (runningFrom === null ? 0 : performance.now() - runningFrom);
function stopClock() { game.ms = elapsed(); runningFrom = null; }
function startClock() { if (runningFrom === null && game.state === 'playing' && !document.hidden && !$('help').open) runningFrom = performance.now(); }

function load(mode, g) {
  if (game) { stopClock(); save(); }
  store.mode = mode;
  const saved = g ? null : unpack(mode, store.games[mode]);
  const current = saved && (mode !== 'daily' || saved.seed === dailySeed(dayKey())) ? saved : null;
  game = g ?? current ?? (mode === 'daily' ? dailyGame(dayKey()) : freshGame(mode));
  cursor = -1; opening.clear(); clearHint(); unsure();
  setTool('dig');
  fit(); startClock(); save(); refresh();
}
const replay = () => (game.mode === 'daily' && game.seed !== dailySeed(dayKey()) ? dailyGame(dayKey()) : again(game)); // past midnight, Today moves on
const freshGame = (mode) => newGame(mode, `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

function fit() {
  const { cols, rows } = game.size, room = $('stage').getBoundingClientRect(), dpr = Math.min(3, devicePixelRatio || 1);
  tile = Math.max(16, Math.min(UI.maxTile, Math.floor(Math.min(room.width / cols, room.height / rows))));
  canvas.style.width = `${tile * cols}px`; canvas.style.height = `${tile * rows}px`;
  canvas.width = tile * cols * dpr; canvas.height = tile * rows * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  draw();
}

const box = (i, grow = 0) => {
  const x = (i % game.size.cols) * tile, y = Math.floor(i / game.size.cols) * tile, g = tile * UI.gap;
  return [x + g - grow, y + g - grow, tile - 2 * g + 2 * grow, tile - 2 * g + 2 * grow];
};
function block(b, fill, edge, scale = 1) {
  const [x, y, w, h] = b, s = (1 - scale) / 2;
  ctx.beginPath(); ctx.roundRect(x + w * s, y + h * s, w * scale, h * scale, tile * UI.round * scale);
  if (edge) { ctx.fillStyle = edge; ctx.fill(); ctx.beginPath(); ctx.roundRect(x + w * s, y + h * s, w * scale, h * scale * 0.93, tile * UI.round * scale); }
  ctx.fillStyle = fill; ctx.fill();
}
function ring(i, colour, width) {
  ctx.beginPath(); ctx.roundRect(...box(i, -width / 2), tile * UI.round); ctx.lineWidth = width; ctx.strokeStyle = colour; ctx.stroke();
}
function dot(i, colour, size, hole) {
  const [x, y, w, h] = box(i);
  ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, w * size, 0, Math.PI * 2);
  if (hole) ctx.arc(x + w / 2, y + h / 2, w * hole, 0, Math.PI * 2, true);
  ctx.fillStyle = colour; ctx.fill();
}

function draw() {
  const c = UI.colours[darkMode.matches ? 'dark' : 'light'], g = game, now = performance.now(), lost = g.state === 'lost';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `650 ${Math.round(tile * 0.52)}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  let moving = false;
  for (let i = 0; i < g.open.length; i++) {
    if (g.open[i]) {
      block(box(i), c.open);
      const k = g.field.near[i], [x, y, w, h] = box(i);
      if (k) { ctx.fillStyle = c.numbers[k]; ctx.fillText(k, x + w / 2, y + h / 2 + tile * 0.03); }
      const left = opening.has(i) ? 1 - (now - opening.get(i)) / UI.openMs : 0;
      if (left > 0) { block(box(i), c.tile, c.tileEdge, Math.min(1, left)); moving = true; } else opening.delete(i);
      continue;
    }
    const mine = g.field?.isMine[i], pinned = g.pins[i];
    block(box(i), i === g.hit && lost ? c.hit : c.tile, c.tileEdge);
    if (pinned || (g.state === 'won' && mine)) dot(i, c.pin, 0.27);
    if (lost && mine && !pinned) dot(i, i === g.hit ? '#fff' : c.mine, 0.28, 0.13);
    if (lost && pinned && !mine) { // a pin that was wrong
      const [x, y, w, h] = box(i); ctx.beginPath(); ctx.moveTo(x + w * 0.2, y + h * 0.2); ctx.lineTo(x + w * 0.8, y + h * 0.8); ctx.moveTo(x + w * 0.8, y + h * 0.2); ctx.lineTo(x + w * 0.2, y + h * 0.8);
      ctx.lineWidth = Math.max(2, tile * 0.08); ctx.strokeStyle = c.ring; ctx.stroke();
    }
  }
  if (shown) { ring(shown.tile, c.ring, Math.max(3, tile * 0.1)); for (const w of shown.why) ring(w, c.pin, Math.max(2, tile * 0.06)); }
  if (cursor >= 0 && document.activeElement === canvas) ring(cursor, c.pin, Math.max(2, tile * 0.08));
  if (moving && !frame) frame = requestAnimationFrame(() => { frame = 0; draw(); });
}

function refresh(message) {
  const g = game, daily = g.mode === 'daily', over = isOver(g);
  $('left').textContent = minesLeft(g);
  $('time').textContent = clock(elapsed());
  $('third-label').textContent = daily ? 'Streak' : 'Best';
  $('third').textContent = daily ? streakNow(store.streak, dayKey()) : store.best[g.mode] ? clock(store.best[g.mode]) : '–';
  const text = message ?? (g.state === 'won' ? TEXT.won(g) : g.state === 'ready' && daily ? TEXT.daily : TEXT[g.state]);
  if ($('status').textContent !== text) $('status').textContent = text;
  for (const b of $('modes').children) b.setAttribute('aria-pressed', String(b.dataset.mode === g.mode));
  $('tools').hidden = over; $('result').hidden = !over;
  $('retry').hidden = g.state !== 'lost';
  $('share').hidden = !(g.state === 'won' && daily);
  $('next').textContent = daily ? 'Play another' : 'New board';
  $('next').hidden = daily && g.state === 'lost';
  $('new').textContent = daily ? 'Restart' : 'New';
  canvas.setAttribute('aria-label', `${MODES[g.mode].label} field, ${g.size.cols} by ${g.size.rows}, ${minesLeft(g)} mines left. Arrow keys move, Enter digs, F pins.`);
  draw();
}

function clearHint() { clearTimeout(hintTimer); shown = null; }
function unsure() { clearTimeout(sureTimer); sureTimer = 0; }
function setTool(t) { tool = t; for (const b of [$('dig'), $('pin')]) b.setAttribute('aria-pressed', String(b.id === t)); }

function act(i, how) {
  if (isOver(game)) return;
  clearHint(); unsure();
  if (how === 'pin' && !game.open[i]) {
    const ok = pin(game, i); save(); refresh(ok ? undefined : TEXT.needDig); return;
  }
  const was = game.state, opened = dig(game, i);
  if (!opened.length && game.state === was) { refresh(); return; }
  startClock();
  if (isOver(game)) stopClock();
  if (!calm.matches) {
    const { cols } = game.size, now = performance.now();
    for (const t of opened) opening.set(t, now + UI.openDelayMs * Math.max(Math.abs((t % cols) - (i % cols)), Math.abs(Math.floor(t / cols) - Math.floor(i / cols))));
  }
  if (game.state === 'won') {
    if (game.mode === 'daily') store.streak = addToStreak(store.streak, game.seed.slice(dailySeed('').length));
    else if (!game.hints && game.tries === 1 && game.ms < (store.best[game.mode] ?? Infinity)) store.best[game.mode] = Math.max(1, Math.round(game.ms));
  }
  save(); refresh();
}

// Taps: dig on release, pin on hold (or the other way round with Pin chosen). Sliding off cancels.
const at = (e) => {
  const r = canvas.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / tile), y = Math.floor((e.clientY - r.top) / tile);
  return x >= 0 && y >= 0 && x < game.size.cols && y < game.size.rows ? y * game.size.cols + x : -1;
};
const endPress = () => { clearTimeout(press?.timer); press = null; };
let pointer = ''; // a touch hold also raises contextmenu on some phones: only a mouse's counts
canvas.addEventListener('pointerdown', (e) => {
  pointer = e.pointerType;
  if (press || e.button > 0 || e.ctrlKey) { endPress(); return; } // a second finger cancels
  const i = at(e);
  if (i < 0) return;
  cursor = -1;
  press = { id: e.pointerId, i, x: e.clientX, y: e.clientY, timer: setTimeout(() => { press = null; act(i, tool === 'dig' ? 'pin' : 'dig'); }, UI.holdMs) };
});
addEventListener('pointermove', (e) => { if (press?.id === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) > UI.moveCancelPx) endPress(); });
addEventListener('pointerup', (e) => { if (press?.id === e.pointerId) { const { i } = press; endPress(); act(i, tool); } });
addEventListener('pointercancel', endPress);
canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); if (pointer === 'mouse') { const i = at(e); if (i >= 0) act(i, 'pin'); } });
canvas.addEventListener('keydown', (e) => {
  const { cols, rows } = game.size, step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  const key = e.key.toLowerCase();
  if (!step && !['enter', ' ', 'f'].includes(key)) return;
  e.preventDefault();
  if (cursor < 0) cursor = game.field?.start ?? Math.floor(rows / 2) * cols + Math.floor(cols / 2);
  else if (step) cursor = Math.min(rows - 1, Math.max(0, Math.floor(cursor / cols) + step[1])) * cols + Math.min(cols - 1, Math.max(0, (cursor % cols) + step[0]));
  if (!step) act(cursor, key === 'f' ? 'pin' : 'dig'); else draw();
});
canvas.addEventListener('focus', draw); canvas.addEventListener('blur', draw);

for (const [mode, m] of Object.entries(MODES)) {
  const b = document.createElement('button');
  b.type = 'button'; b.dataset.mode = mode; b.textContent = m.label;
  b.addEventListener('click', () => { if (game.mode !== mode) load(mode); });
  $('modes').append(b);
}
$('dig').addEventListener('click', () => setTool('dig'));
$('pin').addEventListener('click', () => setTool('pin'));
$('hint').addEventListener('click', () => {
  clearHint(); unsure();
  shown = hint(game);
  if (!shown) { refresh(game.field ? undefined : TEXT.needDig); return; }
  hintTimer = setTimeout(() => { clearHint(); refresh(); }, UI.hintMs);
  save(); refresh(!shown.total ? TEXT.hint : shown.why.length ? TEXT.hintBoth : TEXT.hintTotal);
});
$('new').addEventListener('click', () => {
  if (game.state === 'playing' && !sureTimer) { // a second tap confirms, so a slip doesn't lose the field
    $('new').textContent = 'Sure?';
    sureTimer = setTimeout(() => { sureTimer = 0; refresh(); }, UI.sureMs);
    return;
  }
  load(game.mode, game.mode === 'daily' ? replay() : freshGame(game.mode));
});
$('retry').addEventListener('click', () => load(game.mode, replay()));
$('next').addEventListener('click', () => (game.mode === 'daily' ? load('medium') : load(game.mode, freshGame(game.mode))));
$('share').addEventListener('click', async () => {
  const text = `Clear Field, ${game.seed.slice(dailySeed('').length)}: ${clock(game.ms)}, ${game.hints || 'no'} hint${game.hints === 1 ? '' : 's'}${game.tries > 1 ? `, try ${game.tries}` : ''}`;
  try {
    if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); refresh('Result copied'); }
  } catch (e) { if (e?.name !== 'AbortError') refresh('Sharing isn\'t available here'); }
});
$('help-open').addEventListener('click', () => { stopClock(); $('help').showModal(); });
$('help').addEventListener('close', startClock);
$('help').addEventListener('click', (e) => { if (e.target === $('help')) $('help').close(); });

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { endPress(); stopClock(); save(); return; }
  if (game.mode === 'daily' && game.state !== 'playing' && game.seed !== dailySeed(dayKey())) load('daily'); else startClock();
});
addEventListener('pagehide', () => { stopClock(); save(); });
darkMode.addEventListener('change', draw);
new ResizeObserver(fit).observe($('stage'));
setInterval(() => { if (runningFrom !== null) $('time').textContent = clock(elapsed()); }, UI.tickMs);

if (typeof demoMove === 'function') {
  const fresh = () => { load(DEMO.mode, newGame(DEMO.mode, DEMO.seed, DEMO.start)); for (let k = 0; k < DEMO.opening; k++) play(); };
  const play = () => { const m = demoMove(game); if (m) act(m.pin ?? m.dig, m.pin === undefined ? 'dig' : 'pin'); };
  const loop = () => { const over = isOver(game); if (over) fresh(); else play(); setTimeout(loop, isOver(game) ? DEMO.restMs : DEMO.everyMs); };
  fresh(); setTimeout(loop, DEMO.everyMs);
} else load(store.mode);
