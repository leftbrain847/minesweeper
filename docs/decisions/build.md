# Build and design

- **Name and look (2026-12-31).** Game rules are free to use; another game's look and name may not be. So: our own title, flat slate tiles, round pins, ring-shaped mines and our own number colours. Don't add grey bevelled tiles, a face button, red LED counters, or the classic flag and mine icons.
- **No guessing.** `makeField` in `src/field.mjs` redraws a layout until `solvable` clears it from the start tile. The solver uses three rules (one number, two numbers compared, the mine total), so a board never needs anything harder.
- **Hints can't cheat.** They run the same rules on open tiles only. A test scrambles the covered tiles and expects the same answer.
- **Daily board.** Seeded by the local date with integer maths, so every phone gets the same one. A test pins one day's layout: changing the generator or the medium size changes every daily board, so do that knowingly.
- **Demo page.** `demo/tile.html` is the real page playing itself (`src/demo.mjs`), used only for the homepage picture and clip. A test checks it matches the source.
