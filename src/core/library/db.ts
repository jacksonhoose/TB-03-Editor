/** Minimal promise wrapper over IndexedDB for the pattern library. */

const DB_NAME = "tb03-editor";
const DB_VERSION = 2;

export type StoreName = "patterns" | "sets" | "songs";

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("patterns")) db.createObjectStore("patterns", { keyPath: "id" });
      if (!db.objectStoreNames.contains("sets")) db.createObjectStore("sets", { keyPath: "id" });
      if (!db.objectStoreNames.contains("songs")) db.createObjectStore("songs", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
  });
  return dbPromise;
}

function run<T>(store: StoreName, mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const request = op(tx.objectStore(store));
        let result: T;
        request.onsuccess = () => (result = request.result);
        // Resolve on transaction COMMIT, not request success — otherwise a write
        // can be reported durable while its transaction is still able to abort.
        tx.oncomplete = () => resolve(result);
        tx.onabort = tx.onerror = () => reject(tx.error ?? request.error ?? new Error("IndexedDB transaction failed"));
      }),
  );
}

export function dbGetAll<T>(store: StoreName): Promise<T[]> {
  return run(store, "readonly", (s) => s.getAll() as IDBRequest<T[]>);
}

export function dbPut(store: StoreName, value: unknown): Promise<IDBValidKey> {
  return run(store, "readwrite", (s) => s.put(value));
}

export function dbDelete(store: StoreName, id: string): Promise<undefined> {
  return run(store, "readwrite", (s) => s.delete(id));
}
