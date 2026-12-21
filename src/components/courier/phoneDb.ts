import type { KeptFile } from "@/lib/parcelDraft";

/** The driver app's own database on the phone: what was filled in for a parcel, and the steps not sent yet. */
const STORES = { drafts: "parcel", steps: "key" } as const;

/** One operation on it. Undefined when the phone has none (private browsing) or no room: the app works without. */
export async function onPhone<T>(store: keyof typeof STORES, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<{ result: T } | undefined> {
  try {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("cn-courier", 2);
      r.onupgradeneeded = () => {
        for (const [name, keyPath] of Object.entries(STORES)) if (!r.result.objectStoreNames.contains(name)) r.result.createObjectStore(name, { keyPath });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const r = run(tx.objectStore(store));
        tx.oncomplete = () => resolve({ result: r.result });
        tx.onabort = tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    return undefined;
  }
}

export const toKept = async (f: File | null): Promise<KeptFile | null> => f && { data: await f.arrayBuffer(), name: f.name, type: f.type };
export const toFile = (k: KeptFile | null): File | null => k && new File([k.data], k.name, { type: k.type });
