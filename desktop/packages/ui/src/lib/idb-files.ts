/** The workspace files, kept in IndexedDB as text under their file names. The web and desktop apps both use it. */
export interface IdbFiles {
  list(): Promise<string[]>
  read(name: string): Promise<string>
  write(name: string, text: string): Promise<void>
  remove(name: string): Promise<void>
}

const DB = "sheet-tools-web"
const STORE = "files"

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE))
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export const idbFiles: IdbFiles = {
  async list() {
    return ((await tx("readonly", (s) => s.getAllKeys())) as string[]).sort()
  },
  async read(name) {
    const v = await tx("readonly", (s) => s.get(name))
    if (typeof v !== "string") throw new Error(`File not found: ${name}`)
    return v
  },
  async write(name, text) {
    await tx("readwrite", (s) => s.put(text, name))
  },
  async remove(name) {
    await tx("readwrite", (s) => s.delete(name))
  },
}
