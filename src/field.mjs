// The field: sizes, seeded layout, and the promise that logic alone clears it. Pure (no DOM).

export const SIZES = {
  small: { label: 'Small', cols: 7, rows: 9, mines: 9 },
  medium: { label: 'Medium', cols: 9, rows: 12, mines: 18 },
  large: { label: 'Large', cols: 10, rows: 13, mines: 24 },
};
export const MODES = { daily: { label: 'Today', size: 'medium' }, small: { label: 'Small', size: 'small' }, medium: { label: 'Medium', size: 'medium' }, large: { label: 'Large', size: 'large' } };
export const LAYOUT = { triesPerCount: 3000 }; // layouts to try before giving up one mine, so making a field always ends

// Seeded numbers from integer maths only, so a seed gives every phone the same field.
export function randomFrom(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NEIGHBOURS = new Map();
export function neighbours(cols, rows) {
  const key = `${cols}x${rows}`;
  if (!NEIGHBOURS.has(key)) {
    NEIGHBOURS.set(key, Array.from({ length: cols * rows }, (_, i) => {
      const x = i % cols, y = (i - x) / cols, out = [];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if ((dx || dy) && nx >= 0 && ny >= 0 && nx < cols && ny < rows) out.push(ny * cols + nx);
      }
      return out;
    }));
  }
  return NEIGHBOURS.get(key);
}

// Opens `from`, spreading through tiles with nothing next to them. Returns the newly opened tiles, nearest first.
export function spread(field, open, from) {
  if (open[from]) return [];
  const near = neighbours(field.cols, field.rows), out = [from];
  open[from] = 1;
  for (let k = 0; k < out.length; k++) {
    if (field.near[out[k]]) continue;
    for (const n of near[out[k]]) if (!open[n]) { open[n] = 1; out.push(n); }
  }
  return out;
}

// One round of reasoning from what is visible: open numbers, and mines already worked out. Reads `near` only where a
// tile is open. Returns Maps of tile -> the numbers that show it (TOTAL stands for the mine total). Simplest rule first:
//   1. a number is used up, or has exactly enough covered tiles left (the mine total counts as a number too)
//   2. two numbers compared: if B needs as many more mines than A as it has tiles of its own, those are mines and A's own tiles are safe
//   3. the same comparison against the mine total
export const TOTAL = -1;
export function reason(field, open, known) {
  const { cols, rows, mines } = field, near = neighbours(cols, rows), n = cols * rows;
  const safe = new Map(), mine = new Map();
  const mark = (map, cells, why) => { for (const c of cells) if (!map.has(c)) map.set(c, why); };
  const found = () => safe.size + mine.size > 0;
  const rule = new Map();
  const all = { left: mines, cells: [] };
  for (let i = 0; i < n; i++) {
    if (known[i]) all.left--;
    else if (!open[i]) all.cells.push(i);
    if (!open[i] || !field.near[i]) continue;
    const cells = near[i].filter((c) => !open[c] && !known[c]);
    if (cells.length) rule.set(i, { cells, left: field.near[i] - near[i].filter((c) => known[c]).length });
  }
  const simple = (r, why) => {
    if (r.left === 0) mark(safe, r.cells, why);
    else if (r.left === r.cells.length) mark(mine, r.cells, why);
  };
  for (const [i, r] of rule) simple(r, [i]);
  simple(all, [TOTAL]);
  if (found()) return { safe, mine };
  const compare = (a, b, why) => {
    const bOnly = b.cells.filter((c) => !a.cells.includes(c));
    if (b.left - a.left !== bOnly.length) return;
    mark(mine, bOnly, why);
    mark(safe, a.cells.filter((c) => !b.cells.includes(c)), why);
  };
  for (const [i, a] of rule) {
    const x = i % cols, y = (i - x) / cols;
    for (let by = Math.max(0, y - 2); by <= Math.min(rows - 1, y + 2); by++) for (let bx = Math.max(0, x - 2); bx <= Math.min(cols - 1, x + 2); bx++) {
      const j = by * cols + bx;
      if (j !== i && rule.has(j)) compare(a, rule.get(j), [i, j]);
    }
  }
  if (found()) return { safe, mine };
  for (const [i, r] of rule) { compare(all, r, [i, TOTAL]); compare(r, all, [i, TOTAL]); }
  return { safe, mine };
}

// The next tile that can be shown safe from what is visible, or null. Mines worked out on the way are not reported.
export function nextSafe(field, open) {
  const known = new Uint8Array(field.cols * field.rows);
  for (;;) {
    const { safe, mine } = reason(field, open, known);
    if (safe.size) { const [tile, why] = safe.entries().next().value; return { tile, why: why.filter((w) => w !== TOTAL), total: why.includes(TOTAL) }; }
    if (!mine.size) return null;
    for (const c of mine.keys()) known[c] = 1;
  }
}

export function solvable(field) {
  const n = field.cols * field.rows, open = new Uint8Array(n), known = new Uint8Array(n);
  let opened = spread(field, open, field.start).length;
  while (opened < n - field.mines) {
    const { safe, mine } = reason(field, open, known);
    if (!safe.size && !mine.size) return false;
    for (const c of mine.keys()) known[c] = 1;
    for (const c of safe.keys()) opened += spread(field, open, c).length;
  }
  return true;
}

export function layout({ cols, rows, mines }, start, rand) {
  const near = neighbours(cols, rows), clear = new Set([start, ...near[start]]);
  const spots = Array.from({ length: cols * rows }, (_, i) => i).filter((i) => !clear.has(i));
  const isMine = new Uint8Array(cols * rows);
  for (let k = 0; k < mines; k++) {
    const j = k + Math.floor(rand() * (spots.length - k));
    [spots[k], spots[j]] = [spots[j], spots[k]];
    isMine[spots[k]] = 1;
  }
  return { cols, rows, mines, start, isMine, near: Uint8Array.from(near, (ns) => ns.reduce((s, c) => s + isMine[c], 0)) };
}

// Same seed, size and start tile: same field, always clearable without a guess.
export function makeField(size, seed, start) {
  const rand = randomFrom(`${seed}@${start}`);
  for (let mines = size.mines; ; mines--) {
    for (let t = 0; t < LAYOUT.triesPerCount; t++) {
      const field = layout({ ...size, mines }, start, rand);
      if (solvable(field)) return field;
    }
  }
}

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dailySeed = (day) => `daily:${day}`;
// The daily field comes with its first tile open, one in from the edge at least, so everyone starts from the same place.
export function dailyStart(size, seed) {
  const rand = randomFrom(seed);
  const x = 1 + Math.floor(rand() * (size.cols - 2)), y = 1 + Math.floor(rand() * (size.rows - 2));
  return y * size.cols + x;
}
