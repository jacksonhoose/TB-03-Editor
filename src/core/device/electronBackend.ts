import type { BackupFolder } from "./backupDrive";

/**
 * Electron backend: the device files are read/written by the main process via
 * Node fs over IPC (exposed as window.tb03native.device in the preload). The
 * main process auto-detects the mounted TB-03 drive, so there's no folder
 * picker and no permission prompt.
 */

export function isElectron(): boolean {
  return !!window.tb03native?.isElectron;
}

export async function openElectronBackup(): Promise<BackupFolder | null> {
  const device = window.tb03native?.device;
  if (!device) throw new Error("Native device bridge unavailable");
  const opened = await device.open(); // auto-detect, or a native folder dialog
  if (!opened) return null; // none found and the user cancelled the dialog
  return {
    name: opened.name,
    readText: (filename) => device.read(opened.path, filename),
    writeText: (filename, text) => device.write(opened.path, filename, text),
    isMounted: () => device.isMounted(opened.path),
  };
}
