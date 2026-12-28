import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { legacyNames, legacyText } from "../src/main/legacy-folder"
import { readLimited } from "../src/main/read-limited"
import { importLegacyFolder } from "../src/renderer/legacy-import"

let dir: string
beforeEach(async () => void (dir = await mkdtemp(join(tmpdir(), "st-legacy-"))))
afterEach(async () => await rm(dir, { recursive: true, force: true }))

describe("the old workspace folder", () => {
  it("is empty when the default one was never made, and a problem when a chosen one is missing", async () => {
    const gone = join(dir, "gone")
    expect(await legacyNames(gone, false)).toEqual([])
    await expect(legacyNames(gone, true)).rejects.toThrow()
  })

  it("gives only the files it lists", async () => {
    await writeFile(join(dir, "a.data.json"), "A")
    await writeFile(join(dir, "notes.txt"), "no")
    expect(await legacyNames(dir, true)).toEqual(["a.data.json"])
    expect(await legacyText(dir, "a.data.json")).toBe("A")
    await expect(legacyText(dir, "../secret.json")).rejects.toThrow("not found")
  })
})

describe("copying it into the app", () => {
  /** An app with its storage, and starts of it with what the folder answers (an Error: it cannot be read). */
  const app = () => {
    const stored = new Map<string, string>()
    const memory = new Map<string, string>()
    const problems: string[] = []
    const start = (folder: Record<string, string | Error> | Error, again = true) =>
      importLegacyFolder({
        source: {
          legacyFiles: async () => {
            if (folder instanceof Error) throw folder
            return Object.keys(folder)
          },
          legacyFile: async (n) => {
            const f = (folder as Record<string, string | Error>)[n]!
            if (f instanceof Error) throw f
            return f
          },
        },
        files: { create: async (n, t) => !stored.has(n) && !!stored.set(n, t) },
        memory: { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v) },
        retry: (p) => (problems.push(p), again),
      })
    return { stored, problems, start }
  }

  it("tries again after the folder could not be read", async () => {
    const { stored, start } = app()
    await start(new Error("drive not connected"))
    await start({ "a.json": "A" })
    expect([...stored]).toEqual([["a.json", "A"]])
  })

  it("copies the rest when one file cannot be read, and that one later", async () => {
    const { stored, problems, start } = app()
    await start({ "a.json": "A", "bad.json": new Error("denied"), "c.json": "C" })
    expect([...stored.keys()]).toEqual(["a.json", "c.json"])
    expect(problems.join()).toContain("bad.json")
    stored.delete("a.json") // by the person, in the app
    await start({ "a.json": "A", "bad.json": "B", "c.json": "C" })
    expect([...stored.keys()].sort()).toEqual(["bad.json", "c.json"])
  })

  it("keeps a file that is already there, and does not start again when it is done or given up", async () => {
    const done = app()
    done.stored.set("a.json", "mine")
    await done.start({ "a.json": "A" })
    await done.start({ "late.json": "L" })
    expect([...done.stored]).toEqual([["a.json", "mine"]])
    const givenUp = app()
    await givenUp.start(new Error("gone for good"), false)
    await givenUp.start({ "a.json": "A" })
    expect(givenUp.stored.size).toBe(0)
  })
})

describe("a download with a limit", () => {
  it("counts bytes, and gives the text when it fits", async () => {
    expect(await readLimited(new Response("₹₹"), 6)).toBe("₹₹")
    await expect(readLimited(new Response("₹₹"), 5)).rejects.toThrow("too large")
  })
})
