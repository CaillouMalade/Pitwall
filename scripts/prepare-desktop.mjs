import { cp, mkdir, readFile, writeFile, access, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import sharp from "sharp";

const root = fileURLToPath(new URL("../", import.meta.url));
const metadata = JSON.parse(
  await readFile(path.join(root, "package.json"), "utf8"),
);
const stage = path.join(root, ".desktop-app");
const identity = JSON.parse(
  await readFile(path.join(root, "desktop/app-identity.json"), "utf8"),
);
await access(path.join(root, "dist/index.html"));
if (path.dirname(stage) !== path.resolve(root))
  throw new Error("Invalid app staging directory.");
await rm(stage, { recursive: true, force: true });
await mkdir(stage, { recursive: true });
for (const relative of [
  "desktop/main.mjs",
  "desktop/updates.mjs",
  "desktop/app-identity.json",
  "desktop/server.mjs",
  "desktop/policy.mjs",
  "desktop/preload.cjs",
  "desktop/smoke.mjs",
  "scripts/start.mjs",
  "LICENSE",
  "THIRD_PARTY.md",
  "docs/DATA_SOURCES.md",
  "docs/METHOD.md",
  "docs/PRIVACY.md",
  "docs/EULA.md",
]) {
  await mkdir(path.dirname(path.join(stage, relative)), { recursive: true });
  await cp(path.join(root, relative), path.join(stage, relative));
}
await cp(path.join(root, "dist"), path.join(stage, "dist"), {
  recursive: true,
});
await writeFile(
  path.join(stage, "package.json"),
  JSON.stringify(
    {
      name: metadata.name,
      productName: identity.name,
      version: metadata.version,
      description: metadata.description,
      author: "Pitwall contributors",
      license: "MIT",
      type: "module",
      main: "desktop/main.mjs",
      repository: metadata.repository,
      signedMac:
        process.platform === "darwin" &&
        process.env.PITWALL_SIGNED_RELEASE === "1",
      dependencies: {
        "electron-updater": metadata.dependencies["electron-updater"],
        semver: metadata.dependencies.semver,
      },
      // This install does not read the project package.json, so it needs the
      // security override of the updater too. See CONTRIBUTING.md.
      overrides: {
        "electron-updater": metadata.overrides["electron-updater"],
      },
    },
    null,
    2,
  ) + "\n",
);
// Resolve only desktop runtime dependencies using the project lock and npm cache.
await cp(
  path.join(root, "package-lock.json"),
  path.join(stage, "package-lock.json"),
);
execFileSync(
  process.execPath,
  [
    process.env.npm_execpath,
    "install",
    "--prefer-offline",
    "--omit=dev",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
  ],
  { cwd: stage, stdio: "inherit" },
);
await rm(path.join(stage, "package-lock.json"));
// Electron's distributed runtime includes Chromium and Node notices separately from web dependencies.
for (const [source, destination] of [
  ["LICENSE", "ELECTRON_LICENSE.txt"],
  ["LICENSES.chromium.html", "CHROMIUM_LICENSES.html"],
])
  await cp(
    path.join(root, "node_modules/electron/dist", source),
    path.join(stage, destination),
  );

const resources = path.join(root, "desktop/resources");
await mkdir(resources, { recursive: true });
const svg = await readFile(path.join(root, "web/public/icons/icon-512.svg"));
await sharp(svg)
  .resize(1024, 1024)
  .png()
  .toFile(path.join(resources, "icon.png"));
// ICNS container: lossless PNG representations at native macOS icon sizes.
const blocks = [];
for (const [type, size] of [
  ["ic07", 128],
  ["ic08", 256],
  ["ic09", 512],
  ["ic10", 1024],
]) {
  const png = await sharp(svg).resize(size, size).png().toBuffer();
  const header = Buffer.alloc(8);
  header.write(type, 0, "ascii");
  header.writeUInt32BE(png.length + 8, 4);
  blocks.push(header, png);
}
const header = Buffer.alloc(8);
header.write("icns");
header.writeUInt32BE(
  8 + blocks.reduce((sum, block) => sum + block.length, 0),
  4,
);
await writeFile(
  path.join(resources, "icon.icns"),
  Buffer.concat([header, ...blocks]),
);
console.log(
  `Prepared Pitwall ${metadata.version}; bundled app files and runtime notices only.`,
);
