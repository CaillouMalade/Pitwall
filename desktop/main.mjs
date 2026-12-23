import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  ipcMain,
  nativeTheme,
  screen,
  session,
  shell,
} from "electron";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startDesktopServer } from "./server.mjs";
import { externalLink, isAppPage, isAppDownload } from "./policy.mjs";
import identity from "./app-identity.json" with { type: "json" };

import metadata from "../package.json" with { type: "json" };
import { createUpdates } from "./updates.mjs";
import electronUpdater from "electron-updater";

let updates;
const root = fileURLToPath(new URL("../", import.meta.url));
const testing = process.argv.includes("--pitwall-test");
app.setName(identity.name);
if (process.platform === "win32") app.setAppUserModelId(identity.appId);
app.setPath(
  "userData",
  testing && process.env.PITWALL_TEST_PROFILE
    ? process.env.PITWALL_TEST_PROFILE
    : path.join(app.getPath("appData"), identity.profile),
);
app.enableSandbox();
let server;
let mainWindow;
let stopping = false;

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (!mainWindow) void createWindow();
    else {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
  app.on("activate", () => {
    if (server && !mainWindow) void createWindow();
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
  app.on("before-quit", (event) => {
    if (!server || stopping) return;
    event.preventDefault();
    stopping = true;
    void server.close().finally(() => app.quit());
  });
  void app.whenReady().then(start).catch(fatal);
}

async function openExternal(value) {
  const url = externalLink(value);
  if (url) await shell.openExternal(url);
}

const DEFAULT_SIZE = { width: 1280, height: 860 };
const MIN_SIZE = { width: 900, height: 620 };
const windowStateFile = () => path.join(app.getPath("userData"), "window.json");

/**
 * Where the window was last time, if that is still on a screen; otherwise a
 * default size that fits the screen the pointer is on.
 */
async function windowBounds() {
  try {
    const saved = JSON.parse(await readFile(windowStateFile(), "utf8"));
    const { x, y, width, height } = saved;
    if (
      [x, y, width, height].every(Number.isInteger) &&
      width >= MIN_SIZE.width &&
      height >= MIN_SIZE.height
    ) {
      const area = screen.getDisplayMatching({ x, y, width, height }).workArea;
      const visible =
        x < area.x + area.width - 100 &&
        x + width > area.x + 100 &&
        y >= area.y - 10 &&
        y < area.y + area.height - 100;
      if (visible) return { x, y, width, height, maximized: !!saved.maximized };
    }
  } catch {
    /* No saved window yet, or an unreadable file: use the default. */
  }
  const { workAreaSize } = screen.getDisplayNearestPoint(
    screen.getCursorScreenPoint(),
  );
  return {
    width: Math.min(DEFAULT_SIZE.width, workAreaSize.width),
    height: Math.min(DEFAULT_SIZE.height, workAreaSize.height),
    maximized: false,
  };
}

async function createWindow() {
  if (!server) return;
  const { maximized, ...bounds } = await windowBounds();
  mainWindow = new BrowserWindow({
    title: identity.name,
    ...bounds,
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#111111" : "#f7f7f5",
    show: false,
    autoHideMenuBar: process.platform !== "darwin",
    webPreferences: {
      preload: path.join(root, "desktop/preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
      devTools: !app.isPackaged,
    },
  });
  const window = mainWindow;
  if (updates)
    window.webContents.on("did-finish-load", () =>
      sendStatus(updates.status()),
    );
  if (maximized) window.maximize();
  window.on("close", () => {
    if (testing) return;
    // Best effort: a window that cannot be remembered opens at the default.
    void writeFile(
      windowStateFile(),
      JSON.stringify({
        ...window.getNormalBounds(),
        maximized: window.isMaximized(),
      }),
    ).catch(() => {});
  });
  window.on("page-title-updated", (event) => {
    event.preventDefault();
    window.setTitle(identity.name);
  });
  window.on("closed", () => {
    mainWindow = undefined;
  });
  window.webContents.on("will-attach-webview", (event) =>
    event.preventDefault(),
  );
  window.webContents.on("will-navigate", (event, url) => {
    if (isAppPage(url, server.origin)) return;
    event.preventDefault();
    void openExternal(url);
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isAppDownload(url, server.origin)) window.webContents.downloadURL(url);
    else void openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("render-process-gone", () => {
    if (!stopping)
      void dialog
        .showMessageBox({
          type: "error",
          title: "Pitwall needs to reopen",
          message: "The weather window stopped responding.",
          detail:
            "Your saved tracks are still on this computer. Quit and reopen Pitwall.",
          buttons: ["Quit Pitwall"],
        })
        .then(() => app.quit());
  });
  if (testing && process.env.PITWALL_TEST_HOLD === "1") {
    await window.loadURL("about:blank");
    return;
  }
  await window.loadURL(server.origin + "/");
  if (!testing) window.show();
  if (testing && process.env.PITWALL_SMOKE_OUTPUT) {
    const { packagedSmoke } = await import("./smoke.mjs");
    await packagedSmoke(window, server.origin);
    app.quit();
  }
}

function sendStatus(status) {
  const contents = mainWindow?.webContents;
  if (
    contents &&
    !contents.isDestroyed() &&
    isAppPage(contents.getURL(), server.origin)
  )
    contents.send("updates:status", status);
}

async function start() {
  app.setAboutPanelOptions({
    applicationName: identity.name,
    applicationVersion: app.getVersion(),
    website: "https://github.com/Arthur-Brht/pitwall",
    copyright:
      "Free software under the MIT licence. Weather and map data keep their own terms.",
  });
  session.defaultSession.setPermissionRequestHandler(
    (_contents, _permission, callback) => callback(false),
  );
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.on("will-download", (event, item) => {
    if (!server || !isAppDownload(item.getURL(), server.origin))
      event.preventDefault();
  });
  // MET Norway, the US National Weather Service and OpenStreetMap ask every
  // client to name itself. Browsers cannot set this header, so the desktop app
  // sets it on every request that leaves the computer.
  const userAgent = `Pitwall/${app.getVersion()} (+https://github.com/Arthur-Brht/pitwall)`;
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ["https://*/*"] },
    (details, callback) =>
      callback({
        requestHeaders: { ...details.requestHeaders, "User-Agent": userAgent },
      }),
  );
  if (testing && process.env.PITWALL_SMOKE_OUTPUT)
    session.defaultSession.webRequest.onBeforeRequest((details, callback) =>
      callback({ cancel: !details.url.startsWith("http://localhost:") }),
    );
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
      { role: "fileMenu" },
      { role: "editMenu" },
      {
        label: "View",
        submenu: [
          { role: "reload" },
          { type: "separator" },
          { role: "resetZoom" },
          { role: "zoomIn" },
          { role: "zoomOut" },
          { type: "separator" },
          { role: "togglefullscreen" },
        ],
      },
      { role: "windowMenu" },
      {
        role: "help",
        submenu: [
          {
            label: "Pitwall documentation",
            click: () =>
              void openExternal("https://github.com/Arthur-Brht/pitwall"),
          },
        ],
      },
    ]),
  );
  while (!server) {
    try {
      server = await startDesktopServer(
        path.join(root, "dist"),
        testing && process.env.PITWALL_TEST_PORT
          ? Number(process.env.PITWALL_TEST_PORT)
          : identity.port,
      );
    } catch (error) {
      if (testing) throw error;
      const occupied = error.code === "EADDRINUSE";
      const { response } = await dialog.showMessageBox({
        type: "error",
        title: "Pitwall could not open",
        buttons: ["Try again", "Quit"],
        defaultId: 0,
        cancelId: 1,
        message: occupied
          ? "Another app is using Pitwall’s local address."
          : "Pitwall could not load its bundled files.",
        detail: occupied
          ? "Close any older Pitwall window or local server, then choose Try again. The other app has been left untouched."
          : "Reinstall Pitwall from the original download, then try again.",
      });
      if (response === 1) {
        app.quit();
        return;
      }
    }
  }
  if (
    app.isPackaged &&
    !testing &&
    ["win32", "darwin"].includes(process.platform)
  ) {
    updates = createUpdates({
      current: app.getVersion(),
      platform: process.platform,
      signedMac: metadata.signedMac,
      updater:
        process.platform === "win32" || metadata.signedMac
          ? electronUpdater.autoUpdater
          : null,
      open: (url) => shell.openExternal(url),
      notify: sendStatus,
    });
    ipcMain.on("updates:click", (event) => {
      if (
        event.sender === mainWindow?.webContents &&
        event.senderFrame === event.sender.mainFrame &&
        isAppPage(event.senderFrame.url, server.origin)
      )
        void updates.click();
    });
  }
  await createWindow();
  void updates?.check();
}

async function fatal(error) {
  if (testing) {
    console.error(error);
    // app.quit() would end with code 0 and hide the failure from the check.
    app.exit(1);
    return;
  }
  dialog.showErrorBox(
    "Pitwall could not open",
    "Please reopen Pitwall. If this continues, reinstall it from the original download.",
  );
  app.quit();
}
