const { contextBridge, ipcRenderer } = require("electron");

// Minimal, safe surface for the renderer: an Electron flag and the device-file
// bridge. The main process does the actual Node fs work (main.cjs).
contextBridge.exposeInMainWorld("tb03native", {
  isElectron: true,
  device: {
    open: () => ipcRenderer.invoke("device:open"),
    read: (path, filename) => ipcRenderer.invoke("device:read", path, filename),
    write: (path, filename, text) => ipcRenderer.invoke("device:write", path, filename, text),
    isMounted: (path) => ipcRenderer.invoke("device:isMounted", path),
  },
});
