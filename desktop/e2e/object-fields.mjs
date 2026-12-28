// End-to-end check of object fields: when a field's type is object, a dialog lets you allow any object or define its keys, as a tree.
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
const dialog = () => page.getByRole("dialog").last()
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

  const keysButton = () => page.getByRole("button", { name: "Keys of address", exact: true })
  const option = (name) => dialog().getByRole("radio", { name: new RegExp(name) })
  const addKey = async (object, key) => {
    await page.getByLabel(`New key of ${object}`).fill(key)
    await page.getByLabel(`New key of ${object}`).press("Enter")
  }

  // A field set to object asks at once: any object (no schema) or its keys.
  await page.getByLabel("New field name").fill("address")
  await page.getByLabel("New field name").press("Enter")
  await page.getByLabel("Type of address").selectOption("object")
  check("choosing object opens the keys dialog, on Any object", [await dialog().getByRole("heading").innerText(), await option("Any object").isChecked()], ["Keys of address", true])
  await dialog().getByRole("button", { name: "Save" }).click()
  check("Any object: the field shows it, and the schema has no keys", [await keysButton().innerText(), (await addressSchema()).properties], ["Any object", undefined])

  // Define its keys: a required string and an optional integer.
  await keysButton().click()
  await option("Define its keys").check()
  await addKey("address", "city")
  await addKey("address", "pin")
  await page.getByLabel("Required: city").check()
  await page.getByLabel("Type of pin").selectOption("integer")
  await addKey("address", "city")
  check("a key name can be used once", (await page.getByText(/already has a key named "city"/).count()) > 0, true)
  await dialog().getByRole("button", { name: "Save" }).click()
  check("Save closes the dialog, and the field lists its keys", [await page.getByRole("dialog").count(), await keysButton().innerText()], [0, "city, pin"])
  check("the keys are not rows of the table", await fieldNames(), ["name", "age", "address"])
  let s = await addressSchema()
  check("the schema writes the keys of the object", [s.properties.city.type, s.properties.pin.type, s.required, s.additionalProperties], ["string", ["integer", "null"], ["city"], false])

  // A key that is an object shows its keys as rows below it, in the same dialog.
  await keysButton().click()
  check("the dialog opens on the keys it has", await option("Define its keys").isChecked(), true)
  await addKey("address", "geo")
  await page.getByLabel("Type of geo").selectOption("object")
  check("an object key adds rows for its keys below it, in the same dialog", [await page.getByRole("dialog").count(), await page.getByLabel("New key of geo").isVisible()], [1, true])
  await addKey("geo", "lat")
  await page.getByLabel("Type of lat").selectOption("number")
  const rowsInDialog = () => dialog().locator("[role=row][data-field]").evaluateAll((rs) => rs.map((r) => r.dataset.field))
  check("the keys of geo are below it", await rowsInDialog(), ["city", "pin", "geo", "lat"])
  await page.getByLabel("Hide keys of geo").click()
  check("the keys of geo can be hidden", [await rowsInDialog(), await page.getByRole("button", { name: "Keys of geo", exact: true }).innerText()], [["city", "pin", "geo"], "lat"])
  await dialog().getByRole("button", { name: "Save" }).click()
  s = await addressSchema()
  check("the schema writes keys inside keys", s.properties.geo.properties.lat.type, ["number", "null"])

  // Cancel keeps the keys as they were.
  await keysButton().click()
  await addKey("address", "zone")
  await dialog().getByRole("button", { name: "Cancel" }).click()
  check("Cancel discards the changes", await keysButton().innerText(), "city, pin, geo")

  // Back to any object, then another type.
  await keysButton().click()
  await option("Any object").check()
  await dialog().getByRole("button", { name: "Save" }).click()
  check("Any object removes the keys", [await keysButton().innerText(), (await addressSchema()).properties], ["Any object", undefined])
  await keysButton().click()
  await option("Define its keys").check()
  await addKey("address", "a")
  await dialog().getByRole("button", { name: "Save" }).click()
  await page.getByLabel("Type of address").selectOption("string")
  check("another type drops the keys", [await keysButton().count(), (await addressSchema()).properties], [0, undefined])

  // A number says how code holds it: none, Long or BigDecimal.
  const format = (name) => page.getByLabel(`Format of ${name}`, { exact: true })
  check("only a number has a format", [await format("name").count(), await format("age").inputValue()], [0, ""])
  await page.getByLabel("Type of address").selectOption("number")
  await format("address").selectOption("BigDecimal")
  if (process.env.SHOT_FORMAT) await page.screenshot({ path: process.env.SHOT_FORMAT })
  check("the schema writes the format", (await addressSchema()).format, "bigdecimal")
  await page.getByLabel("Type of address").selectOption("integer")
  check("another type clears the format", [await format("address").inputValue(), (await addressSchema()).format], ["", undefined])
  await format("address").selectOption("Long")
  check("an integer can be a Long", (await addressSchema()).format, "long")

  // An array says what it holds, in the table and for a key in the dialog.
  const items = (name) => page.getByLabel(`Items of ${name}`, { exact: true })
  await page.getByLabel("Type of address").selectOption("array")
  check("a new array holds any type", [await items("address").inputValue(), (await addressSchema()).items], ["", undefined])
  await items("address").selectOption("integer")
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })
  check("the schema writes the type of the items", (await addressSchema()).items, { type: "integer" })
  await page.getByLabel("Type of address").selectOption("object")
  await option("Define its keys").check()
  await addKey("address", "tags")
  await page.getByLabel("Type of tags").selectOption("array")
  await items("tags").selectOption("string")
  await dialog().getByRole("button", { name: "Save" }).click()
  s = await addressSchema()
  check("a key can be an array of a type, and the old item type is gone", [s.properties.tags.items, s.items], [{ type: "string" }, undefined])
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
