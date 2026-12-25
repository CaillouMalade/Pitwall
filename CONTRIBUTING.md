# Contributing to Pitwall

Changes should make race-weekend weather clearer and keep the app easy to run locally.

## Setup

Use Node.js 22.13 or newer. Run `npm ci`, then `npm run dev`. The normal app runs at localhost:4173; development uses 5173 and browser tests use 4174, each with its own browser storage.

Before proposing a change:

```sh
npm run check
npx playwright install chromium firefox webkit
npm run test:e2e
```

`check` runs lint, formatting, unit tests, TypeScript and a production build. `npm run test:e2e -- --project=chromium` is quicker while working. CI checks Windows and Ubuntu.

[ARCHITECTURE.md](ARCHITECTURE.md) maps the code and its known gaps; [AGENTS.md](AGENTS.md) has the rules and the tests to run per area.

## Weather rules

- Keep missing values missing; never turn an unknown rain amount into 0 mm.
- Compare sources on the same hourly steps, and count each forecasting centre once ([docs/METHOD.md](docs/METHOD.md)). Never average wind directions across centres.
- Show every failure as a fixed, user-facing message, never a raw error or URL.
- Respect each service's quotas, terms and attribution. A new source needs its terms read and written up in [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md); one that needs a key must be optional and off by default. Tests use saved or invented answers and never call the services.

## Code

Views live in `web/src/components/`; calculations live in `web/src/lib/` and stay independent of React. Unit tests in `tests/` run with `node --test`; browser tests are in `e2e/`.

Use `npm run format` before committing. Keep changes focused, describe the user-visible result and add a test for a real bug or new behaviour. Include screenshots when the interface changes.

## Dependency overrides

`npm audit` should report nothing. Some packages, in the versions Pitwall uses, ask for a version with open advisories. The `overrides` in `package.json` give them a patched version. Each one names the package that needs it, so the others keep the versions they were made for.

| Package that needs it           | Override        | It asks for | Remove when                                             |
| ------------------------------- | --------------- | ----------- | ------------------------------------------------------- |
| `@capacitor/cli` 8.6            | `tar` 8.0.5     | `^7.5.3`    | it is updated to 8.7.1 or newer, which asks for `tar` 8 |
| `app-builder-lib`               | `tar` 8.0.5     | `^7.5.7`    | it asks for `tar` 8.0.2 or newer                        |
| `app-builder-lib`               | `minimatch` 11  | `^10.2.5`   | it asks for `minimatch` 11.0.8 or newer                 |
| `app-builder-lib`               | `semver` (ours) | `~7.7.3`    | it allows `semver` 7.8.6                                |
| `@electron/universal` (Mac)     | `minimatch` 11  | `^9.0.3`    | it asks for `minimatch` 11.0.8 or newer                 |
| `electron-updater` (in the app) | `semver` (ours) | `~7.7.3`    | it allows `semver` 7.8.6                                |

The last one also applies to the packaged app: `scripts/prepare-desktop.mjs` copies it into the app's own `package.json`.

**Known limits:** two paths of the build tools do not work with these versions. Pitwall uses neither, and `tests/packaging.test.ts` fails if that changes.

- `app-builder-lib` brings `node-gyp` 12, which cannot download its headers with `tar` 8. It only runs to compile native modules. Pitwall has none, and `npmRebuild` is off in `electron-builder.config.cjs`. `node-gyp` 13 works with `tar` 8 but needs Node.js 22.22.2, so it can only come with a newer minimum version.
- On Windows with Node.js 22.13, `tar` 8 leaves files out of an archive it creates. Unpacking works. Electron Builder only creates one for a `tar.*` target; Pitwall's targets are NSIS, DMG and ZIP.

After an update of one of these packages, remove its override, run `npm install` and `npm audit`, and put it back only if the alert returns. Then run `npm run check`, `npm run desktop:dir` and `npm run desktop:smoke`.

Do not commit keys, `.env` files, browser profiles, build output or dependencies. AI assistance is welcome when disclosed with a co-author trailer.

By contributing original work, you agree to license it under the repository's MIT licence.
