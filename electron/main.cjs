const { app, BrowserWindow, session, ipcMain, dialog } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const fssync = require("node:fs");

// Set by the electron:dev script; absent in a built/preview run (loads dist).
const DEV_URL = process.env.ELECTRON_DEV_URL;

function createWindow() {
  const win = new BrowserWindow({
    width: 1320,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#141518",
    title: "TeeBee-03 Editor",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (DEV_URL) {
    win.loadURL(DEV_URL);
  } else {
    win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }
}

// Electron has no user-facing permission UI, so grant Web MIDI (incl. SysEx)
// ourselves — the whole app depends on it.
const isMidi = (permission) => permission === "midi" || permission === "midiSysex";

// --- Device file bridge (Node fs) -----------------------------------------
const FINGERPRINT = "TB03_PTN1_01.PRM";
// Only device files may be read/written through the bridge.
const DEVICE_FILE = /^TB03_(PTN[1-4]_\d{2}|TRACK[1-7])\.PRM$/;

async function findBackupFolder() {
  // macOS mounts removable volumes under /Volumes; the TB-03 appears as a
  // drive with a BACKUP folder. Scan for the first one that fingerprints.
  try {
    for (const name of await fs.readdir("/Volumes")) {
      const backup = path.join("/Volumes", name, "BACKUP");
      if (fssync.existsSync(path.join(backup, FINGERPRINT))) return { path: backup, name };
    }
  } catch {
    // no /Volumes (non-macOS) — fall through to the dialog
  }
  return null;
}

function registerDeviceBridge() {
  ipcMain.handle("device:open", async () => {
    const found = await findBackupFolder();
    if (found) return found;
    // Fallback: let the user point at the drive or its BACKUP folder.
    const res = await dialog.showOpenDialog({
      title: "Select the TB-03 drive",
      message: "Select the TB-03 drive (or its BACKUP folder)",
      properties: ["openDirectory"],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    let dir = res.filePaths[0];
    if (fssync.existsSync(path.join(dir, "BACKUP", FINGERPRINT))) dir = path.join(dir, "BACKUP");
    return { path: dir, name: path.basename(res.filePaths[0]) };
  });

  ipcMain.handle("device:read", async (_e, folderPath, filename) => {
    if (!DEVICE_FILE.test(filename)) throw new Error(`refused: ${filename}`);
    return fs.readFile(path.join(folderPath, filename), "utf8");
  });

  ipcMain.handle("device:write", async (_e, folderPath, filename, text) => {
    if (!DEVICE_FILE.test(filename)) throw new Error(`refused: ${filename}`);
    await fs.writeFile(path.join(folderPath, filename), text, "utf8");
  });

  // Cheap mount check — the folder (and its fingerprint file) vanishes on unmount.
  ipcMain.handle("device:isMounted", (_e, folderPath) =>
    fssync.existsSync(path.join(folderPath, FINGERPRINT)),
  );
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(isMidi(permission)));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => isMidi(permission));

  registerDeviceBridge();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
