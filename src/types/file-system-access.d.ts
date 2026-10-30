// Chrome's directory picker (WICG File System Access) — not yet in lib.dom.
interface Window {
  showDirectoryPicker(options?: {
    id?: string;
    mode?: "read" | "readwrite";
  }): Promise<FileSystemDirectoryHandle>;
}
