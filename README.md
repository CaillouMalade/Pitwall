# Pitwall

Pitwall compares weather forecasts for each session of a race weekend. Pick a circuit, enter your session times and see when rain is expected, how the wind changes around the lap and where the forecasts disagree.

It's free, with no account and no API key. Download 3.0.0 Preview 5 for [Windows and macOS](https://github.com/CaillouMalade/pitwall/releases/tag/v3.0.0-preview.5) or [Android](https://github.com/CaillouMalade/pitwall/releases/tag/android-3.0.0-preview.5).

![Pitwall's weekend overview for Daytona on the desktop](docs/images/v3-na-desktop-daytona-light.png)

<table>
  <tr>
    <td><img src="docs/images/v3-na-phone-daytona-top.png" width="220" alt="Weekend overview for Daytona on an Android phone"></td>
    <td><img src="docs/images/v3-na-phone-daytona.png" width="220" alt="Forecast sources and the satellite view of Daytona on a phone"></td>
    <td><img src="docs/images/v3-na-phone-tracksheet.png" width="220" alt="The phone's track sheet with the North American circuits"></td>
  </tr>
</table>

[Dark mode](docs/images/v3-na-desktop-daytona-dark.png) · [Track list](docs/images/v3-na-desktop-tracklist-dark.png)

These are screenshots of Preview 5 showing a live forecast for Daytona.

## Install

- **Windows** 10 or 11 (64-bit). Run the setup `.exe`.
- **macOS** 13 or newer, Apple silicon or Intel. Open the `.dmg` and drag Pitwall into Applications.
- **Android** 7 or newer. Open the `.apk` on the phone and allow the install when asked, since it isn't in a store.

The installers aren't signed, so Windows and macOS warn you before opening them. The [install notes](https://github.com/CaillouMalade/pitwall/blob/v3/racetrack/docs/RELEASE.md) show how to get past the warning. Each release has a checksum file, and older versions are on the [Releases page](https://github.com/CaillouMalade/pitwall/releases).

## What it does

- **Weekend overview** shows the circuit's layout, a tile for each session, and rain, temperature and wind hour by hour with the range between forecasts.
- **Session dashboard** gives a verdict for one session, such as "7 of 8 expect rain", a rain map you can play through, recent radar and the wind on each straight.
- **History** shows what's normal for the weekend's dates over past years.
- **Track comparison** puts 2 to 4 tracks side by side over the same days.

30 circuits are built in, 16 in Europe and 14 in North America, from Daytona and Sebring to Road America and Circuit of the Americas. You can add any other track by name and coordinates, and give each track its own sessions in local time.

On Android, tap the track name at the top to switch circuits and use the tabs at the bottom to move between pages.

## Where the weather comes from

Pitwall asks up to 19 forecast sources from 14 forecasting centres. Most come through Open-Meteo, including ECMWF, NOAA GFS, DWD ICON, Météo-France and the UK Met Office. MET Norway, the US National Weather Service and some regional services join in where they cover the track. Each centre counts once, and the combined value is their median.

Radar comes from RainViewer, maps and circuit outlines from OpenStreetMap, and the satellite view from Sentinel-2 cloudless by EOX. The [method](https://github.com/CaillouMalade/pitwall/blob/v3/racetrack/docs/METHOD.md) and [data sources](https://github.com/CaillouMalade/pitwall/blob/v3/racetrack/docs/DATA_SOURCES.md) pages have the details.

## Limitations

- These are preview builds.
- The range shows how far the forecasts are apart, not a probability. Forecasts can agree and still be wrong, so don't rely on Pitwall alone for a safety decision.
- The Android app doesn't use MET Norway.
- Long Beach and Detroit have no circuit outline.
- Fresh forecasts need a connection. Offline, Pitwall shows the last forecast it loaded and when it was fetched.

## Your data

Your tracks, sessions and settings are stored on your device, with no account or cloud sync. The weather and map services see the locations you look at and ordinary connection details such as your IP address. [Privacy details](https://github.com/CaillouMalade/pitwall/blob/v3/racetrack/docs/PRIVACY.md).

## For developers

This `main` branch holds the older 2.x code. The current sources are on two other branches.

- [`v3/racetrack`](https://github.com/CaillouMalade/pitwall/tree/v3/racetrack) has the desktop and browser app, tagged `v3.0.0-preview.5`.
- [`android/v3`](https://github.com/CaillouMalade/pitwall/tree/android/v3) adds the Android build, tagged `android-3.0.0-preview.5`.

Pitwall uses React, TypeScript and Vite, with Electron for the desktop and Capacitor for Android. You need [Node.js](https://nodejs.org/) 22.13 or newer.

```sh
git clone -b v3/racetrack https://github.com/CaillouMalade/pitwall.git
cd pitwall
npm ci
npm start          # builds, then serves the app at http://localhost:4173
npm run dev        # live-reloading app at http://localhost:5173
npm run check      # lint, formatting, unit tests, types and a production build
npm run test:e2e   # browser tests on invented answers
npm run desktop    # the Electron app
```

Tests never call the weather services. The [Android notes](https://github.com/CaillouMalade/pitwall/blob/android/v3/docs/ANDROID_APP.md) cover the Android build. See also the [changelog](https://github.com/CaillouMalade/pitwall/blob/v3/racetrack/CHANGELOG.md) and [contributing guide](https://github.com/CaillouMalade/pitwall/blob/v3/racetrack/CONTRIBUTING.md).

## Credit and licence

Pitwall is made by [CaillouMalade](https://github.com/CaillouMalade). The code is under the [MIT licence](LICENSE). Forecasts, radar, maps and imagery keep their providers' terms, listed in [third-party terms](https://github.com/CaillouMalade/pitwall/blob/v3/racetrack/THIRD_PARTY.md). Pitwall isn't affiliated with any circuit, championship or weather service.
