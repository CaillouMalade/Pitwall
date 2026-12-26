# Architecture

Pitwall is a React app with no backend. The browser, desktop and Android versions share the same interface and call public weather services directly. Rules for changing it are in [AGENTS.md](AGENTS.md).

This page describes the code as it is. Planned work belongs in issues or pull requests; confirmed defects are listed under [Known gaps](#known-gaps).

## Data flow

```text
Track + enabled services
  -> use-data.ts          caches, refresh, saved forecast
  -> fetching.ts          asks every service, keeps partial success
  -> providers/*.ts       validates and converts to ForecastPoint[]
  -> stats.ts             sources -> centres -> hour or session
  -> dashboard.ts, format.ts
  -> components/*.tsx
```

The rain map, radar, history and circuit outlines have separate paths. The rain map is one Open-Meteo forecast, not the combined result.

## Modules

Paths are under `web/src/` unless they start at the repository root.

- `App.tsx` owns the selected track, page, weekend and dialogs. The sky, overview and session dashboard share its forecast so a refresh updates them together.
- `components/` draws the pages. It gets network data through hooks and loaders.
- `lib/http.ts` applies the timeout and status checks, and turns failures into `ServiceError`.
- `lib/providers/` has one adapter per forecast service, plus the radar list. `read.ts` has the shared validators.
- `lib/windows.ts` defines the hourly steps, the forecast range, `hourlyToWindows` and which past hours are kept.
- `lib/sources.ts` maps each source to its service and forecasting centre, and says how far ahead its rain really comes by the hour.
- `lib/stats.ts` combines forecasts. `lib/wind.ts` handles directions.
- `lib/rain-outlook.ts` says whether and when rain may arrive in a session. `lib/strategy.ts` arranges the hours around it. Neither makes a request.
- `lib/freshness.ts` decides when a forecast is too old to conclude anything from.
- `lib/zone.ts` converts between moments and track time. `lib/sessions.ts` builds weekends from it.
- `lib/history-source.ts` reads the archive; `lib/history.ts` summarises it; `lib/csv.ts` exports it.
- `lib/rain-map.ts` reads the 7 by 7 rain grid and looks up the time zone of an added track.
- `lib/use-data.ts`, `lib/use-outline.ts` and `lib/settings.tsx` connect this code to React.
- `lib/storage.ts` guards and validates `localStorage`.
- `lib/native.ts` contains the Android bridge. Native plugins load only when needed.
- `scripts/start.mjs` serves `dist/` on loopback and defines the production CSP. The desktop app reuses it.
- `desktop/` contains the Electron window, link policy, preload and updater.
- `android/` contains the Capacitor project.

## Forecast contract

A `ForecastPoint` is one source for one hour. `time` is the start of the hour in epoch milliseconds UTC.

- Temperature (°C), wind speed (m/s) and direction (degrees, from) are the values at `time`.
- Rain (mm) is the total from `time` to one hour later.
- A missing value is `null`. An hour with no values is left out.

Adapters keep seven days from the current UTC hour. Services with a known area use `covers` to avoid pointless calls. A response that means "nothing here" becomes `no-coverage`, not a failure.

`fetchAllForecasts` waits for every service to finish and keeps the successful answers. HTTP requests time out after 10 seconds by default. NWS may need two requests in sequence.

## Combining forecasts

1. `combineWindow` groups the sources of an hour by centre and takes the median inside each centre. Directions use a vector mean.
2. The displayed value is the median of the centres. The range is the 10th to 90th percentile and needs at least three centres.
3. A centre expects rain from 0.2 mm in an hour. Wind direction is a vote between eight sectors.
4. `combinePeriod` first combines the hours of each source: mean temperature and wind, and total rain. It counts the rain votes separately, from each centre's hourly medians.

A source has a rain total only when all hours are present. In the votes a centre is wet, dry or incomplete: one known wet hour is enough for wet, but dry needs every hour. `rainSign` turns the votes into rain, dry or unknown for the tiles and the colours. The reasons are in [docs/METHOD.md](docs/METHOD.md).

## Time

Moments are stored as UTC. An IANA zone decides what a day or "14:00" means at the track. An added track uses UTC until its zone has been found.

- Weekend plans store calendar dates and clock times. `sessionTimes` converts them to moments.
- Session length is elapsed time. A local day can last 23, 24 or 25 hours. The overview includes the end of a race that runs past the third day's midnight.
- Daily history uses the track calendar. Hourly history requests one extra UTC day on both sides, then cuts to the local days.
- CSV files contain the UTC start and the local time with its offset, so repeated hours stay distinct.

## Caches and offline use

A forecast service answers from the current hour on. `use-data.ts` therefore keeps the last 28 hours from the previous forecast of the place, so that a refresh during a session does not lose its start. Hours of a service that was turned off are dropped.

Memory caches last until the app closes:

- Successful service answer: 10 minutes. Failure: 1 minute.
- Radar list: 10 minutes. Rain grid: 30 minutes.
- History: 6 hours. Bundled fallback: 2 minutes.

Forecast answers are keyed by service and place; assembled forecasts also include the disabled services. Each answer keeps its request time so a late reply cannot replace a newer snapshot of the place. History keys include the track, place and zone. Keep every input that changes an answer in its key. The browser HTTP cache stays on and follows service headers.

`localStorage` keeps tracks, weekends, settings, requested outlines, up to six forecasts and up to eight "These dates" results. A saved forecast is shown only when no points load and a service failed. It keeps its original fetch time. After 3 hours an open page asks for a refresh and softens its rain alert; after 12 hours it shows no alert and no sun or rain sign.

Requests follow user actions, app start or reconnection. There is no request timer. Packaged desktop apps also check GitHub Releases at launch.

If the archive fails, recent history can use `data/observed-weather.csv` for built-in tracks. That log is an exception to the missing-value rule: a blank rain reading counts as 0 mm in its daily estimate.

## Platforms and trust boundaries

- Ports separate browser storage: 4173 normal use, 5173 development, 4174 browser tests, 4175 desktop tests and 4185 desktop app.
- The production CSP allows only listed services and map hosts. Vite development and Android do not use that server, so success there does not prove the CSP is right.
- The Electron renderer has a sandbox, context isolation and no Node access. Its preload exposes only updater status and an update action. The main process checks the sender.
- The desktop app opens only allowlisted HTTPS links. Service answers and stored data are untrusted and must be validated.
- Desktop and Android name Pitwall in their User-Agent. A normal browser cannot.
- Android omits MET Norway and shares CSV files through the system sheet.

## Build and release

`npm run build` writes the shared interface to `dist/`. Desktop packaging copies an explicit file list to `.desktop-app/`, so a new runtime file must be added to `scripts/prepare-desktop.mjs`. Android copies `dist/` with Capacitor.

`ci.yml` checks pull requests and pushes to `main`, `preview/**` and `v3/**`. `macos.yml` builds both Mac and Windows. A version tag that matches `package.json` publishes after those builds pass. Android releases are built and added by hand. See [docs/RELEASE.md](docs/RELEASE.md) and [docs/ANDROID_APP.md](docs/ANDROID_APP.md).

## Known gaps

Checked against the code after 3.0.0-preview.6. These are defects or limits, not rules to copy. Remove an entry in the change that fixes it.

- **Clock changes:** `zonedTime` can return an earlier time when the requested one does not exist. New York 02:30 becomes 01:30, and midnight in Santiago becomes 23:00 the day before. Repeated times use the first occurrence in New York but the second in Brussels.
- **First load during a session:** the hours before the first load are unknown, because no service sends them. The session then counts as incomplete.
- **Rain map:** missing grid points are drawn as no rain, with a note next to the time. The map covers at most 12 hours.
- **Slow services:** the first forecast waits for all services. A thinner result can replace a fuller saved forecast.
- **Partial history:** one incomplete "These dates" load can replace a fuller saved result.
- **Added tracks:** an outline response with no lines is saved as "no racetrack", even when the map service reports its own timeout. A failed time zone lookup waits for a reconnection or for the track to be opened again.
- **Release checks:** version tags do not run the browser suite, dependency audit or secret scan.
- **Native modules:** the desktop build cannot compile them, because of an override that fixes security alerts. There are none today. See "Dependency overrides" in [CONTRIBUTING.md](CONTRIBUTING.md).
