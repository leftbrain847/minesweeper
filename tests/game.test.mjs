import { test } from 'node:test';
import assert from 'node:assert';
import { MODES, neighbours } from '../src/field.mjs';
import { addToStreak, again, clock, dailyGame, dig, hint, isOver, minesLeft, newGame, pack, pin, readStore, streakNow, unpack } from '../src/game.mjs';

const mineOf = (g) => g.field.isMine.indexOf(1);
function clear(g) { while (!isOver(g)) dig(g, hint(g).tile); return g; }

test('the first dig is safe wherever it lands', () => {
  for (let i = 0; i < 63; i++) { const g = newGame('small', `a${i}`); assert.ok(dig(g, i).length > 1); assert.equal(g.state, 'playing'); }
});

test('following hints clears every mode', () => {
  for (const m of Object.keys(MODES)) {
    const g = newGame(m, 'x'); dig(g, 30); clear(g);
    assert.equal(g.state, 'won'); assert.ok(g.hints > 0);
  }
  assert.equal(clear(dailyGame('2026-12-31')).state, 'won');
});

test('digging a mine loses; the same field can be tried again', () => {
  const g = dailyGame('2026-12-31'), m = mineOf(g);
  dig(g, m);
  assert.equal(g.state, 'lost'); assert.equal(g.hit, m);
  assert.deepEqual(dig(g, 0), []); assert.equal(pin(g, 0), false); assert.equal(hint(g), null);
  const b = again(g);
  assert.deepEqual(b.field.isMine, g.field.isMine); assert.equal(b.state, 'ready');
});

test('pins protect a tile and count down', () => {
  const g = dailyGame('2026-12-31'), m = mineOf(g), left = minesLeft(g);
  assert.ok(pin(g, m)); assert.equal(minesLeft(g), left - 1);
  assert.deepEqual(dig(g, m), []); assert.notEqual(g.state, 'lost');
  pin(g, m); assert.equal(minesLeft(g), left);
});

test('a number with all its pins digs the rest; a wrong pin loses', () => {
  const g = newGame('small', 'chord'); dig(g, 31);
  const near = neighbours(7, 9);
  const i = [...g.open.keys()].find((k) => g.open[k] && g.field.near[k] && near[k].some((c) => !g.open[c] && !g.field.isMine[c]));
  assert.deepEqual(dig(g, i), [], 'nothing without pins');
  const bad = unpack('small', pack(g));
  for (const c of near[i]) if (g.field.isMine[c]) pin(g, c);
  assert.ok(dig(g, i).length > 0); assert.notEqual(g.state, 'lost');
  const mines = near[i].filter((c) => bad.field.isMine[c]), wrong = near[i].find((c) => !bad.open[c] && !bad.field.isMine[c]);
  for (const c of mines.slice(1)) pin(bad, c);
  pin(bad, wrong); dig(bad, i);
  assert.equal(bad.state, 'lost');
});

test('a saved game comes back; a damaged one is dropped', () => {
  const g = newGame('large', 'save'); dig(g, 70); pin(g, mineOf(g)); g.ms = 1234.6;
  const p = JSON.parse(JSON.stringify(pack(g)));
  const back = unpack('large', p);
  assert.deepEqual(back.open, g.open); assert.deepEqual(back.pins, g.pins); assert.equal(back.ms, 1235); assert.equal(back.state, 'playing');
  assert.equal(pack(newGame('small', 'z')), null);
  for (const bad of [null, 5, {}, { ...p, open: '1' }, { ...p, open: '1'.repeat(130) }, { ...p, state: 'won' }, { ...p, state: 'lost' }, { ...p, ms: -1 }, { ...p, start: 999 }, { ...p, seed: 7 }]) assert.equal(unpack('large', bad), null);
  assert.equal(unpack('small', p), null);
  assert.equal(unpack('huge', p), null);
});

test('store, clock and streak', () => {
  for (const raw of [null, '', 'x', '3', '{"mode":"toString","best":{"small":"fast"},"streak":{"last":"soon","count":2}}']) assert.deepEqual(readStore(raw), { mode: 'daily', games: {}, best: {}, streak: null });
  assert.equal(readStore('{"mode":"large","best":{"large":900}}').best.large, 900);
  assert.equal(clock(0), '0:00'); assert.equal(clock(102999), '1:42');
  let s = addToStreak(null, '2026-12-31'); s = addToStreak(s, '2026-12-31'); assert.equal(s.count, 1);
  s = addToStreak(s, '2027-01-01'); assert.equal(s.count, 2);
  assert.equal(streakNow(s, '2027-01-02'), 2); assert.equal(streakNow(s, '2027-01-03'), 0);
  assert.equal(addToStreak(s, '2027-01-05').count, 1);
});

test('a loss that opened tiles over a wrong pin still comes back after a reload', () => {
  let seen = 0;
  for (let k = 0; k < 400; k++) {
    const g = newGame('small', `buried${k}`); dig(g, 31);
    for (const i of [...g.open.keys()].filter((t) => g.open[t] && g.field.near[t])) {
      const b = unpack('small', pack(g)), near = neighbours(7, 9), rest = near[i].filter((c) => !b.open[c]);
      const blank = rest.find((c) => !b.field.near[c] && !b.field.isMine[c]);
      if (blank === undefined) continue;
      const wrong = rest.filter((c) => c !== blank && !b.field.isMine[c]).slice(0, b.field.near[i]);
      if (wrong.length !== b.field.near[i]) continue;
      for (const c of wrong) pin(b, c);
      dig(b, i);
      if (b.state !== 'lost') continue;
      seen++;
      assert.ok(unpack('small', pack(b)), 'dropped');
    }
  }
  assert.ok(seen > 5, `only ${seen} cases`);
});

test('trying again keeps count of hints and tries; a win leaves no mines', () => {
  const g = dailyGame('2026-12-31'); hint(g); dig(g, mineOf(g));
  const b = again(g);
  assert.equal(b.hints, 1); assert.equal(b.tries, 2);
  assert.equal(minesLeft(clear(b)), 0);
  assert.equal(addToStreak({ last: '2027-01-01', count: 3 }, '2026-12-31').count, 3, 'finishing an older day late changes nothing');
});
