# CLAUDE.md

End-to-end tests for Recipely: Playwright (backend API, web, mobile-web device matrix) and Maestro
(native flows, `maestro/`). A separate repo from the app; it tests the deployed stacks.

## Commands

- `npm run check` — typecheck, lint, and `playwright test --list` (every spec loads). Offline; CI runs it.
- `npm run test:backend` / `test:web` / `test:mobile` / `npm test` — live runs (see README).
- `npm run report` — the last HTML report.

## Rules

- **Defaults point at production** (`helpers/config.ts`). Live work goes against dev:
  `RECIPELY_API_URL=https://dev-api.recipely.net`, `RECIPELY_WEB_URL=https://app-recipely-dev.web.app`.
- Specs that cost model calls are gated: `RECIPELY_AI_E2E=1`, `RECIPELY_ASSISTANT_E2E=1`. A skip is not a pass.
- `.env` holds the AES key and the test account — never print, commit or paste it. `.env.example` lists the keys.
- CI never gets secrets and never runs live specs.
- A new wait uses a web-first assertion (`await expect(locator).toBeVisible()`), not `networkidle`
  or a fixed timeout; the existing ones are lint warnings to fix one spec at a time.
