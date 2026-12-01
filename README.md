# PerfScope

A web performance analyzer: enter a URL, get a real Lighthouse audit (Core
Web Vitals, page weight, opportunities) rendered as a dashboard.

```
Log in / sign up → Enter URL → backend launches headless Chrome → Lighthouse
audits the page → metrics extracted → saved to the database → dashboard
```

## Architecture

- **`src/`** — React + TypeScript frontend (Vite). Calls `POST /api/analyze`
  and renders the result (`src/lib/analyze.ts`, `src/pages/Results.tsx`).
- **`server/`** — Express backend. `server/lighthouse.ts` launches a local
  headless Chrome via `chrome-launcher` and runs a Lighthouse performance
  audit against the requested URL/device; `server/mapLighthouse.ts` maps the
  raw Lighthouse report into the `PerformanceResult` shape the frontend
  expects (`src/types/performance.ts`).
- **Accounts & storage** — `server/auth.ts` (scrypt password hashing, session
  tokens in an httpOnly cookie) and `server/db.ts` (SQLite via Node's built-in
  `node:sqlite`, stored in `data/perfscope.db`). Every analysis is saved with
  its extracted metrics and full report; `/reports/:id` reopens a saved one,
  and the sidebar lists your recent reports.
- In dev, Vite proxies `/api/*` to the backend (`vite.config.ts`) so the
  frontend can just `fetch("/api/analyze")`.

No external API or API key is required — analysis runs against a real local
Chrome install.

## Requirements

- Node.js 22.13+ (for the built-in `node:sqlite`)
- Google Chrome or Chromium installed locally (auto-detected; override with
  `CHROME_PATH` if it's in a non-standard location)

## Development

```bash
npm install
npm run dev        # runs the Vite dev server (5173) and the API (3001) together
```

Other scripts:

- `npm run dev:client` / `npm run dev:server` — run just one side
- `npm run build` — typecheck (`tsc -b`) + production frontend build
- `npm run lint` — oxlint
- `npm run preview` — preview the production build
- `npm run validate -- [--desktop] <url> ...` — checks PerfScope's scores against Google
  PageSpeed Insights for a list of sites and reports how often they agree (needs
  `PAGESPEED_API_KEY`)

## Score accuracy

PerfScope, Chrome DevTools and PageSpeed Insights all use the same Lighthouse score formula.
Scores differ because each tool tests on a different machine in a different place:

- **CPU**: Lighthouse slows every machine down by the same 4×, so a fast laptop still runs the
  page's JavaScript faster than Google's test servers. TBT and LCP come out better there.
- **Location**: PSI tests from Google's data centers. PerfScope and DevTools test from your own
  network. The site's server may be closer to one of them.
- **Run-to-run noise**: one Lighthouse run commonly moves by about 5 points. PSI and DevTools
  show one run. PerfScope shows the median of 5 runs and drops runs taken while the machine or
  network was slowed down.

With `PAGESPEED_API_KEY` set, every report has a **Score check against Google** card. It shows
Google's score for the same page next to PerfScope's, compares each metric, and explains the
gap using the numbers both tests recorded. A gap of up to ±5 points is normal.

### Environment variables (backend)

| Variable              | Purpose                                                              |
| ---------------------- | ---------------------------------------------------------------------- |
| `PORT`                | Backend port (default `3001`)                                          |
| `CHROME_PATH`         | Path to a specific Chrome/Chromium executable                          |
| `CHROME_NO_SANDBOX`   | Set to `1` to add `--no-sandbox` (needed in most containers/CI)        |
| `CHROME_PROFILES_DIR` | Where per-run Chrome profiles are written (default: OS temp dir)       |
| `DATABASE_PATH`       | SQLite database file (default: `data/perfscope.db`)                    |

Try the sample report from the analyzer page (no backend call) if you want
to see the dashboard without running a live audit.
