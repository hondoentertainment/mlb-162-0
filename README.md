# 162-0

Draft MLB legends across random franchises and decades, fill nine positions, and chase a perfect **162-0** season.

**Play:** [162-amber.vercel.app](https://162-amber.vercel.app)  
**Repo:** [github.com/hondoentertainment/mlb-162-0](https://github.com/hondoentertainment/mlb-162-0)  
**Roadmap:** [ROADMAP.md](./ROADMAP.md)  
**Top teams:** [TEAMS.md](./TEAMS.md) — strongest One Franchise locks and the franchise-decades you want to spin

## Modes

- **Classic** — stats on, team/decade skips, undo last pick, local leaderboard (140+ wins)
- **Diamond IQ** — blind draft (no stats, tiers or HOF badges), undo last pick
- **Salary Cap** — $240M soft cap; tier + HOF set salaries; undo last pick
- **One Franchise** — lock a club, spin decades only; undo last pick
- **Era Lock** — lock a decade, spin franchises only; two team skips, no decade skips
- **Ironman** — Classic rules with no safety net: no skips, no redraws, no undo
- **Daily Challenge** — same UTC-seeded spins, no skips or undo, global board via `/api/daily`, streak tracking
- **Challenge a friend** — shareable `/c/CODE` links, identical spins, no skips or undo

The **Encyclopedia** searches the pool (hide stats to practice Diamond IQ). Every batting and pitching line is a franchise-decade total from the [SABR Lahman Baseball Database](https://sabr.org/lahman-database/) (CC BY-SA 3.0), through the 2025 season.

Each spin lists every player from that franchise and decade — 1,800+ unique names, and every club era can field a full starting nine (C through SP) plus bench. Fits sit on top, Hall of Famers first; filter by an open position when the list is long. A player can only be drafted once, even if he appears in several team-eras — those names stay visible and marked. Empty legal pools redraw automatically in the relaxed modes (not a skip). Daily, Challenge, and Ironman never grant a redraw.

**The House** is a computer manager who drafts every Daily and Challenge on the same seed, so there is always a score to beat, even on an empty board. It takes the strongest legal pick each round and never looks ahead. The draft screen shows its record, the result says who won, and Career keeps your Daily record against it.

Missed a Daily? Once its board has closed, Home (after today's Daily) and Career offer it again as a challenge with the same spins. Replays never count toward the streak.

Challenge codes have a rematch board. Daily and Challenge boards take an optional display name (this device only). Every finished season is stored in a local season log. Share cards show the starting nine and, for Challenge, the code.

Every finished season breaks down where the wins came from, scoring each roster slot against your roster average. It also shows the best nine that could be found in the spins you were dealt (record only in Challenge, because codes get replayed; not shown in Salary Cap).

An unfinished draft survives a refresh: Home offers to resume it, and an unfinished Daily continues instead of restarting.

## Season balance

`src/game/simulate.ts` turns a roster into wins. `src/game/calibration.test.ts` plays seeded drafts and fails if the grades drift out of reach. Over 3,000 seeded drafts:

| Drafting | Median wins | 140+ | 162-0 |
|---|---|---|---|
| Random legal picks | 62 | 0% | 0% |
| The House: strongest pick every round | 112 | 12% | 1.7% |
| Best nine found in hindsight | 139 | 49% | 9.7% |

## Career

Local career stats, a season log, a 14-day Daily history, daily streaks, and unlockable achievements live on the Career screen (this device only). Dynasty and Perfection celebrate on the result screen. Browsers that can install the PWA get an Add to Home Screen tip.

## Local

```bash
npm install
npm run dev
```

```bash
npm test          # Vitest unit tests
npm run lint      # oxlint
npm run test:e2e  # Playwright (builds + preview)
npm run test:all  # unit + e2e
```

PRs and pushes to `main` run lint, unit tests, and Chromium e2e via GitHub Actions.

## Player pool

`npm run players` rebuilds `src/data/players.ts` from the catalogs in `scripts/`, taking stats from a pinned copy of the Lahman CSVs. For a new season, point `DATABANK_MIRRORS` in `scripts/lahman.mjs` at the new release and run it again. A test fails if a listed player never appeared for that club in that decade.

## Global daily board

Uses [Vercel Blob](https://vercel.com/docs/storage/vercel-blob). Production needs `BLOB_READ_WRITE_TOKEN` (created when you add a Blob store to the project). Without it, Daily still plays locally; the global board returns unavailable.

Clients submit their **draft order**, not a score. `/api/daily` replays those picks against the day's seed, rejects any pick that was not legally available in the round it was taken, and computes the record itself. Each entry is its own blob so concurrent submissions cannot overwrite one another. The first run a device posts for a day stands. If the board cannot be reached, the run waits on the device and is sent again on the next visit, until the board closes.

Vercel runs `api/` as plain Node ES modules without bundling, so relative imports there, and in everything they import, need a `.js` extension. `tsconfig.api.json` turns a missing one into a build error.

## Link previews

`/api/og` renders the Open Graph image with [`@vercel/og`](https://vercel.com/docs/og-image-generation). Challenge links point at `/c/CODE`, which serves a preview containing the code before redirecting into the app.

## Stack

Vite · React · TypeScript · Vercel serverless (`api/`) · PWA · client-only game logic

Fan-made. Not affiliated with MLB.
