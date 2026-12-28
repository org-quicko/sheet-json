/** The workspace files, kept in IndexedDB as text under their file names. The web and desktop apps both use it. */
export interface IdbFiles {
  list(): Promise<string[]>
  read(name: string): Promise<string>
  write(name: string, text: string): Promise<void>
  /** Writes a new file. False, and nothing written, when the name is taken (also by another tab). */
  create(name: string, text: string): Promise<boolean>
  /** Moves a file to a free name, all or nothing. False, and nothing changed, when the name is taken. */
  rename(from: string, to: string): Promise<boolean>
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

/** Runs `fn` in one transaction. Done only when it is committed: a request can succeed and still be rolled back (storage full). */
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode)
      const req = fn(t.objectStore(STORE))
      t.oncomplete = () => resolve(req.result)
      t.onabort = () => reject(t.error ?? new Error("The browser did not store the change."))
    })
  } finally {
    db.close()
  }
}

/** False when `write` failed because the name is taken. */
const unlessTaken = (write: Promise<unknown>) =>
  write.then(
    () => true,
    (e) => {
      if ((e as Error | null)?.name === "ConstraintError") return false
      throw e
    },
  )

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
  create: (name, text) => unlessTaken(tx("readwrite", (s) => s.add(text, name))),
  async rename(from, to) {
    let found = false
    const moved = await unlessTaken(
      tx("readwrite", (s) => {
        const get = s.get(from)
        get.onsuccess = () => {
          found = typeof get.result === "string"
          if (!found) return
          s.add(get.result, to)
          s.delete(from)
        }
        return get
      }),
    )
    if (!found) throw new Error(`File not found: ${from}`)
    return moved
  },
  async remove(name) {
    await tx("readwrite", (s) => s.delete(name))
  },
}
