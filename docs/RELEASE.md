# Releasing Pitwall

Pitwall is given away for free: no price, no store, no payment channel. The natural place to publish it is GitHub Releases, which costs nothing. This page covers how to build the installers, what users see when they open an unsigned build, and what signing would cost.

Nothing here has been bought, requested or signed up for.

## Build

```sh
npm ci
npm run check             # lint, formatting, unit tests, types, notices, production build
npm run test:e2e          # browser tests on invented data
npm run desktop:windows   # release/Pitwall-<version>-windows-x64-preview-setup.exe
npm run desktop:smoke     # launches the packaged app twice, with the network blocked
npx playwright test --config playwright.desktop.config.ts
node scripts/package-manifest.mjs   # SHA-256 checksums and build info
```

## Publish a desktop release

1. Set the version with `npm version 3.0.0-preview.6 --no-git-tag-version` (example preview) or `npm version 3.0.0 --no-git-tag-version` (example stable). Run the checks above and commit the reviewed source, package and lockfile together.
2. On that commit, run `git tag v3.0.0-preview.6` and `git push origin v3.0.0-preview.6`, substituting the exact version in both commands. Confirm origin is CaillouMalade/Pitwall first. **Pushing the tag publishes automatically** after the Mac and Windows jobs pass. Main pushes and manual runs only build artifacts.
3. Check GitHub Releases for the installers, ZIP, checksums, build info, EXE and ZIP blockmaps, and `preview.yml` and `preview-mac.yml` (stable uses `latest.yml` and `latest-mac.yml`). Preview tags are prereleases. The workflow uses its built-in token with contents write permission only in the release job.

Signing is optional. For signed tags set the Actions variable `PITWALL_SIGNED_RELEASE=1` and configure repository secrets `MAC_CERTIFICATE_P12` (base64 Developer ID Application certificate and private key), `MAC_CERTIFICATE_PASSWORD`, `APPLE_NOTARY_KEY_P8` (raw key), `APPLE_API_KEY_ID` and `APPLE_API_ISSUER`. Test with the manual signed input first. Missing credentials fail a requested signed build. Use the same signing identity across updates.

## Before the first public release

These are decisions, not bugs:

1. **Name and version.** The app still calls itself "Pitwall 3 Preview" (`desktop/app-identity.json`) with version `3.0.0-preview.6`, its own profile folder and its own local address, so it can sit next to a 2.x install. For a final release, set the name to "Pitwall", pick the app id and profile, set the version to `3.0.0`, and remove "preview" from the installer names in `electron-builder.config.cjs`, `scripts/package-manifest.mjs`, `scripts/windows-installer-smoke.ps1` the workflow and `desktop/updates.mjs` together. Changing the app id or the profile means settings from the preview are not carried over.
2. **Data terms.** Read [DATA_SOURCES.md](DATA_SOURCES.md) again. Two sources are unconfirmed for a public app (RainViewer; MET Norway's wording about direct calls) and both can be settled by asking, which is free. GeoSphere Austria stays off until it has been checked against a live answer.
3. **Contact in the User-Agent.** The desktop app identifies itself to the weather services with the GitHub repository address. That address must be public and monitored once the app is public, because MET Norway uses it to reach the developer before blocking.

## Unsigned builds: what users see

The installers are not signed, so both systems warn. The app works; the warning is about who made it, not about what it does.

### Windows

- **SmartScreen** shows "Windows protected your PC" when the installer is run. The user clicks **More info**, then **Run anyway**.
- Browsers may flag the download as "not commonly downloaded" and ask to keep it.
- The warning fades for a signed file once enough people have run it; an unsigned file never builds that reputation.
- The installer does not ask for administrator rights and installs for the current user only.

### Mac

- The preview is ad-hoc signed and not notarised. Gatekeeper says the app "cannot be opened because Apple cannot check it for malicious software" (wording varies by macOS version).
- On macOS 15 and later: open the app once, then go to **System Settings → Privacy & Security**, scroll to the message about Pitwall and click **Open Anyway**. On older versions: right-click the app, choose **Open**, then **Open** again.
- Managed Macs (work or school) can block this entirely.

The release notes should say this plainly, with the steps above, and publish the SHA-256 checksums so a download can be verified.

## Signing: what it would cost

None of this is needed to distribute the app. The figures are approximate, from the vendors' public price lists as the author knows them; they were not re-checked when this was written, so confirm them before deciding.

| What                                  | Removes                                                                                | Cost                                                                                                                                                                      |
| ------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apple Developer Program               | The Gatekeeper block (Developer ID signing and notarisation)                           | 99 USD a year. Notarisation itself is free for members. Apple waives the fee for some non-profits, schools and government bodies.                                         |
| Windows code-signing certificate (OV) | The "unknown publisher" label; SmartScreen still warns until the file has a reputation | Typically 200 to 400 USD a year from a certificate authority, plus a hardware token or cloud key store, which the rules now require.                                      |
| Azure Trusted Signing (Microsoft)     | Same as a certificate, with Microsoft's reputation behind it                           | About 10 USD a month. Open to organisations and, in some countries, to individuals; eligibility has to be checked.                                                        |
| Microsoft Store                       | SmartScreen entirely, for Store installs                                               | A one-time registration fee for an individual account (about 19 USD; Microsoft has been waiving it in some countries). A different packaging format and a review process. |

### Free options

- **SignPath Foundation** signs Windows builds of open-source projects for free. The project has to apply and meet its conditions (an OSI-approved licence, which MIT is; builds made by a public CI; no proprietary parts). Nothing has been applied for.
- **Winget, Scoop, Homebrew Cask.** Free package managers. They do not remove the warnings by themselves, but they give users a familiar, scripted way to install and update. Each has its own acceptance rules (Homebrew Cask has been moving towards requiring notarised apps), so check them first.
- **Checksums and a public build.** Free and already in place: the workflow builds from the public source and publishes `SHA256SUMS.txt`. It proves the file is the one CI built; it does not remove any warning.
- **There is no free way to pass Gatekeeper** for a downloaded Mac app. Notarisation needs the paid Apple Developer Program.

The build is already set up for signing if credentials ever exist: `PITWALL_SIGNED_RELEASE=1` with the certificate and Apple API key in the environment switches the Mac build to Developer ID signing and notarisation (`electron-builder.config.cjs`), and the workflow has a manual "signed" input that reads them from repository secrets. Without them it stays on the unsigned path.

## What a release contains

- `Pitwall-<version>-windows-x64-preview-setup.exe`, `WINDOWS-SHA256SUMS.txt`, `WINDOWS-BUILD-INFO.json`
- `Pitwall-<version>-mac-universal-preview.dmg` and `.zip`, `SHA256SUMS.txt`, `BUILD-INFO.json`
- `Pitwall-<version>-android-preview.apk`, `ANDROID-SHA256SUMS.txt`: built and signed on the maintainer's computer, then added to the release by hand ([ANDROID_APP.md](ANDROID_APP.md))

Inside the app: the MIT licence, the third-party notices, Electron's and Chromium's licences, and the data terms, privacy and terms-of-use documents.

## Updating an installation

Install the first updater-enabled build manually. At launch the packaged app checks the newest 100 public GitHub releases. Stable installations accept newer stable versions. Previews also accept newer previews. Android tags and drafts are ignored. Offline or rate-limited checks can be retried from the sidebar.

**Update available** downloads and restarts the installed Windows NSIS app or a signed universal Mac app. If either Mac build is ad-hoc signed, the button opens the DMG in the browser for manual replacement. Windows remains unsigned and relies on GitHub release access controls, HTTPS and the manifest hash. An unpacked Windows build is for testing only. Development and isolated smoke runs skip update checks.
