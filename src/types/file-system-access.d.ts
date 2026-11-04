// Chrome's directory picker (WICG File System Access) — not yet in lib.dom.
interface Window {
  showDirectoryPicker(options?: {
    id?: string;
    mode?: "read" | "readwrite";
  }): Promise<FileSystemDirectoryHandle>;

  // Exposed by the Electron preload (electron/preload.cjs). Absent in the browser.
  tb03native?: {
    isElectron?: boolean;
    device?: {
      open(): Promise<{ path: string; name: string } | null>;
      read(path: string, filename: string): Promise<string>;
      write(path: string, filename: string, text: string): Promise<void>;
      isMounted(path: string): Promise<boolean>;
    };
  };
}
