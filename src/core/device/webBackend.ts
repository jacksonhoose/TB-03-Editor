import type { BackupFolder } from "./backupDrive";
import { slotFilename } from "./files";

const FINGERPRINT_FILE = slotFilename(0); // TB03_PTN1_01.PRM

/**
 * File System Access backend (Chrome/Edge in the browser, and in Electron's
 * renderer). The user picks the volume root or the BACKUP folder; we resolve to
 * BACKUP and wrap the directory handle as a BackupFolder.
 */
class WebBackupFolder implements BackupFolder {
  readonly name: string;
  private dir: FileSystemDirectoryHandle;
  constructor(name: string, dir: FileSystemDirectoryHandle) {
    this.name = name;
    this.dir = dir;
  }

  async readText(filename: string): Promise<string> {
    const handle = await this.dir.getFileHandle(filename);
    const file = await handle.getFile();
    return file.text();
  }

  async writeText(filename: string, text: string): Promise<void> {
    const handle = await this.dir.getFileHandle(filename);
    const writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
  }

  async isMounted(): Promise<boolean> {
    try {
      await this.dir.getFileHandle(FINGERPRINT_FILE);
      return true;
    } catch {
      return false; // handle invalidated — the drive unmounted
    }
  }

  async ensureWritable(): Promise<void> {
    const h = this.dir as FileSystemDirectoryHandle & {
      queryPermission?: (d: { mode: string }) => Promise<PermissionState>;
      requestPermission?: (d: { mode: string }) => Promise<PermissionState>;
    };
    if (!h.queryPermission) return;
    let state = await h.queryPermission({ mode: "readwrite" });
    if (state === "prompt") state = (await h.requestPermission?.({ mode: "readwrite" })) ?? state;
    if (state !== "granted") throw new Error("Write permission for the device folder was not granted");
  }
}

export async function openWebBackup(): Promise<BackupFolder | null> {
  if (typeof window.showDirectoryPicker !== "function") {
    throw new Error(
      "This browser doesn't expose the File System Access API, which is needed to reach the TB-03 drive. Use Google Chrome or Edge (Brave and others ship without it).",
    );
  }
  let picked: FileSystemDirectoryHandle;
  try {
    picked = await window.showDirectoryPicker({ id: "tb03-backup", mode: "readwrite" });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return null; // user cancelled
    throw new Error(`Folder picker failed: ${e instanceof Error ? e.message : e}`);
  }
  let dir = picked;
  try {
    dir = await picked.getDirectoryHandle("BACKUP");
  } catch {
    // The user may have picked the BACKUP folder itself — use it as-is.
  }
  return new WebBackupFolder(picked.name, dir);
}
