// The homepage's picture and clip: the real page playing one fixed field by its own reasoning.
// Bundled only into demo/tile.html, never into the real page.
import { nextSafe, reason } from './field.mjs';

export const DEMO = { mode: 'medium', seed: 'homepage', start: 58, opening: 5, everyMs: 420, restMs: 2200 };

// What a careful player does next: pin a mine they have worked out, else dig the next safe tile.
export function demoMove(g) {
  const { mine } = reason(g.field, g.open, g.pins);
  for (const c of mine.keys()) if (!g.pins[c]) return { pin: c };
  const next = nextSafe(g.field, g.open);
  return next ? { dig: next.tile } : null;
}
