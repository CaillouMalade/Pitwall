import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import yaml from "js-yaml";
import { stat, readFile, writeFile } from "node:fs/promises";
const metadata = JSON.parse(await readFile("package.json", "utf8"));
const identity = JSON.parse(
  await readFile("desktop/app-identity.json", "utf8"),
);
const windows = process.platform === "win32";
const prefix = windows ? "WINDOWS-" : "";
const signed = process.env.PITWALL_SIGNED_RELEASE === "1";
const channel = metadata.version.includes("-preview.") ? "preview" : "latest";
const manifestName = channel + (windows ? "" : "-mac") + ".yml";
const manifest = yaml.load(await readFile("release/" + manifestName, "utf8"));
const stem =
  "Pitwall-" +
  metadata.version +
  (windows
    ? "-windows-x64-preview-setup"
    : "-mac-universal" + (signed ? "" : "-preview"));
const payload = stem + (windows ? ".exe" : ".zip");
const entry = manifest.files.find((file) => file.url === payload);
if (
  manifest.version !== metadata.version ||
  !entry ||
  !(await stat("release/" + payload + ".blockmap")).size
)
  throw new Error("Missing or inconsistent desktop update artifacts");
const lines = [];
for (const file of windows ? [payload] : [stem + ".dmg", payload]) {
  const hash = createHash("sha256");
  const digest = createHash("sha512");
  for await (const chunk of createReadStream("release/" + file)) {
    hash.update(chunk);
    digest.update(chunk);
  }
  if (
    file === payload &&
    (entry.sha512 !== digest.digest("base64") ||
      entry.size !== (await stat("release/" + file)).size)
  )
    throw new Error("Update payload does not match " + manifestName);
  lines.push(hash.digest("hex") + "  " + file);
}
// Stapling changes the DMG. Squirrel uses only the ZIP, so keep the manual installer out of its feed.
if (!windows) {
  manifest.files = [entry];
  manifest.path = payload;
  manifest.sha512 = entry.sha512;
  await writeFile("release/" + manifestName, yaml.dump(manifest));
}
console.log("Verified", manifestName, payload, "and blockmap presence");
await writeFile(`release/${prefix}SHA256SUMS.txt`, lines.join("\n") + "\n");
await writeFile(
  `release/${prefix}BUILD-INFO.json`,
  JSON.stringify(
    {
      application: identity.name,
      applicationId: identity.appId,
      profile: identity.profile,
      localPort: identity.port,
      version: metadata.version,
      commit: process.env.GITHUB_SHA ?? null,
      platform: process.platform,
      architecture: windows ? "x64" : "universal (arm64 and x86_64)",
      ...(windows
        ? {
            minimumWindows: "10",
            authenticodeSigned: false,
          }
        : {
            minimumMacOS: "13.0",
            developerIDSignedAndNotarized:
              process.env.PITWALL_SIGNED_RELEASE === "1",
          }),
      note: windows
        ? "Unsigned Windows preview. Windows security or organizational policies may warn or block it."
        : process.env.PITWALL_SIGNED_RELEASE === "1"
          ? "Developer ID signed and notarized. See verification job."
          : "Ad-hoc signed developer preview. Not Apple notarized; not the standard public installer.",
    },
    null,
    2,
  ) + "\n",
);
