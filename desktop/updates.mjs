import semver from "semver";

const repository = "CaillouMalade/Pitwall";
const download = "https://github.com/" + repository + "/releases/download/";

export function desktopVersion(tag) {
  const version = tag.slice(1);
  return /^v[0-9]+\.[0-9]+\.[0-9]+(-preview\.[0-9]+)?$/.test(tag) &&
    semver.valid(version) === version
    ? version
    : null;
}

export function selectRelease(releases, current, platform, signedMac) {
  const mac = platform === "darwin";
  let best;
  for (const release of releases) {
    const version = desktopVersion(release.tag_name);
    if (
      !version ||
      release.draft ||
      !semver.gt(version, best?.version ?? current)
    )
      continue;
    const preview = !!semver.prerelease(version);
    if (
      preview !== release.prerelease ||
      (preview && !semver.prerelease(current))
    )
      continue;
    const channel = preview ? "preview" : "latest";
    const assets = new Set(release.assets.map((a) => a.name));
    const base = "Pitwall-" + version + "-mac-universal";
    const url = download + release.tag_name + "/";
    const signed = assets.has(base + ".dmg");
    const dmg = base + (signed ? "" : "-preview") + ".dmg";
    if (mac && !assets.has(dmg)) continue;
    if (mac && (!signedMac || !signed)) {
      best = { version, manual: url + dmg };
      continue;
    }
    const file = mac
      ? base + ".zip"
      : "Pitwall-" + version + "-windows-x64-preview-setup.exe";
    if (assets.has(file) && assets.has(channel + (mac ? "-mac" : "") + ".yml"))
      best = { version, url, channel, file };
  }
  return best;
}

export async function releases() {
  const response = await fetch(
    "https://api.github.com/repos/" + repository + "/releases?per_page=100",
    { signal: AbortSignal.timeout(15000) },
  );
  if (!response.ok) throw new Error("Cannot check releases");
  return response.json();
}

export function createUpdates({
  updater,
  current,
  platform,
  signedMac,
  list = releases,
  open,
  notify,
}) {
  let state = "idle";
  let target;
  function set(value) {
    state = value;
    notify(value);
  }
  function fail() {
    set("retry");
  }
  if (updater) {
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.allowPrerelease = !!semver.prerelease(current);
    updater.allowDowngrade = false;
    updater.on("error", fail);
  }
  async function check() {
    if (state !== "idle" && state !== "retry") return;
    set("checking");
    try {
      target = selectRelease(await list(), current, platform, signedMac);
      if (!target) return set("idle");
      if (target.manual) return set("manual");
      updater.setFeedURL({
        provider: "generic",
        url: target.url,
        channel: target.channel,
        useMultipleRangeRequest: false,
      });
      const result = await updater.checkForUpdates();
      const info = result?.updateInfo;
      if (
        !result?.isUpdateAvailable ||
        info.version !== target.version ||
        info.files.length !== 1 ||
        info.files[0].url !== target.file ||
        !info.files[0].sha512 ||
        info.packages
      )
        throw new Error("Unexpected desktop manifest");
      set("available");
    } catch {
      fail();
    }
  }
  async function click() {
    if (state === "retry") return check();
    if (state === "manual") {
      try {
        await open(target.manual);
      } catch {
        fail();
      }
      return;
    }
    if (state !== "available") return;
    set("downloading");
    try {
      await updater.downloadUpdate();
      if (state !== "downloading") return;
      set("restarting");
      updater.quitAndInstall(true, true);
    } catch {
      fail();
    }
  }
  return { check, click, status: () => state };
}
