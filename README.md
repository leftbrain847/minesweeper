# Clear Field

A minesweeper-style puzzle in one self-contained page, built so you never have to guess.

- Every board is checked by a solver before you see it: reasoning alone clears it.
- **Today** is one shared board a day, the same for everyone, with a streak. Small, Medium and Large are endless.
- **Hint** rings a tile you can work out is safe and marks the numbers to look at. It only uses what you can see.
- Tap to dig, hold (or right-click, or F) to pin, tap a satisfied number to dig around it. Games are saved on the device.

## Run
```
node scripts/build.mjs        # writes dist/clear-field.html and demo/tile.html (Node 22+, no dependencies)
```
Open `dist/clear-field.html` in any browser. Nothing is loaded or sent.

## Test
```
node --test
```

## Deployed
- Live: https://leftbrain847.github.io/november_sprint/2026-12-31-clear-field.html (after the first refresh)
- Day snapshot: `snapshots/2026-12-31 - Clear Field.html` (public) (frozen; never edited)
- Living version: none yet; the first later change creates `live/Clear Field.html`
- Homepage picture and clip: `demo/tile.html`, the same page playing one fixed board, played by `demo/clip.json`

## Ship a sprint day
Set `project` in `sprint.config.json`, then freeze the day's page:
```
node scripts/snapshot.mjs <page.html>            # private
node scripts/snapshot.mjs <page.html> --public   # opts in to the public sprint site
```
Commit `snapshots/` and merge the PR to `main` the same day, before midnight ET: the index's nightly refresh reads only `main`, so a snapshot left in an open PR is a lost day. Then prove it landed from an index_engine checkout: `python tools/check_day.py OWNER/REPO --project "Project" --public` must say `OK`. Public pages still have to pass the refresh's UAT and secret scan.

After the day, changes refresh the living version instead (never a new snapshot):
```
node scripts/snapshot.mjs <page.html> --live    # live/<Project>.html; the homepage tile opens it
```
