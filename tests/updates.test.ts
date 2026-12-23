import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
// @ts-expect-error Desktop modules run directly in Electron without TypeScript declarations.
import * as updatesModule from "../desktop/updates.mjs";
const { createUpdates, selectRelease, desktopVersion } = updatesModule;
const current = "3.0.0-preview.5";
const version = "3.0.0-preview.10";
function release(v = version, signed = true) {
  const prerelease = v.includes("-");
  const channel = prerelease ? "preview" : "latest";
  const mac = "Pitwall-" + v + "-mac-universal" + (signed ? "" : "-preview");
  return {
    tag_name: "v" + v,
    draft: false,
    prerelease,
    assets: [
      channel + ".yml",
      "Pitwall-" + v + "-windows-x64-preview-setup.exe",
      channel + "-mac.yml",
      mac + ".zip",
      mac + ".dmg",
    ].map((name) => ({ name })),
  };
}
test("desktop tags exclude Android, malformed versions, drafts and mismatched channels", () => {
  for (const tag of [
    "android-v9.0.0",
    "v9.0.0-android.1",
    "v3.0.0-preview.01",
    "v03.0.0",
    "v3.0.0-beta.2",
    "3.0.0",
  ])
    assert.equal(desktopVersion(tag), null);
  const releases = [
    release("3.0.0-preview.9"),
    release(),
    { ...release("4.0.0"), draft: true },
    { ...release("5.0.0"), prerelease: true },
    { ...release("6.0.0"), assets: [{ name: "android.apk" }] },
  ];
  assert.equal(selectRelease(releases, current, "win32").version, version);
  assert.equal(selectRelease(releases, version, "win32"), undefined);
  assert.equal(selectRelease(releases, "2.9.0", "win32"), undefined);
  assert.equal(
    selectRelease([...releases, release("3.0.0")], current, "win32").channel,
    "latest",
  );
});
test("Mac needs both ends signed to use the universal ZIP", () => {
  assert.match(
    selectRelease([release()], current, "darwin", true).file,
    /universal\.zip$/,
  );
  assert.match(
    selectRelease([release(version, false)], current, "darwin", true).manual,
    /universal-preview\.dmg$/,
  );
});
test("ad-hoc Mac opens a fixed GitHub DMG only on click", async () => {
  const opened: string[] = [];
  const updates = createUpdates({
    current,
    platform: "darwin",
    signedMac: false,
    list: async () => [release()],
    notify: () => {},
    open: (url: string) => opened.push(url),
  });
  await updates.check();
  assert.equal(updates.status(), "manual");
  assert.deepEqual(opened, []);
  await updates.click();
  assert.deepEqual(opened, [
    "https://github.com/CaillouMalade/Pitwall/releases/download/v" +
      version +
      "/Pitwall-" +
      version +
      "-mac-universal.dmg",
  ]);
});
test("the updater checks first, retries safely, and installs once after explicit download", async () => {
  let downloads = 0;
  let checks = 0;
  const restarts: boolean[][] = [];
  const updater = Object.assign(new EventEmitter(), {
    autoDownload: true,
    autoInstallOnAppQuit: true,
    allowDowngrade: true,
    setFeedURL(feed: { url: string; channel: string }) {
      assert.equal(
        feed.url,
        "https://github.com/CaillouMalade/Pitwall/releases/download/v" +
          version +
          "/",
      );
      assert.equal(feed.channel, "preview");
    },
    async checkForUpdates() {
      checks++;
      return {
        isUpdateAvailable: true,
        updateInfo: {
          version: checks === 1 ? "4.0.0" : version,
          files: [{ url: release().assets[1].name, sha512: "test" }],
        },
      };
    },
    async downloadUpdate() {
      if (++downloads === 1) throw new Error("offline");
    },
    quitAndInstall(...args: boolean[]) {
      restarts.push(args);
    },
  });
  const updates = createUpdates({
    current,
    platform: "win32",
    updater,
    list: async () => [release()],
    notify: () => {},
  });
  await updates.check();
  assert.equal(updates.status(), "retry");
  await updates.click();
  assert.equal(updates.status(), "available");
  assert.equal(updater.autoDownload, false);
  assert.equal(updater.autoInstallOnAppQuit, false);
  assert.equal(updater.allowDowngrade, false);
  assert.equal(downloads, 0);
  await updates.click();
  assert.equal(updates.status(), "retry");
  assert.equal(restarts.length, 0);
  await updates.click();
  await Promise.all([updates.click(), updates.click()]);
  assert.equal(downloads, 2);
  assert.deepEqual(restarts, [[true, true]]);
  updater.emit("error", new Error("install failed"));
  assert.equal(updates.status(), "retry");
});
