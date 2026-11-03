const { contextBridge } = require("electron");

// Expose a minimal, safe surface to the renderer. For now just a flag so the
// app can tell it's running in Electron; the native device-file bridge (Node
// fs over IPC) will be added here in the next pass.
contextBridge.exposeInMainWorld("tb03native", {
  isElectron: true,
});
