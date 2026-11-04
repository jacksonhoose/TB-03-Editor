import type { BackupFolder } from "./backupDrive";
import { isElectron, openElectronBackup } from "./electronBackend";
import { openWebBackup } from "./webBackend";

/**
 * Open the device's backup folder using whichever backend fits the host:
 * native Node fs in Electron (auto-detect), File System Access in the browser.
 * Returns null if the user cancelled; throws if the environment can't reach it.
 */
export function openBackup(): Promise<BackupFolder | null> {
  return isElectron() ? openElectronBackup() : openWebBackup();
}
