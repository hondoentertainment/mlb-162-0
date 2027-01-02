# AGENTS.md

Guidelines and local verification commands for contributors and coding agents working in `mlb-162-0`.

## Package Manager & Runtime

- Node.js: `22` (`>=22.12.0`, matches `.github/workflows/ci.yml`)
- Package manager: `npm` (`npm ci` installs dependencies and activates Husky git hooks via `prepare`)

## Local Verification Commands (CI Parity)

Run these commands locally before pushing to match `.github/workflows/ci.yml`:

| Check        | Command                                     |
| ------------ | ------------------------------------------- |
| Format check | `npm run format:check`                      |
| Auto-format  | `npm run format`                            |
| Lint         | `npm run lint`                              |
| Unit tests   | `npm test`                                  |
| Typecheck    | `npx tsc -b` (also runs in `npm run build`) |
| Build        | `npm run build`                             |
| E2E tests    | `npx playwright test` (desktop + mobile)    |

## Pre-commit Hooks

- Husky runs `.husky/pre-commit`, which executes `npx lint-staged`.
- Staged TypeScript/JavaScript files are formatted with Prettier and checked with `oxlint`.
- Other staged files supported by Prettier are formatted automatically.
- Do not bypass hooks with `--no-verify` unless explicitly requested.
