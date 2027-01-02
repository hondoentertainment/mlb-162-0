# 162-0 — Product Roadmap

Fan-made MLB draft-and-sim browser game. Draft nine legends across franchises and decades, simulate a 162-game season, chase perfection.

**Live:** [162-amber.vercel.app](https://162-amber.vercel.app)  
**Repo:** [github.com/hondoentertainment/mlb-162-0](https://github.com/hondoentertainment/mlb-162-0)  
**Top teams:** [TEAMS.md](./TEAMS.md)

---

## Vision

A sticky, shareable baseball IQ game: fast rounds, strong identity, daily ritual, and friend challenges — without accounts unless a feature truly needs them.

---

## Shipped

### v1.0 — Core loop

| Feature                           | Status | Notes                         |
| --------------------------------- | ------ | ----------------------------- |
| Classic draft (spin → pick → sim) | Done   | Stats, tiers, HOF badges      |
| Diamond IQ (blind draft)          | Done   | Stats hidden                  |
| Daily Challenge (UTC seed)        | Done   | One attempt / day, local save |
| Local Classic leaderboard (140+)  | Done   | `localStorage`                |
| Season reveal + result card       | Done   | Grades, strengths/weaknesses  |
| Share text                        | Done   | Clipboard                     |
| How to play                       | Done   | In-app                        |
| Player pool + franchises/decades  | Done   | Large historical set          |

### v1.1 — Viral & modes

| Feature             | Status | Notes                                                                         |
| ------------------- | ------ | ----------------------------------------------------------------------------- |
| PNG share card      | Done   | Share / download                                                              |
| Deeper player pool  | Done   | 1,800+ unique names; every franchise-decade fields a starting nine plus bench |
| Global Daily board  | Done   | `/api/daily` + Vercel Blob                                                    |
| Salary Cap mode     | Done   | $240M soft cap                                                                |
| One Franchise mode  | Done   | Lock club, decade spins                                                       |
| PWA install         | Done   | `vite-plugin-pwa`                                                             |
| Unit tests (Vitest) | Done   | Sim, grades, salary, career                                                   |
| Playwright E2E      | Done   | Desktop + mobile projects                                                     |

### v1.2 — Retention (this release)

| Feature                | Status | Notes                                 |
| ---------------------- | ------ | ------------------------------------- |
| Career stats           | Done   | Seasons, best/avg wins, by mode       |
| Daily streak           | Done   | Consecutive UTC days                  |
| Achievements / badges  | Done   | 16 unlocks, result + Career screen    |
| Challenge a friend     | Done   | Shareable codes / `#c=` links         |
| Career screen          | Done   | Stats + achievement gallery           |
| Season log (all games) | Done   | Local record of every finished season |

---

## Next up

### v1.3 — Polish & fairness (this slice)

| #   | Feature                            | Priority | Complexity | Why                                                                           |
| --- | ---------------------------------- | -------- | ---------- | ----------------------------------------------------------------------------- |
| N1  | Draft undo (last pick)             | High     | Low        | Done — relaxed modes only; off in Daily/Challenge/Ironman                     |
| N2  | Empty-pool auto-respin UX          | High     | Low        | Done — clear copy + auto-respin (not a skip); no-redraw modes never offer one |
| N3  | Result confetti / grade motion     | Medium   | Low        | Done — Dynasty+ burst + grade pop; honors reduced motion                      |
| N4  | Install / “Add to Home Screen” tip | Medium   | Low        | Done — native prompt + iOS Share copy; dismiss persists                       |
| N5  | Accessibility pass                 | Medium   | Medium     | Done — reduced motion, focus-visible, skip link                               |
| N6  | CI workflow (lint + unit + e2e)    | High     | Low        | Done — oxlint, Vitest, desktop + mobile e2e                                   |
| N7  | Competitive integrity              | High     | Medium     | Done — one player per roster; daily runs verified server-side                 |
| N8  | Link previews + analytics          | High     | Medium     | Done — `/api/og`, `/c/CODE` share route, Vercel Analytics                     |
| N9  | Ship less JS up front              | Medium   | Medium     | Done — player table code-split; initial JS 121 kB → 79 kB gzip                |

### v1.4 — Deeper daily / social

| #   | Feature                                 | Priority | Complexity | Why                                               |
| --- | --------------------------------------- | -------- | ---------- | ------------------------------------------------- |
| S1  | Daily history (last 14 days local)      | High     | Low        | Done — 14-day strip on Home + Career              |
| S2  | Challenge rematch board (same code)     | Medium   | Medium     | Done — `/api/challenge-board` + result/home board |
| S3  | Anonymous display names on global daily | Medium   | Medium     | Done — optional handle, no account                |
| S4  | “Yesterday’s top 10” archive            | Low      | Medium     | Done — Yesterday tab on Leaderboards              |
| S5  | Share card with challenge code badge    | Medium   | Low        | Done — starting-nine grid + code pill             |

### v1.5 — New modes & content

| #   | Feature                             | Priority | Complexity | Why                                           |
| --- | ----------------------------------- | -------- | ---------- | --------------------------------------------- |
| M1  | Era Lock (single decade)            | High     | Medium     | Done — lock a decade, spin franchises only    |
| M2  | Ironman (no skips, Classic rules)   | Medium   | Low        | Done — no skips, redraws, or undo             |
| M3  | Expansion: DH or RP slot            | Medium   | High       | Changes sim + pool                            |
| M4  | Player encyclopedia / search        | Low      | Medium     | Done — search + blind-stats practice          |
| M5  | Pool metadata pass (more HOF flags) | Medium   | Medium     | Done — generate-time HOF name list            |
| M6  | Source stats from a real dataset    | High     | Medium     | Done — Lahman/Databank franchise-decade lines |

### v2.0 — Platform (later)

| #   | Feature                                 | Priority | Complexity | Why                     |
| --- | --------------------------------------- | -------- | ---------- | ----------------------- |
| P1  | Optional accounts (sync career)         | Medium   | High       | Cross-device streaks    |
| P2  | Native wrappers / store listing         | Low      | High       | Distribution            |
| P3  | Live events / seasonal themes           | Low      | Medium     | Retention campaigns     |
| P4  | Advanced sim (park factors, era adjust) | Low      | High       | Depth for hardcore fans |

### v1.6 — A reachable 162-0

| Feature                           | Status | Notes                                                                                 |
| --------------------------------- | ------ | ------------------------------------------------------------------------------------- |
| Rebalanced win curve              | Done   | 140+ and 162-0 were out of reach in a normal draft; now guarded by a calibration test |
| Stats through 2025                | Done   | Every line sourced; players listed with the wrong club or decade replaced             |
| Best nine in hindsight            | Done   | Result screen                                                                         |
| Draft survives a refresh          | Done   | Daily continues instead of restarting                                                 |
| Daily posts survive going offline | Done   | Kept on the device and sent again                                                     |

---

## Principles

1. **No account until sync hurts** — local-first; Blob only for global daily.
2. **Same spins = fair fight** — Daily and Challenge never grant skips.
3. **Share is the growth loop** — text + PNG + challenge links.
4. **Modes remix the same diamond** — don’t invent parallel games.
5. **Legal clarity** — fan-made disclaimer stays visible.

---

## Suggested build order (after Lahman + encyclopedia)

1. Reassess accounts only if sync requests spike
2. DH/RP expansion only if the nine-slot diamond feels thin

---

## Metrics to watch (manual / analytics later)

- Daily completion rate
- Challenge link opens → finishes
- Career return visits (streak > 1)
- Share card downloads / copies
- PWA install acceptance
