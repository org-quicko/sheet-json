import type { Platform } from "./platform"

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

function pickFile(): Promise<{ name: string; text: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = ".json,application/json"
    input.onchange = async () => {
      const f = input.files?.[0]
      resolve(f ? { name: f.name, text: await f.text() } : null)
    }
    input.oncancel = () => resolve(null)
    input.click()
  })
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }))
  const a = document.createElement("a")
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Browser implementation: workspace files live in IndexedDB. */
export function createWebPlatform(): Platform {
  return {
    kind: "web",
    capabilities: { mcp: false, generators: false, folder: false },
    async location() {
      return "Browser storage"
    },
    async listFiles() {
      return ((await tx("readonly", (s) => s.getAllKeys())) as string[]).sort()
    },
    async readFile(name) {
      const v = await tx("readonly", (s) => s.get(name))
      if (typeof v !== "string") throw new Error(`File not found: ${name}`)
      return v
    },
    async writeFile(name, text) {
      await tx("readwrite", (s) => s.put(text, name))
    },
    async deleteFile(name) {
      await tx("readwrite", (s) => s.delete(name))
    },
    openFileDialog: pickFile,
    async exportFile(name, text) {
      const w = window as any
      if (w.showSaveFilePicker) {
        try {
          const handle = await w.showSaveFilePicker({ suggestedName: name, types: [{ description: "JSON", accept: { "application/json": [".json"] } }] })
          const writable = await handle.createWritable()
          await writable.write(text)
          await writable.close()
          return handle.name as string
        } catch (e) {
          if ((e as Error).name === "AbortError") return null
        }
      }
      download(name, text)
      return name
    },
  }
}
