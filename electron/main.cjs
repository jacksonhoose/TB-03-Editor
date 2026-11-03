const { app, BrowserWindow, session } = require("electron");
const path = require("node:path");

// Set by the electron:dev script; absent in a built/preview run (loads dist).
const DEV_URL = process.env.ELECTRON_DEV_URL;

function createWindow() {
  const win = new BrowserWindow({
    width: 1320,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#141518",
    title: "TB-03 Editor",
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

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(isMidi(permission)));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => isMidi(permission));

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
