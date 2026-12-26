# Working on Pitwall

Rules for coding agents and contributors. [ARCHITECTURE.md](ARCHITECTURE.md) describes the code, [CONTRIBUTING.md](CONTRIBUTING.md) the contribution process, [docs/METHOD.md](docs/METHOD.md) the statistics and [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) the service terms. When a document and the code disagree, check the code and its tests, then fix the document in the same change.

## Before you start

- Check the branch. Pitwall 3 is a rewrite: do not port patches or architecture notes from 2.x without checking them against this tree.
- Keep changes focused. Read the known gaps in ARCHITECTURE.md before building on that code.
- Do not commit, push, tag or publish unless asked. **Pushing a `v<version>` tag publishes a desktop release.**
- On G14, Sim and MacBook, record free disk space before building or testing. Afterwards remove only this run's `target/`, `dist/`, `build/`, temporary dependencies, caches, scratch clones or worktrees and test outputs. Preserve existing work. Verify free space returns to the baseline, allowing for the final app and files that are still needed.
- Never use GitHub Actions macOS runners. Ask Arthur once before using the MacBook via T3. Build and test there, upload to GitHub only within the approved scope, then clean up and verify free space as above. Preserve signing keys and any app Arthur asked to keep installed.

## Commands

Use Node.js 22.13 or newer and run `npm ci` first.

```sh
npm run dev            # http://localhost:5173, without the production CSP
npm run check          # lint, format check, unit tests, types, notices, build
npm run format         # rewrites files, Markdown included
npm run build          # required before the browser tests: they serve dist/
npm run test:e2e -- --project=chromium
```

`npm run check` stops at the first failure and writes `dist/`. Its build step also regenerates `web/public/THIRD_PARTY_NOTICES.txt`. Browser tests need `npx playwright install chromium firefox webkit` once.

Run one unit test file with:

```sh
node --experimental-transform-types --disable-warning=ExperimentalWarning --test tests/zone.test.ts
```

## Rules that protect the forecast

1. **Missing is `null`, never 0.** A rain total needs every hour of its period. A centre that lacks an hour is `rainIncomplete`, not dry. Use `rainSign` to choose between rain, dry and unknown; never compare vote counts in a component.
2. **An hour is named by its start, in epoch milliseconds UTC.** Temperature and wind are the values at that start; rain is what falls during the hour.
3. **Move only what the service reports for the preceding hour.** For Open-Meteo that is rain and gusts, not temperature, wind speed or direction. Check each new field separately.
4. **An old forecast says less.** Pass the fetch time through `freshness` before drawing a conclusion, and show nothing dry or wet once it has expired.
5. **Store °C, m/s, mm and degrees (wind from).** Convert units in the adapter on the way in and through `UnitFormat` on the way out.
6. **One vote per forecasting centre.** Pass the track to `centreOf`, because the centre of MET Norway depends on the place. Never average wind directions as plain numbers.
7. **Track time comes from `zone.ts` and `format.ts`.** Never use the computer time zone, and never add 24 hours to reach the next local day: use `addDays`, then `zonedTime`.
8. **Failures are fixed text.** Throw `ServiceError`; never show a raw error, URL or service response.
9. **No idle polling.** The one-minute clock in `App.tsx` makes no requests. A new timer that does needs a product decision and an update to docs/DATA_SOURCES.md.

## Weather service pitfalls

- **Open-Meteo** omits the zone from its times. Request `timezone=UTC` and parse with `time(value, true)`. Request `wind_speed_unit=ms`. A request for several places costs several calls.
- **MET Norway** gives rain for the hour ahead. Keep only `next_1_hours`; do not divide 6-hour blocks. It is excluded from the Android app by its terms.
- **Bright Sky, FMI and GeoSphere** stamp rain at the end of the hour. Bright Sky sends wind in km/h; GeoSphere sends wind as two components.
- **SMHI** marks missing values with 9999. Use rain only from intervals of exactly one hour.
- **DMI** sends kelvin and a running rain total. A falling total is a new model run, so that hour is missing. Check the returned grid point: it may be far away.
- **NWS** sends units and ISO durations with each layer. Sharing rain totals evenly over their hours is a documented exception. Only follow grid links to `api.weather.gov`.
- **RainViewer** sends seconds, not milliseconds. Accept tiles only from its own hosts.

Services change. Confirm units, timestamps and terms in their current documentation, and save a small answer as a fixture. Tests must never call a live service.

## Where a change belongs

- Service formats: `web/src/lib/providers/`. Statistics: `stats.ts`. Rain outlook and alert: `rain-outlook.ts`. Strategy timeline: `strategy.ts`. Fetch state and caches: `use-data.ts`. Views: `web/src/components/`.
- Keep `web/src/lib/` free of React, except `use-data.ts`, `use-outline.ts` and `settings.tsx`.
- Use relative imports with the `.ts` or `.tsx` extension. Node runs the unit tests directly, so the `@/` alias and JSX do not work there.
- A new forecast service also needs entries in `sources.ts` (with its hourly rain range only when its documentation gives one), `providers/index.ts`, `credits.ts`, the CSP in `scripts/start.mjs`, `e2e/fixtures.ts` and docs/DATA_SOURCES.md. A source that needs a key must be optional and off by default.
- Keep `npm audit` at zero. Read "Dependency overrides" in CONTRIBUTING.md before you update a package named there.
- Pitwall is free. Several sources allow only non-commercial use, so do not add income or a paid service.
- Do not change storage keys, `desktop/app-identity.json` (profile and port 4185) or the Android app ID without a migration. Users would seem to lose their tracks.

## Focused checks

Run the matching files while working, then `npm run check` before handing over.

- **Adapters, HTTP and radar list:** `providers`, `http`, `fetching`.
- **Time zones and weekends:** `zone`, `sessions`. Cover both clock changes, east and west of UTC, plus a zone that changes at midnight.
- **Combination, rain map and outlines:** `stats`, `session`, `dashboard`. Cover all hours, some hours, no value and a real 0.0 mm.
- **Rain outlook, timeline and ageing:** `rain-outlook`, then `e2e/rain.spec.ts`.
- **History and CSV:** `history`, `export`. Cover 29 February and weekends that start on 1 or 2 January.
- **Tracks, storage and units:** `tracks`, `sessions`, `units`.
- **React, caching or offline behaviour:** `npm run build`, then the browser tests. For the phone layout add `--project=mobile`.
- **Desktop source app:** `npm run build`, `npx install-electron --no`, then `npx playwright test --config playwright.desktop.config.ts`.
- **Desktop package on Windows:** `npm run desktop:dir`, then `npm run desktop:smoke`. On a Mac, the smoke test expects the universal app from `npm run desktop:mac`.
- **Updater:** `updates`. **Android:** `npm run android:apk`, with JDK 21 and the Android SDK.

For a bug, write a test that fails first. In the handover, name the checks you ran and those you could not.
