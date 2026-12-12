// End-to-end check of the data modeler in the real Electron window (needs a display, e.g. xvfb-run):
//   xvfb-run -a node e2e/modeler.mjs [screenshot-dir]
import { _electron } from "playwright"
import { execSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const shots = process.argv[2]
let failures = 0
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) failures++
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`)
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sheet-tools-modeler-"))
const table = (rows) => ({ "@entity": "workbook", name: "people", sheets: [{ "@entity": "sheet", name: "sheet_1", blocks: [{ "@entity": "table", name: "people", header: ["name", "age"], rows }] }] })
fs.writeFileSync(path.join(dir, "people.data.json"), JSON.stringify(table([["Asha", 31], ["Ben", 27]])))
fs.writeFileSync(path.join(dir, "people_2.data.json"), JSON.stringify(table([["Chen", 45]])))

execSync("pnpm --filter @sheet-tools/desktop build", { cwd: root, stdio: "ignore" })
const electronPath = (await import("node:module")).createRequire(path.join(root, "apps/desktop/package.json"))("electron")
const app = await _electron.launch({
  executablePath: electronPath,
  args: [path.join(root, "apps/desktop"), "--no-sandbox", "--disable-gpu", `--user-data-dir=${path.join(dir, ".user")}`],
  env: { ...process.env, SHEET_TOOLS_WORKSPACE: dir },
})
const page = await app.firstWindow()
await page.setViewportSize({ width: 1360, height: 780 })
await page.waitForLoadState()
await page.waitForTimeout(1500)
const shot = (n) => shots && page.screenshot({ path: path.join(shots, `${n}.png`) })
const fieldNames = async () => (await page.locator('[role=row][data-field]').evaluateAll((rs) => rs.map((r) => r.dataset.field)))
const headers = async () => (await page.getByRole("columnheader").allInnerTexts()).map((t) => t.split("\n")[0]).filter(Boolean)

try {
  // 1. Reverse engineering: a model generated from a data file.
  await page.getByRole("button", { name: "Generate a schema from a workbook" }).click()
  await page.getByRole("menuitem", { name: "people.data.json" }).click()
  await page.waitForTimeout(800)
  check("the schema is in the Explorer", await page.getByRole("treeitem", { name: /people\.schema\.json/ }).isVisible(), true)
  check("both workbooks are listed under Data", await page.getByRole("treeitem", { name: /people_2\.data\.json/ }).isVisible(), true)
  await page.locator('[data-node="block:schema:sheet_1/people"]').click()
  check("Schema lists the fields", await fieldNames(), ["name", "age"])
  await shot("1-schema")

  // 2. A rename carries the values to every data file, after a preview.
  await page.getByLabel("Name of age").fill("years")
  await page.getByLabel("Name of age").press("Enter")
  await page.getByRole("dialog").waitFor()
  check("the preview names the effect", (await page.getByRole("dialog").innerText()).includes("carried over"), true)
  await shot("2-preview")
  await page.getByRole("button", { name: "Apply to model and data" }).click()
  check("the field is renamed in the model", await fieldNames(), ["name", "years"])

  // 3. Data tab: the grid shows the migrated data, with the model's fields.
  await page.locator('[data-node="file:people.data.json"]').click()
  await page.waitForTimeout(500)
  await page.locator('[data-node="block:data:sheet_1/people"]').click()
  await page.waitForTimeout(500)
  check("the grid header follows the model", (await headers()).slice(0, 2), ["name", "years"])
  check("values were carried over", (await page.getByRole("gridcell").allInnerTexts()).includes("31"), true)
  await shot("3-data")
  await page.locator('[data-node="file:people_2.data.json"]').click()
  await page.waitForTimeout(500)
  await page.locator('[data-node="block:data:sheet_1/people"]').click()
  await page.waitForTimeout(500)
  check("the other bound file was migrated too", (await headers()).slice(0, 2), ["name", "years"])

  // 4. A new header typed in the grid offers "Add field to model".
  await page.getByRole("columnheader").nth(2).click()
  await page.keyboard.type("email")
  await page.keyboard.press("Enter")
  await page.getByRole("dialog").waitFor()
  check("adding a field asks first", (await page.getByRole("dialog").innerText()).includes("Add field “email” to the model?"), true)
  await shot("4-add-field")
  await page.getByRole("button", { name: "Add to model" }).click()
  await page.waitForTimeout(400)
  check("the grid has the new field", (await headers()).slice(0, 3), ["name", "years", "email"])

  // 5. The grid cannot change the model's fields behind its back.
  await page.getByRole("gridcell").nth(3).click()
  await page.locator('[data-node="block:schema:sheet_1/people"]').click()
  check("Schema has the new field", await fieldNames(), ["name", "years", "email"])
  await page.getByLabel("Required: name").check()

  // 6. Save writes the model and every bound data file.
  await page.keyboard.press("Control+s")
  await page.waitForTimeout(800)
  const read = (f) => fs.readFileSync(path.join(dir, f), "utf8")
  check("model saved with the renamed field", read("people.schema.json").includes('"years"'), true)
  check("model keeps required", read("people.schema.json").includes('"name"'), true)
  for (const f of ["people.data.json", "people_2.data.json"]) {
    const d = JSON.parse(read(f))
    check(`${f} saved with the model's fields`, d.sheets[0].blocks[0].header, ["name", "years", "email"])
  }
  check("values survived the migration", JSON.parse(read("people.data.json")).sheets[0].blocks[0].rows[0], ["Asha", 31, null])
} catch (e) {
  failures++
  console.log("FAIL", e.message)
  await shot("error")
}
await app.close()
fs.rmSync(dir, { recursive: true, force: true })
console.log(failures ? `${failures} failed` : "all passed")
process.exit(failures ? 1 : 0)
