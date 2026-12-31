<div align="center">

# 🧪 Recipely Tests

**End-to-end tests for [Recipely](https://github.com/Recipely-Team/recipely), run against the live product.**

![Playwright](https://img.shields.io/badge/Playwright-2EAD33?style=for-the-badge&logo=playwright&logoColor=white)
![Maestro](https://img.shields.io/badge/Maestro-native%20e2e-6b5bd2?style=for-the-badge)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)

</div>

## What it covers

| Surface | How | Command |
|---|---|---|
| 🔐 **Backend, direct** | Every `/api/v1` service through the AES-256-GCM envelope, as a server-to-server caller | `npm run test:backend:direct` |
| 📱 **Backend, as the app** | The same requests with the mobile app's headers | `npm run test:backend:mobile` |
| 🖥️ **Web** | `recipely.net` in desktop Chromium, Firefox and WebKit | `npm run test:web` |
| 📐 **Device emulation** | The web build on iPhone, Pixel and iPad viewports | `npm run test:mobile` |
| 🤖 **Native** | The installed app on a real simulator or emulator, with Maestro | `npm run maestro` |

Every service is checked **from the app's side and as a direct backend call**, the two axes the report groups results by.

## Install

```bash
cd recipely-tests
npm install
npx playwright install        # chromium, firefox, webkit
```

Optional config — everything defaults to **production**; copy `.env.example` to
`.env` only to override targets or to enable deeper tests:

```bash
cp .env.example .env
# RECIPELY_API_AES_KEY  → set the real backend key to decrypt /api/v1 responses
# RECIPELY_TEST_EMAIL / RECIPELY_TEST_PASSWORD → enable the authed happy paths
```

## Run

```bash
npm test                  # everything (backend + web + mobile emulation)
npm run test:backend      # API — every service, both Direct + Mobile axes
npm run test:backend:direct   # API — server-to-server axis only
npm run test:backend:mobile   # API — mobile-app-headers axis only
npm run test:web          # desktop chromium + firefox + webkit
npm run test:mobile       # iPhone (WebKit) + Pixel (Chromium) + iPad
npm run test:iphone       # iPhone emulation only
npm run test:android      # Pixel/Chromium emulation only
npm run test:headed       # visible browser
npm run test:ui           # Playwright UI mode
npm run report            # last HTML report

# Real native mobile (Maestro — see maestro/README.md)
npm run maestro           # all native flows on the connected device
npm run maestro:ios
npm run maestro:android
npm run android:tour -- --create   # before every app release: every screen, every way to create

# Real iOS Simulator visual smoke of the web build (Safari + screenshot)
npm run ios:sim
```

### The login budget

Production allows **30 credential requests (login, register, reset) per 5 minutes per
IP**. One backend run spends about 25 of them — the auth spec under both backend
projects, plus the one shared login every spec reuses — and each Maestro sign-in
spends another. A second full run within five minutes, or a run right after a batch
of Maestro flows, fails the auth spec with `429 Too Many Requests`: the limiter
working, not the API breaking. Wait five minutes and run again.

### Against a local build

Build the app for dev and serve the folder from one local address that also
forwards `/api` to the dev API, so there is no cross-origin call:

```bash
# in recipely
APP_VARIANT=development EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:8089 \
  npx expo export --clear --platform web --output-dir /tmp/recipely-dev
# here, once something serves that folder on :8089
RECIPELY_WEB_URL=http://127.0.0.1:8089 RECIPELY_API_URL=https://dev-api.recipely.net npm run test:web
```

`--clear` matters: without it the bundle can keep the production API address from an
earlier build. The "Helmet security headers" test needs the deployed site.

### Ads and AI

- **No live ads.** `helpers/network.ts` blocks the ad servers before the first page
  opens; an automated view of a real ad is invalid traffic. Call `prepareNetwork(page)`
  first in any new browser spec.
- **Almost no AI.** The paid round-trips are behind their `RECIPELY_*_E2E` flags. The one
  exception is the comment test: the server checks each new comment with a model that has a
  small daily quota, so it runs once, and is skipped with a reason when the quota is spent.

## Reference

<details>
<summary><b>Reports</b></summary>

Two reports are produced on every run, both in English:

- **`playwright-report/recipely-report.html`** — a custom, self-contained
  dashboard grouped by **surface** (Direct / Mobile / Web) and then by
  **service**, with a pass-rate donut, summary cards, per-test rows, inline
  error details, and quick All/Failed/Passed/Skipped filters. Open it directly
  in any browser.
- **`playwright-report/index.html`** — the stock Playwright report (traces,
  screenshots, videos for failures).

</details>

<details>
<summary><b>Shared test account and dated writes</b></summary>

The authed specs share one account. `global-setup.ts` logs it in once per run
and the workers read that session from `test-results/.session.json`; parallel
logins used to queue behind password hashing and time out.

`sessions.spec.ts` renews and then ends that login's refresh token, once per run.
The access token the other specs use is not affected.

The meal plan and diary write to dated, account-wide stores, so each backend
project writes only inside its own far-future month (`helpers/calendar.ts`:
direct = March 2031, mobile = May 2031) and clears it afterwards. The shopping
list's writes (including the account-wide "clear checked") run once, on
`backend-direct`. Contract checks on model-backed routes (fridge ideas, meal
parse) stop at validation, but the AI rate limiter still counts them, so they
also run once.

</details>

<details>
<summary><b>App flow under test</b></summary>

```
(unauthenticated) ──► /login ──► Sign in ─┬─ invalid ─► inline error
                          │               └─ valid ───► /recipes feed
                          ├─► Create account ─► /register
                          └─► Forgot password ─► reset request

Backend:  /health (plain)  ·  /privacy /terms (HTML)  ·  /api/v1/** (AES-GCM envelope)
```

</details>

<details>
<summary><b>Device matrix (responsive / visual)</b></summary>

`tests/matrix/device-matrix.spec.ts` opens every guest screen (onboarding, login,
register, forgot password, the feed, a recipe detail, chefs, games, about, privacy) on 13
device shapes (`helpers/device-matrix.ts`): iPhone SE / 15 Pro Max, Pixel 7, Galaxy
Z Fold 5 folded (344×882) and unfolded (690×829), Surface Duo single (540×720) and
spanned (1114×720), iPad Mini, iPad Pro 11 landscape, Galaxy Tab S4, and desktop
1280 / 1440 / 1920 — under Chromium, WebKit and Firefox (desktop only).

It fails on page-level horizontal overflow, visible content past the viewport
edge (horizontal scrollers exempt), pointer targets under 24×24 CSS px on touch
devices (WCAG 2.2 AA 2.5.8; inline text links exempt) and the error screen, and it
saves a full-page screenshot per (engine, device, route) to
`test-results/matrix/<engine>/<device>/` for visual review.

```bash
# against a local build of the app (npm run build:web in recipely, served on :8089)
RECIPELY_PROXY_API=1 RECIPELY_WEB_URL=http://127.0.0.1:8089 npm run test:matrix
# against the deployed site
npm run test:matrix
```

`RECIPELY_PROXY_API=1` makes the API calls from Node and answers with the page's
origin allowed — a local origin is not one the API's CORS accepts.

</details>

<details>
<summary><b>Projects (Playwright)</b></summary>

| Project            | Engine    | Surface                  | Stands in for            |
|--------------------|-----------|--------------------------|--------------------------|
| `backend-direct`   | none      | API (HTTP + envelope)    | server-to-server caller  |
| `backend-mobile`   | none      | API (HTTP + envelope)    | the React Native app     |
| `desktop-chromium` | Chromium  | Web / desktop            | Chrome / Edge            |
| `desktop-firefox`  | Firefox   | Web / desktop            | Firefox                  |
| `desktop-webkit`   | WebKit    | Web / desktop            | Safari (macOS)           |
| `mobile-iphone`    | WebKit    | Mobile emulation         | iPhone 13 / iOS Safari   |
| `mobile-pixel`     | Chromium  | Mobile emulation         | Pixel 7 / Android Chrome |
| `tablet-ipad`      | WebKit    | Tablet emulation         | iPad                     |

> Every file under `tests/backend/` runs under **both** `backend-direct` and
> `backend-mobile`, so the same assertions cover the direct-call and the
> mobile-app axes.

</details>

<details>
<summary><b>Test files</b></summary>

| File | Surface | Covers |
|------|---------|--------|
| `tests/backend/health.spec.ts`        | backend | `/health` + `/health/ready`, plain-JSON (no envelope), HEAD, latency. |
| `tests/backend/static-pages.spec.ts`  | backend | `/privacy`, `/terms` HTML + content, Helmet security headers, root 404. |
| `tests/backend/envelope.spec.ts`      | backend | AES-GCM round-trip, fresh IV, tamper + wrong-key rejection, non-envelope body rejected. |
| `tests/backend/auth.spec.ts`          | backend | Login, register (+ conflict), verify, resend, forgot/reset password, social — happy + error paths. |
| `tests/backend/taxonomy.spec.ts`      | backend | Cuisines/categories shape, localization, auth enforcement. |
| `tests/backend/recipes.spec.ts`       | backend | List/pagination, validation, **create→read→view→update→delete** lifecycle. |
| `tests/backend/me.spec.ts`            | backend | `/me` profile, `/me/recipes`, idempotent profile PATCH, bio validation. |
| `tests/backend/favorites.spec.ts`     | backend | Favorite → appears in `/me/favorites` → unfavorite round-trip. |
| `tests/backend/likes.spec.ts`         | backend | Like → `likeCount` reflects it → unlike restores it. |
| `tests/backend/comments.spec.ts`      | backend | Add → list → like → unlike → delete a comment; empty-body validation. |
| `tests/backend/community-safety.spec.ts` | backend | Cooked photo add → list → remove; report rules; block → hidden from the feed → unblock. |
| `tests/backend/drafts.spec.ts`        | backend | Upsert → get by id → list → latest → delete; UUID validation. |
| `tests/backend/users.spec.ts`         | backend | Public profile, user recipes, self-follow rule, auth enforcement. |
| `tests/backend/notifications.spec.ts` | backend | Inbox list, read-all, device-token register, platform validation. |
| `tests/backend/ai.spec.ts`            | backend | generate/import/refine **contract only** (auth + validation, no model invoked). |
| `tests/backend/security.spec.ts`      | backend | Every protected route → encrypted 401; bogus JWT; encrypted 404; CORS/Helmet. |
| `tests/web/landing.spec.ts`           | web     | Login surface renders (brand, fields, CTA, social, sign-up). |
| `tests/web/auth.spec.ts`              | web     | Empty-field gate, invalid-credentials error, valid login (gated). |
| `tests/web/navigation.spec.ts`        | web     | login ↔ register ↔ forgot-password, deep links. |
| `tests/web/responsive.spec.ts`        | web     | No horizontal overflow, form usable, CTA in-viewport on every device. |
| `tests/backend/live-imports.spec.ts`  | backend | **Live, gated `RECIPELY_IMPORT_E2E=1`**: Instagram/TikTok/Facebook/YouTube/Pinterest/web imports (platform, handle, link, groups), 3-min refusal, photo + PDF file import. |
| `tests/backend/live-lifecycle.spec.ts`| backend | **Live, gated `RECIPELY_LIFECYCLE_E2E=1`**: private → publish → unpublish, web-import copyright gate, photos + `mediaCount`, nutrition + focus sweeps, devices + 429. |
| `tests/web/live-detail.spec.ts`       | web     | **Live, gated `RECIPELY_UI_E2E=1`** (desktop-chromium + mobile-iphone, tr-TR): nutrition heading + 100 g/serving switch, difficulty, photo counter/thumbs, empty-photo state, import screen, x.com refusal. |
| `maestro/flows/*.yaml`                | native  | Login smoke, auth navigation, invalid login, authed browse. |

**Non-destructive by design.** Authenticated mutation tests create their own
disposable resource (a throwaway recipe or a random-UUID draft) and delete it in
a `finally` block, so the production database is left exactly as found. The
expensive AI endpoints are contract-tested only and never actually invoke a
model. Authenticated specs **skip with a clear reason** unless the real AES key
+ test account are configured.

`helpers/recipely.ts` is the web/mobile **Page Object**. `helpers/envelope.ts`
re-implements the app's AES-256-GCM wire format with Node `crypto`;
`helpers/api.ts` wraps a Playwright `APIRequestContext` to encrypt requests and
decrypt response envelopes. `helpers/config.ts` centralises targets + `.env`.

</details>

<details>
<summary><b>The encrypted backend (<code>/api/v1</code>)</b></summary>

Every `/api/v1` request body and **every** response — including errors — is an
AES-256-GCM envelope (`{ payload, iv }`) keyed by a secret shared with the
backend. The suite always verifies the **wire format** and the server-side
**handshake**. To decrypt real data responses (e.g. assert the catalog array, or
the full login error body), set `RECIPELY_API_AES_KEY` to the real backend key;
otherwise those assertions fall back to verifying the envelope/error contract
and are clearly annotated.

</details>

<details>
<summary><b>Live runs against dev</b></summary>

The gated specs cost worker time and model calls, so a plain `npm test` skips them. Run them against dev with
`RECIPELY_API_URL=https://dev-api.recipely.net RECIPELY_WEB_URL=https://app-recipely-dev.web.app` plus the gate
(`RECIPELY_AI_E2E`, `RECIPELY_IMPORT_E2E`, `RECIPELY_LIFECYCLE_E2E`, `RECIPELY_UI_E2E`). `dev.recipely.net`
sits behind Cloudflare Access, which a test browser cannot pass. Backend live specs run on `backend-direct`
only (`--workers=1`). Everything they create is deleted through owner APIs, except device rows (no delete endpoint).

</details>

<details>
<summary><b>Reporters</b></summary>

`reporters/html-reporter.ts` writes the English dashboard described above
(`playwright-report/recipely-report.html`), grouped by surface → service.

`reporters/claude-reporter.ts` prints, at the end of every run, a list of failed
tests — each with a copy-paste `claude "…"` command that starts Claude fixing
that test/selector, plus one **bulk** command for all failures. Also written to
`test-results/failures.md` (Markdown table) and `test-results/failures.json`.

</details>

<details>
<summary><b>Notes</b></summary>

- **No `testID`s** in the app: selectors use accessibility roles, visible i18n
  text, and input placeholders. Locale is pinned to **en-US**.
- **Real backend**: web/native invalid-login tests perform genuine (failing)
  auth round-trips. They're harmless but can trip rate limiting if hammered —
  lower `WORKERS` if you see 429s.
- **Mobile vs. emulation**: Playwright mobile projects run the *web* build under
  a device profile. True native coverage lives in `maestro/`.

</details>
