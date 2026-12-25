// Limits of the dependency overrides in package.json. See "Dependency
// overrides" in CONTRIBUTING.md.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";

const read = (file: string) =>
  JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"));
const { packages } = read("package-lock.json") as {
  packages: Record<string, { version?: string }>;
};

const config = createRequire(import.meta.url)("../electron-builder.config.cjs");

test("the desktop build never compiles native modules", () => {
  // node-gyp 12 cannot download its headers with the tar 8 override. Update
  // node-gyp before turning this on.
  assert.equal(config.npmRebuild, false);
});

test("the desktop build never creates a tar archive", () => {
  // tar 8 leaves files out on Windows with Node.js 22.13.
  const targets = [...config.mac.target, ...config.win.target].map(
    ({ target }: { target: string }) => target,
  );
  assert.deepEqual(targets, ["dmg", "zip", "nsis"]);
});

test("the updater uses the project's semver, also in the packaged app", () => {
  const { dependencies, overrides } = read("package.json");
  assert.equal(packages["node_modules/semver"].version, dependencies.semver);
  assert.equal(
    packages["node_modules/electron-updater/node_modules/semver"],
    undefined,
  );
  // scripts/prepare-desktop.mjs copies this into the app's own install.
  assert.deepEqual(overrides["electron-updater"], { semver: "$semver" });
});
