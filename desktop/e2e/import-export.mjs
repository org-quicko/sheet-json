// End-to-end check of importing (from a file, pasted text and a URL) and of exporting a schema.
//   node e2e/import-export.mjs web       starts the Vite dev server and drives it in Chromium (set CHROMIUM_PATH to use an installed one)
//   node e2e/import-export.mjs desktop   builds the Electron app and drives the real window (needs a display, e.g. xvfb-run)
import { chromium, _electron } from "playwright"
import { spawn, execSync } from "node:child_process"
import { createServer } from "node:http"
import { fileURLToPath } from "node:url"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const target = process.argv[2] === "desktop" ? "desktop" : "web"
const schemaText = fs.readFileSync(path.join(root, "e2e/fixtures/crew.schema.json"), "utf8")
const workbook = (name, rows) => JSON.stringify({ "@entity": "workbook", name, sheets: [{ "@entity": "sheet", name: "sheet_1", blocks: [{ "@entity": "table", name: "people", header: ["name", "age"], rows }] }] })
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sheet-tools-import-"))
let failures = 0
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) failures++
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`)
}

// A local server for the URL imports. Only some paths let browsers read them (CORS).
const served = {
  "/team.data.json": { body: workbook("team", [["Asha", 31]]), cors: true },
  "/locked.data.json": { body: workbook("locked", [["Ben", 27]]), cors: false },
}
const files = createServer((req, res) => {
  const f = served[req.url]
  if (!f) return res.writeHead(404, { "access-control-allow-origin": "*" }).end("not found")
  res.writeHead(200, { "content-type": "application/json", ...(f.cors ? { "access-control-allow-origin": "*" } : {}) }).end(f.body)
})
await new Promise((r) => files.listen(0, "127.0.0.1", r))
const base = `http://127.0.0.1:${files.address().port}`

let server, browser, app, page
if (target === "web") {
  server = spawn("pnpm", ["--filter", "@sheet-tools/web", "dev", "--port", "5199", "--strictPort"], { cwd: root, stdio: "ignore", detached: true })
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch("http://localhost:5199/")).ok) break
    } catch {}
    await new Promise((r) => setTimeout(r, 500))
  }
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  page = await browser.newPage({ viewport: { width: 1360, height: 780 } })
  // Keep what the app exports, in place of the browser's save dialog.
  await page.addInitScript(() => {
    window.showSaveFilePicker = async ({ suggestedName }) => ({ name: suggestedName, createWritable: async () => ({ write: async (t) => (window.__exported = { name: suggestedName, text: t }), close: async () => {} }) })
  })
  await page.goto("http://localhost:5199/")
} else {
  execSync("pnpm --filter @sheet-tools/desktop build", { cwd: root, stdio: "ignore" })
  const electronPath = (await import("node:module")).createRequire(path.join(root, "apps/desktop/package.json"))("electron")
  const oldFolder = path.join(tmp, "old-folder")
  fs.mkdirSync(oldFolder)
  app = await _electron.launch({ executablePath: electronPath, args: [path.join(root, "apps/desktop"), "--no-sandbox", "--disable-gpu", `--user-data-dir=${path.join(tmp, ".user")}`], env: { ...process.env, SHEET_TOOLS_WORKSPACE: oldFolder } })
  page = await app.firstWindow()
}
await page.waitForLoadState()
await page.waitForTimeout(1500)

const stored = (name) =>
  page.evaluate(
    (name) =>
      new Promise((resolve) => {
        const open = indexedDB.open("sheet-tools-web", 1)
        open.onsuccess = () => {
          const s = open.result.transaction("files").objectStore("files")
          const req = name ? s.get(name) : s.getAllKeys()
          req.onsuccess = () => resolve(req.result)
        }
      }),
    name,
  )
const rail = async (name) => {
  const b = page.getByRole("button", { name, exact: true })
  if ((await b.getAttribute("aria-pressed")) !== "true") await b.click()
}
const dialog = () => page.getByRole("dialog")
const toastShown = async (re) => (await page.getByText(re).count()) > 0
const tab = (name) => dialog().getByRole("tab", { name })
/** Makes the next file pick return `file`. */
const pickNext = async (file) => {
  if (target === "desktop") await app.evaluate(({ dialog }, f) => void (dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] })), file)
  else page.once("filechooser", (c) => void c.setFiles(file))
}
const headers = async () => (await page.getByRole("columnheader").allInnerTexts()).map((t) => t.split("\n")[0]).filter(Boolean)

try {
  if (await page.getByRole("button", { name: /Skip for now/ }).isVisible()) await page.getByRole("button", { name: /Skip for now/ }).click()

  // Paste: a schema, with no name given, takes the name in its JSON.
  await rail("Schemas")
  await page.getByRole("button", { name: "Import schema…" }).first().click()
  check("the Import dialog offers File, Paste and URL", await dialog().getByRole("tab").allInnerTexts(), ["File", "Paste", "URL"])
  await tab("Paste").click()
  await dialog().getByLabel("JSON").fill(schemaText)
  await dialog().getByRole("button", { name: "Import", exact: true }).click()
  await page.waitForTimeout(600)
  check("pasted schema: stored under the name in its JSON", (await stored()).includes("crew.schema.json"), true)
  check("pasted schema: the dialog closes and the schema is listed", [await dialog().count(), await page.locator('[data-node="schema:crew.schema.json"]').isVisible()], [0, true])

  // Paste: a schema into Import workbook is refused, and nothing is stored.
  await rail("Workbooks")
  await page.getByRole("button", { name: "Import workbook…" }).first().click()
  await tab("Paste").click()
  await dialog().getByLabel("JSON").fill(schemaText)
  await dialog().getByLabel(/File name/).fill("wrong")
  await dialog().getByRole("button", { name: "Import", exact: true }).click()
  await page.waitForTimeout(400)
  check("pasted schema into Import workbook: refused", [await toastShown(/looks like a schema, not a workbook/), (await stored()).some((f) => f.startsWith("wrong")), await dialog().count()], [true, false, 1])

  // Paste: text that is not JSON is refused.
  await dialog().getByLabel("JSON").fill("{ not json")
  await dialog().getByRole("button", { name: "Import", exact: true }).click()
  await page.waitForTimeout(400)
  check("pasted text that is not JSON: refused", await toastShown(/Could not read wrong/), true)

  // URL: a workbook, named by the last part of the address.
  await tab("URL").click()
  await dialog().getByLabel("Address").fill(`${base}/team.data.json`)
  await dialog().getByRole("button", { name: "Import", exact: true }).click()
  await page.waitForTimeout(800)
  check("URL workbook: stored under the name in the address", JSON.parse(await stored("team.data.json")).name, "team")
  check("URL workbook: opens in the Data view", (await headers()).slice(0, 2), ["name", "age"])

  // URL: an address that is not found, and one the browser may not read (CORS: web only).
  await page.getByRole("button", { name: "Import workbook…" }).first().click()
  await tab("URL").click()
  await dialog().getByLabel("Address").fill(`${base}/missing.data.json`)
  await dialog().getByRole("button", { name: "Import", exact: true }).click()
  await page.waitForTimeout(600)
  check("URL not found: refused with the status", await toastShown(/answered 404/), true)
  await dialog().getByLabel("Address").fill(`${base}/locked.data.json`)
  await dialog().getByRole("button", { name: "Import", exact: true }).click()
  await page.waitForTimeout(800)
  if (target === "web") check("URL without CORS (web): refused with a way forward", [await toastShown(/CORS/), (await stored()).includes("locked.data.json")], [true, false])
  else check("URL without CORS (desktop): imported, as the main process downloads it", (await stored()).includes("locked.data.json"), true)
  if (await dialog().count()) await page.keyboard.press("Escape")

  // File: from the File menu.
  const local = path.join(tmp, "local.data.json")
  fs.writeFileSync(local, workbook("local", [["Chen", 45]]))
  await pickNext(local)
  await page.getByRole("button", { name: "File", exact: true }).click()
  await page.getByRole("menuitem", { name: /^Import…/ }).click()
  check("the dialog keeps the last source it used", await tab("URL").getAttribute("aria-selected"), "true")
  await tab("File").click()
  await dialog().getByRole("button", { name: "Choose file…" }).click()
  await page.waitForTimeout(800)
  check("file: stored under its name", (await stored()).includes("local.data.json"), true)

  // Keys typed in the dialog do not reach the workbook behind it.
  const rows = async () => (await page.getByText(/^\d+ rows?$/).first().innerText())
  await page.getByRole("gridcell").first().click()
  const before = await rows()
  await page.getByRole("button", { name: "Import workbook…" }).first().click()
  await tab("Paste").click()
  await dialog().getByLabel("JSON").press("ControlOrMeta+Shift+Backspace")
  await dialog().getByLabel("JSON").press("ControlOrMeta+Enter")
  check("workbook shortcuts in the dialog: the rows stay as they are", await rows(), before)
  await page.keyboard.press("Escape")
  await dialog().waitFor({ state: "hidden" })
  await page.getByRole("gridcell").first().click()
  await page.keyboard.press("ControlOrMeta+Shift+Backspace")
  check("the same shortcut without a dialog: the row is deleted", (await rows()) !== before, true)

  // Export: the open schema, from the File menu and from the Explorer's menu.
  const exportedPath = path.join(tmp, "exported.schema.json")
  if (target === "desktop") await app.evaluate(({ dialog }, f) => void (dialog.showSaveDialog = async () => ({ canceled: false, filePath: f })), exportedPath)
  const exported = async () => (target === "desktop" ? (fs.existsSync(exportedPath) ? fs.readFileSync(exportedPath, "utf8") : "") : ((await page.evaluate(() => window.__exported?.text)) ?? ""))
  await rail("Schemas")
  await page.locator('[data-node="schema:crew.schema.json"]').click()
  await page.getByRole("button", { name: "File", exact: true }).click()
  await page.getByRole("menuitem", { name: /^Export schema…/ }).click()
  await page.waitForTimeout(600)
  check("Export schema… (File menu): the schema is saved", JSON.parse((await exported()) || "{}").properties?.name?.enum, ["crew"])
  if (target === "desktop") fs.rmSync(exportedPath)
  else await page.evaluate(() => (window.__exported = undefined))
  await page.locator('[data-node="schema:crew.schema.json"]').click({ button: "right" })
  await page.getByRole("menuitem", { name: "Export schema…" }).click()
  await page.waitForTimeout(600)
  check("Export schema… (Explorer menu): the schema is saved", JSON.parse((await exported()) || "{}").properties?.name?.enum, ["crew"])
} catch (e) {
  failures++
  console.log("FAIL", e.message)
} finally {
  await browser?.close()
  await app?.close()
  files.close()
  if (server?.pid) try { process.kill(-server.pid) } catch {}
  fs.rmSync(tmp, { recursive: true, force: true })
}
console.log(failures ? `${failures} failed` : "all passed")
process.exit(failures ? 1 : 0)
