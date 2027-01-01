import { test } from 'node:test';
import assert from 'node:assert';
import { SIZES, dailySeed, dailyStart, dayKey, makeField, neighbours, nextSafe, randomFrom, solvable, spread } from '../src/field.mjs';

const FIELDS = 150;
const some = (size, k) => makeField(size, `t${k}`, Math.floor(randomFrom(`s${k}`)() * size.cols * size.rows));

for (const [name, size] of Object.entries(SIZES)) {
  test(`${name}: every field is clearable by logic, with a clear start and all its mines`, () => {
    for (let k = 0; k < FIELDS; k++) {
      const f = some(size, k);
      assert.ok(solvable(f));
      assert.equal(f.isMine.reduce((a, b) => a + b, 0), f.mines);
      assert.equal(f.mines, size.mines, 'no mine was given up');
      assert.equal(f.near[f.start], 0);
      assert.equal(f.isMine[f.start], 0);
      for (let i = 0; i < f.near.length; i++) assert.equal(f.near[i], neighbours(f.cols, f.rows)[i].filter((c) => f.isMine[c]).length);
    }
  });

  test(`${name}: a hint is always there, always safe, and never peeks at covered tiles`, () => {
    for (let k = 0; k < 40; k++) {
      const f = some(size, k), rand = randomFrom(`play${k}`), open = new Uint8Array(f.near.length);
      spread(f, open, f.start);
      for (;;) {
        const covered = [...open.keys()].filter((i) => !open[i]), safe = covered.filter((i) => !f.isMine[i]);
        if (!safe.length) break;
        // what the player can't see is scrambled: the answer must not change
        const blind = { ...f, isMine: null, near: f.near.map((v, i) => (open[i] ? v : 9)) };
        const h = nextSafe(blind, open);
        assert.ok(h, 'stuck');
        assert.equal(f.isMine[h.tile], 0);
        assert.equal(open[h.tile], 0);
        assert.ok(h.why.every((w) => open[w]));
        assert.ok(h.total || h.why.length, 'says where to look');
        // digs in any order, lucky ones included, never leave the player needing a guess
        spread(f, open, rand() < 0.5 ? h.tile : safe[Math.floor(rand() * safe.length)]);
      }
    }
  });
}

test('the daily field is the same everywhere and never changes', () => {
  const size = SIZES.medium, seed = dailySeed('2026-12-31'), start = dailyStart(size, seed);
  const mines = [...makeField(size, seed, start).isMine].join('');
  assert.equal(`${start}:${BigInt(`0b${mines}`).toString(36)}`, '30:49mjdkl7fnmkkf9brb5s');
  assert.notDeepEqual(makeField(size, seed, start).isMine, makeField(size, dailySeed('2027-01-01'), start).isMine);
});

test('a year of daily fields is ready quickly', () => {
  const size = SIZES.medium;
  for (let d = 0; d < 365; d++) {
    const seed = dailySeed(dayKey(new Date(2027, 0, 1 + d)));
    assert.equal(makeField(size, seed, dailyStart(size, seed)).mines, size.mines);
  }
});

test('a field that needs a guess is turned down', () => {
  // one row, start at the left: 1 then two covered tiles, one of them a mine. Nothing tells them apart with mines = 1 behind a wall.
  const isMine = Uint8Array.from([0, 0, 1, 1, 0, 0]);
  const f = { cols: 6, rows: 1, mines: 2, start: 0, isMine, near: Uint8Array.from([0, 1, 1, 1, 1, 0]) };
  assert.equal(solvable(f), false);
});
