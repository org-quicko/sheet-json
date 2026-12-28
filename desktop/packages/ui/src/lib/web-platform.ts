import type { Platform } from "#lib/platform"
import { idbFiles } from "#lib/idb-files"

/** Pick a .json file from the user's disk and return a copy of its contents. */
function pickFile(): Promise<{ name: string; text: string } | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = ".json,application/json"
    input.onchange = () => {
      const f = input.files?.[0]
      if (!f) return resolve(null)
      f.text().then((text) => resolve({ name: f.name, text }), () => reject(new Error(`${f.name} cannot be read.`)))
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

/** Browser implementation: all files live in IndexedDB. A file opened from disk is copied in; export saves a copy out. */
export function createWebPlatform(): Platform {
  return {
    kind: "web",
    capabilities: { mcp: false, generators: false, folder: false },
    async location() {
      return "Browser storage"
    },
    listFiles: () => idbFiles.list(),
    readFile: (name) => idbFiles.read(name),
    writeFile: (name, text) => idbFiles.write(name, text),
    createFile: (name, text) => idbFiles.create(name, text),
    renameFile: (from, to) => idbFiles.rename(from, to),
    deleteFile: (name) => idbFiles.remove(name),
    openFileDialog: pickFile,
    async fetchText(url) {
      let res: Response
      try {
        res = await fetch(url, { signal: AbortSignal.timeout(30_000) })
      } catch (e) {
        if ((e as Error).name === "TimeoutError") throw new Error("the server did not answer in 30 seconds.", { cause: e })
        throw new Error("the server cannot be reached, or it does not let browsers read the file (CORS). Download the file and import it from disk, or paste its text.", { cause: e })
      }
      if (!res.ok) throw new Error(`the server answered ${res.status} ${res.statusText}`.trim())
      return res.text()
    },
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
