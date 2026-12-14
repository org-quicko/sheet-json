import type { Platform } from "#lib/platform"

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

const JSON_TYPES = [{ description: "JSON", accept: { "application/json": [".json"] } }]

/** Browser implementation: workspace files live in IndexedDB; files opened from disk use File System Access handles. */
export function createWebPlatform(): Platform {
  const w = window as any
  const hasFS = typeof w.showOpenFilePicker === "function" && typeof w.showSaveFilePicker === "function"
  const handles = new Map<string, any>()
  let seq = 0
  const keyFor = (handle: any) => {
    for (const [k, h] of handles) if (h === handle) return k
    const k = `fs://${++seq}/${handle.name}`
    handles.set(k, handle)
    return k
  }
  const fsOnly = hasFS
    ? {
        async openFromDisk() {
          try {
            const picked: any[] = await w.showOpenFilePicker({ multiple: true, types: JSON_TYPES })
            const out: { key: string; text: string }[] = []
            for (const h of picked) {
              const prior = [...handles].find(([, x]) => x === h || false)
              const key = prior ? prior[0] : keyFor(h)
              out.push({ key, text: await (await h.getFile()).text() })
            }
            return out
          } catch (e) {
            if ((e as Error).name === "AbortError") return null
            throw e
          }
        },
        async saveAs(suggestedName: string, text: string) {
          try {
            const h = await w.showSaveFilePicker({ suggestedName, types: JSON_TYPES })
            const wr = await h.createWritable()
            await wr.write(text)
            await wr.close()
            return { key: keyFor(h) }
          } catch (e) {
            if ((e as Error).name === "AbortError") return null
            throw e
          }
        },
      }
    : {}
  return {
    ...fsOnly,
    kind: "web",
    capabilities: { mcp: false, generators: false, folder: false },
    async location() {
      return "Browser storage"
    },
    async listFiles() {
      return ((await tx("readonly", (s) => s.getAllKeys())) as string[]).sort()
    },
    async readFile(name) {
      const h = handles.get(name)
      if (h) return (await h.getFile()).text()
      const v = await tx("readonly", (s) => s.get(name))
      if (typeof v !== "string") throw new Error(`File not found: ${name}`)
      return v
    },
    async writeFile(name, text) {
      const h = handles.get(name)
      if (h) {
        const wr = await h.createWritable()
        await wr.write(text)
        await wr.close()
        return
      }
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
