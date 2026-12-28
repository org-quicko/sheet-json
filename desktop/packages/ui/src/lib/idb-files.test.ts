import "fake-indexeddb/auto"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { idbFiles } from "./idb-files"

/** The next write succeeds as a request, and is then rolled back, the way a browser does when storage is full. */
function storageFull(method: "put" | "add") {
  const real = IDBObjectStore.prototype[method]
  vi.spyOn(IDBObjectStore.prototype, method).mockImplementationOnce(function (this: IDBObjectStore, ...args) {
    const req = real.apply(this, args as [unknown, IDBValidKey])
    req.addEventListener("success", () => this.transaction.abort())
    return req
  })
}

beforeEach(async () => {
  for (const f of await idbFiles.list()) await idbFiles.remove(f)
  await idbFiles.write("a.data.json", "A")
})
afterEach(() => void vi.restoreAllMocks())

it("reports a write that the browser rolled back", async () => {
  storageFull("put")
  await expect(idbFiles.write("a.data.json", "new")).rejects.toBeTruthy()
  expect(await idbFiles.read("a.data.json")).toBe("A")
})

it("keeps the file when a rename is rolled back", async () => {
  storageFull("add")
  await expect(idbFiles.rename("a.data.json", "b.data.json")).rejects.toBeTruthy()
  expect(await idbFiles.list()).toEqual(["a.data.json"])
})

it("does not replace a file with a new or renamed one", async () => {
  await idbFiles.write("b.data.json", "B")
  expect(await idbFiles.create("b.data.json", "new")).toBe(false)
  expect(await idbFiles.rename("a.data.json", "b.data.json")).toBe(false)
  expect([await idbFiles.read("a.data.json"), await idbFiles.read("b.data.json")]).toEqual(["A", "B"])
})

it("moves a file to a free name", async () => {
  expect(await idbFiles.rename("a.data.json", "b.data.json")).toBe(true)
  expect(await idbFiles.list()).toEqual(["b.data.json"])
  await expect(idbFiles.rename("gone.data.json", "c.data.json")).rejects.toThrow("not found")
})
