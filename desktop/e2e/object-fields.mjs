// End-to-end check of object fields: when a field's type is object, the Schema view lets you define its keys.
//   node e2e/object-fields.mjs web       starts the Vite dev server and drives it in Chromium (set CHROMIUM_PATH to use an installed one)
//   node e2e/object-fields.mjs desktop   builds the Electron app and drives the real window (needs a display, e.g. xvfb-run)
import { chromium, _electron } from "playwright"
import { spawn, execSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const target = process.argv[2] === "desktop" ? "desktop" : "web"
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sheet-tools-object-"))
let failures = 0
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) failures++
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`)
}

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

const rail = async (name) => {
  const b = page.getByRole("button", { name, exact: true })
  if ((await b.getAttribute("aria-pressed")) !== "true") await b.click()
}
const dialog = () => page.getByRole("dialog")
const fieldNames = async () => page.locator("[role=row][data-field]").evaluateAll((rs) => rs.map((r) => r.dataset.field))
const exportedPath = path.join(tmp, "exported.schema.json")
/** The open schema, as Export schema… writes it (unsaved changes included). */
const exported = async () => {
  if (target === "desktop") {
    fs.rmSync(exportedPath, { force: true })
    await app.evaluate(({ dialog }, f) => void (dialog.showSaveDialog = async () => ({ canceled: false, filePath: f })), exportedPath)
  } else await page.evaluate(() => (window.__exported = undefined))
  await page.getByRole("button", { name: "File", exact: true }).click()
  await page.getByRole("menuitem", { name: /^Export schema…/ }).click()
  await page.waitForTimeout(600)
  const text = target === "desktop" ? (fs.existsSync(exportedPath) ? fs.readFileSync(exportedPath, "utf8") : "{}") : ((await page.evaluate(() => window.__exported?.text)) ?? "{}")
  return JSON.parse(text)
}
const addressSchema = async () => {
  const table = (await exported()).properties.sheets.items.oneOf[0].properties.blocks.items.oneOf[0]
  return table.properties.rows.items.items[2]
}

try {
  if (await page.getByRole("button", { name: /Skip for now/ }).isVisible()) await page.getByRole("button", { name: /Skip for now/ }).click()
  await rail("Schemas")
  await page.getByRole("button", { name: "Import schema…" }).first().click()
  await dialog().getByRole("tab", { name: "Paste" }).click()
  await dialog().getByLabel("JSON").fill(fs.readFileSync(path.join(root, "e2e/fixtures/crew.schema.json"), "utf8"))
  await dialog().getByRole("button", { name: "Import", exact: true }).click()
  await page.waitForTimeout(800)
  await page.locator('[data-node="block:sheet_1/people"]').click()
  check("the Schema view lists the fields", await fieldNames(), ["name", "age"])

  // A new field set to object: any object is allowed until it has keys.
  await page.getByLabel("New field name").fill("address")
  await page.getByLabel("New field name").press("Enter")
  await page.getByLabel("Type of address").selectOption("object")
  check("an object field offers a row to add its keys", await page.getByLabel("New key of address").isVisible(), true)
  check("with no keys, the schema allows any object", (await addressSchema()).properties, undefined)

  // Keys of the object: a required string and an optional integer.
  for (const key of ["city", "pin"]) {
    await page.getByLabel("New key of address").fill(key)
    await page.getByLabel("New key of address").press("Enter")
  }
  await page.getByLabel("Required: city").check()
  await page.getByLabel("Type of pin").selectOption("integer")
  check("the keys show below the object field", await fieldNames(), ["name", "age", "address", "city", "pin"])
  const s = await addressSchema()
  check("the schema writes the keys of the object", [s.properties.city.type, s.properties.pin.type, s.required, s.additionalProperties], ["string", ["integer", "null"], ["city"], false])

  // A key name can be used once in an object.
  await page.getByLabel("New key of address").fill("city")
  await page.getByLabel("New key of address").press("Enter")
  await page.waitForTimeout(300)
  check("a second key with the same name is refused", [(await page.getByText(/already has a key named "city"/).count()) > 0, await fieldNames()], [true, ["name", "age", "address", "city", "pin"]])

  // Keys can be hidden, and a removed key is gone from the schema.
  await page.getByLabel("Hide keys of address").click()
  check("the keys can be hidden", await fieldNames(), ["name", "age", "address"])
  await page.getByLabel("Show keys of address").click()
  await page.locator('[role=row][data-field="pin"]').hover()
  await page.getByLabel("Delete field pin").click()
  check("a removed key is gone from the schema", Object.keys((await addressSchema()).properties), ["city"])

  // Another type drops the keys.
  await page.getByLabel("Type of address").selectOption("string")
  check("another type drops the keys", [await fieldNames(), (await addressSchema()).properties], [["name", "age", "address"], undefined])
} catch (e) {
  failures++
  console.log("FAIL", e.message)
} finally {
  await browser?.close()
  await app?.close()
  if (server?.pid) try { process.kill(-server.pid) } catch {}
  fs.rmSync(tmp, { recursive: true, force: true })
}
console.log(failures ? `${failures} failed` : "all passed")
process.exit(failures ? 1 : 0)
