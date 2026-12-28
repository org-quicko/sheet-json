// End-to-end check of the workbench (Schemas and Data, unlinked) in the real Electron window (needs a display, e.g. xvfb-run):
//   xvfb-run -a node e2e/modeler.mjs [screenshot-dir]
// The files are kept in IndexedDB. The test seeds an old-style workspace folder, which the app copies into IndexedDB on its first launch.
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
const second = table([["Chen", 45]])
second.sheets.push({ "@entity": "sheet", name: "sheet_2", blocks: [{ "@entity": "table", name: "extra", header: ["a"], rows: [["x"]] }] })
fs.writeFileSync(path.join(dir, "people_2.data.json"), JSON.stringify(second))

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
const rail = async (name) => {
  const b = page.getByRole("button", { name, exact: true })
  if ((await b.getAttribute("aria-pressed")) !== "true") await b.click()
}
/** The workspace files in IndexedDB: their names, or the text of one. */
const stored = (name) =>
  page.evaluate(
    (name) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open("sheet-tools-web", 1)
        open.onsuccess = () => {
          const s = open.result.transaction("files").objectStore("files")
          const req = name ? s.get(name) : s.getAllKeys()
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
        }
      }),
    name,
  )
const read = (f) => stored(f)
const fieldNames = async () => (await page.locator('[role=row][data-field]').evaluateAll((rs) => rs.map((r) => r.dataset.field)))
const headers = async () => (await page.getByRole("columnheader").allInnerTexts()).map((t) => t.split("\n")[0]).filter(Boolean)

try {
  check("the old workspace folder was copied into IndexedDB", (await stored()).filter((f) => f.startsWith("people")), ["people.data.json", "people_2.data.json"])

  // 1. A new schema, built in the Schema view.
  // The Welcome screen shows on a first launch, offers both ways to begin, and Esc skips it without opening anything.
  check("welcome: the screen guides with two ways to begin", [await page.getByText("you can ship.").isVisible(), await page.getByRole("button", { name: /Design your first schema/ }).isVisible(), await page.getByRole("button", { name: /Import a workbook/ }).isVisible()], [true, true, true])
  check("welcome: it takes over the window (no Explorer behind it)", await page.getByText("EXPLORER", { exact: true }).count(), 0)
  await page.getByRole("tab", { name: /Read\/Write workbook/ }).click()
  check("welcome: a step of the demo can be picked", await page.getByRole("tab", { name: /Read\/Write workbook/ }).getAttribute("aria-selected"), "true")
  await page.keyboard.press("Escape")
  check("welcome: Esc skips it", await page.getByText("you can ship.").count(), 0)
  await page.keyboard.press("Control+Shift+p")
  await page.getByPlaceholder(/command/i).fill("Welcome")
  await page.keyboard.press("Enter")
  check("welcome: the palette brings it back", await page.getByText("you can ship.").isVisible(), true)
  await page.getByRole("button", { name: /Skip for now/ }).click()
  check("nothing open: New schema and Import schema in the middle", [await page.getByText("No schema open").isVisible(), await page.getByRole("button", { name: "Import schema…" }).count() >= 2], [true, true])
  await page.getByRole("button", { name: "New schema", exact: true }).first().click()
  await page.getByRole("dialog").getByRole("textbox").fill("people")
  await page.getByRole("dialog").getByRole("button", { name: "Create" }).click()
  await page.getByRole("button", { name: "Add table", exact: true }).click()
  await page.getByRole("dialog").getByRole("textbox").fill("people")
  await page.getByRole("dialog").getByRole("button", { name: "Create" }).click()
  for (const f of ["name", "age"]) {
    await page.getByLabel("New field name").fill(f)
    await page.getByLabel("New field name").press("Enter")
  }
  await page.waitForTimeout(500)
  check("the schema is under Schemas", await page.getByRole("treeitem", { name: /people\.schema\.json/ }).isVisible(), true)
  await page.getByRole("button", { name: "Collapse all" }).click()
  const people = page.locator('[data-node="block:sheet_1/people"]')
  check("Collapse all folds the tree", await people.count(), 0)
  await page.getByRole("button", { name: "Expand all" }).click()
  check("Expand all unfolds it", await people.count(), 1)
  check("there are no Schemas or Workbooks sub-headers", await page.getByText(/^(Schemas|Workbooks)$/).count(), 0)
  await rail("Workbooks")
  check("the Explorer shows one list at a time", [await page.locator('[data-node="schema:people.schema.json"]').count(), await page.locator('[data-node="file:people.data.json"]').count()], [0, 1])
  check("both workbooks are under Workbooks", [await page.getByRole("treeitem", { name: /people\.data\.json/ }).isVisible(), await page.getByRole("treeitem", { name: /people_2\.data\.json/ }).isVisible()], [true, true])
  await rail("Schemas")
  await page.locator('[data-node="block:sheet_1/people"]').click()
  check("the Schema view lists the fields", await fieldNames(), ["name", "age"])
  check("a table is selected: the fields are shown, no add buttons in the way", [await page.getByRole("button", { name: "Add sheet", exact: true }).count(), await page.getByRole("button", { name: "Add table", exact: true }).count()], [0, 0])
  await page.locator('[data-node="sheet:sheet_1"]').click()
  check("a sheet is selected: Add table and Add list in the middle", [await page.getByRole("button", { name: "Add table", exact: true }).isVisible(), await page.getByRole("button", { name: "Add list", exact: true }).isVisible()], [true, true])
  await shot("1b-sheet")
  await page.locator('[data-node="schema:people.schema.json"]').click()
  check("the schema file is selected: Add sheet in the middle", await page.getByRole("button", { name: "Add sheet", exact: true }).isVisible(), true)
  await page.locator('[data-node="schema:people.schema.json"]').click()
  await page.locator('[data-node="block:sheet_1/people"]').click()
  check("the Explorer has no add-sheet button", await page.getByRole("button", { name: "Add sheet to the open schema" }).count(), 0)
  const optionLook = await page.locator("select option").first().evaluate((o) => ({ fg: getComputedStyle(o).color, bg: getComputedStyle(o).backgroundColor, page: getComputedStyle(document.body).backgroundColor }))
  check("dropdown options are readable (text differs from background, background matches the page)", optionLook.fg !== optionLook.bg && optionLook.bg === optionLook.page, true)
  await shot("1-schema")

  // 2. Editing the schema touches no data: no dialog, no migration.
  await page.getByLabel("Name of age").fill("years")
  await page.getByLabel("Name of age").press("Enter")
  await page.waitForTimeout(300)
  check("the field is renamed in the schema", await fieldNames(), ["name", "years"])
  check("no dialog got in the way", await page.getByRole("dialog").count(), 0)

  // 3. The workbook is unaffected by it.
  await rail("Workbooks")
  await page.locator('[data-node="file:people.data.json"]').click()
  await page.waitForTimeout(500)
  check("the workbook still has its own header", (await headers()).slice(0, 2), ["name", "age"])
  check("and its values", (await page.getByRole("gridcell").allInnerTexts()).includes("31"), true)
  await shot("2-data")
  check("sheets are not on the canvas", await page.getByTestId("sheet-tabs").count(), 0)
  check("a workbook has no Add sheet", await page.getByRole("button", { name: "Add sheet", exact: true }).count(), 0)
  check("nor Add table or list", await page.getByRole("button", { name: "Add table or list" }).count(), 0)

  // 4. A workbook keeps the schema's columns: only rows change.
  check("there is no empty column to add one in", await page.getByRole("columnheader").count(), 2)
  await page.getByRole("gridcell").nth(4).click() // first empty row
  await page.keyboard.type("Zed")
  await page.keyboard.press("Enter")
  await page.waitForTimeout(300)
  check("rows can be added", (await page.locator("text=/\\d+ rows?/").first().innerText()).trim(), "3 rows")
  await page.getByRole("columnheader").nth(0).click({ button: "right" })
  const colMenu = (await page.locator('[role="menuitem"]').allInnerTexts()).map((t) => t.split("\n")[0])
  check("the column menu only sorts and clears", colMenu.some((t) => /Insert|Delete|Duplicate|Move|Type/.test(t)), false)
  await page.keyboard.press("Escape")

  // Sheets and blocks are navigated from the Explorer.
  await page.locator('[data-node="file:people_2.data.json"]').click()
  await page.waitForTimeout(400)
  await page.locator('[data-node="dblock:people_2.data.json:sheet_2/extra"]').click()
  await page.waitForTimeout(400)
  check("a block of another sheet opens from the Explorer", (await headers()).slice(0, 1), ["a"])
  await page.locator('[data-node="file:people.data.json"]').click()
  await page.waitForTimeout(400)

  // 5. An empty workbook from a schema: a one-time copy of its structure.
  await rail("Schemas")
  await page.locator('[data-node="schema:people.schema.json"]').click({ button: "right" })
  await page.getByRole("menuitem", { name: "New empty workbook from this schema" }).click()
  await page.waitForTimeout(800)
  check("the new workbook is listed", await page.locator('[data-node="file:people_3.data.json"]').isVisible(), true)
  check("it has the schema's fields", (await headers()).slice(0, 2), ["name", "years"])
  check("and no rows", (await page.locator("text=/\\d+ rows?/").first().innerText()).trim(), "0 rows")

  // 5b. Open file… copies a file from disk into the workspace and opens it.
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "outside-"))
  fs.writeFileSync(path.join(outside, "extra.data.json"), fs.readFileSync(path.join(dir, "people.data.json")))
  await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }) }, path.join(outside, "extra.data.json"))
  await page.getByRole("button", { name: "File", exact: true }).click()
  await page.getByRole("menuitem", { name: /^Open file/ }).click()
  await page.waitForTimeout(800)
  check("Open file… copies the workbook into the workspace and opens it", await page.locator('[data-node$="extra.data.json"]').isVisible(), true)
  // The folder icon in the Explorer opens a file of the list being shown.
  fs.writeFileSync(path.join(outside, "more.data.json"), fs.readFileSync(path.join(dir, "people.data.json")))
  await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }) }, path.join(outside, "more.data.json"))
  await rail("Workbooks")
  await page.getByRole("button", { name: "Import workbook…" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Choose file…" }).click()
  await page.waitForTimeout(600)
  check("the Explorer's Import workbook… opens the file", await page.locator('[data-node$="more.data.json"]').isVisible(), true)
  await rail("Schemas")
  await page.getByRole("button", { name: "Import schema…" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Choose file…" }).click()
  await page.waitForTimeout(600)
  await page.keyboard.press("Escape")
  check("Import schema… refuses a workbook", [(await stored()).some((f) => f.startsWith("more.schema")), await page.getByText(/looks like a workbook, not a schema/).count() > 0], [false, true])
  fs.writeFileSync(path.join(outside, "notes.txt"), "{}")
  await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }) }, path.join(outside, "notes.txt"))
  await page.getByRole("button", { name: "File", exact: true }).click()
  await page.getByRole("menuitem", { name: /^Open file/ }).click()
  await page.waitForTimeout(600)
  check("a file that is not .json is refused", [(await stored()).some((f) => f.startsWith("notes")), await page.getByText(/not a \.json file/).count() > 0], [false, true])
  check("the File menu has no Open workspace folder", (await (async () => { await page.getByRole("button", { name: "File", exact: true }).click(); const n = await page.getByRole("menuitem", { name: /workspace folder/ }).count(); await page.keyboard.press("Escape"); return n })()), 0)

  // 6. Nothing is written until Save: no Save button in the title bar, Save lives in the File menu and on Ctrl+S.
  check("no Save button", await page.getByRole("button", { name: "Save", exact: true }).count(), 0)
  await page.waitForTimeout(1500)
  check("nothing saved before Save", (await read("people.schema.json")).includes('"years"'), false)
  check("there is no native menu bar", await app.evaluate(({ Menu }) => Menu.getApplicationMenu() === null), true)
  await page.getByRole("button", { name: "File", exact: true }).click()
  check("the app's File menu offers Save and Save all", [await page.getByRole("menuitem", { name: /^Save(?! (all|as))/ }).isVisible(), await page.getByRole("menuitem", { name: /^Save all/ }).isVisible()], [true, true])
  await page.getByRole("menuitem", { name: /^Save(?! (all|as))/ }).click()
  await page.waitForTimeout(800)
  const schemaText = await read("people.schema.json")
  check("the schema was saved with the rename", schemaText.includes('"years"'), true)
  check("and the workbook's columns did not follow it", schemaText.includes('"age"'), false)
  const saved = JSON.parse(await read("people.data.json")).sheets[0].blocks[0]
  check("the edited workbook was saved with its columns", saved.header, ["name", "age"])
  check("and its new row", saved.rows[2][0], "Zed")
  check("the other workbook is untouched", JSON.parse(await read("people_2.data.json")).sheets[0].blocks[0].header, ["name", "age"])

  // Menu bar: File, Edit, View and Help, with shortcuts and docs under Help.
  const menuNames = await page.getByRole("navigation", { name: "Menu" }).getByRole("button").allInnerTexts()
  check("the menu bar has File, Edit, View and Help", menuNames, ["File", "Edit", "View", "Help"])
  await page.getByRole("button", { name: "Help", exact: true }).click()
  const helpItems = (await page.locator('[role="menuitem"]').allInnerTexts()).map((t) => t.split("\n")[0])
  check("Help has shortcuts and docs", [helpItems.includes("Keyboard shortcuts"), helpItems.includes("Documentation")], [true, true])
  await page.keyboard.press("Escape")

  await page.getByRole("button", { name: "File", exact: true }).click()
  const fileMenu = (await page.locator('[role="menuitem"]').allInnerTexts()).map((t) => t.split("\n")[0])
  check("File has New schema, Open, Save as, Revert, Close editor", ["New schema…", "Open file…", "Save", "Save as…", "Save all", "Revert file", "Close editor", "Exit"].every((l) => fileMenu.includes(l)), true)
  if (shots) await page.screenshot({ path: path.join(shots, "3-file-menu.png"), clip: { x: 0, y: 0, width: 600, height: 420 } })
  await page.keyboard.press("Escape")

  // 7. A file opened from disk is a copy: Save writes the workspace copy and leaves the file on disk as it was.
  await rail("Workbooks")
  await page.locator('[data-node$="extra.data.json"]').click()
  await page.waitForTimeout(400)
  if (!(await page.getByRole("gridcell").nth(4).isVisible())) await page.locator('[data-node$="extra.data.json"]').click()
  await page.getByRole("gridcell").nth(4).click()
  await page.keyboard.type("Yan")
  await page.keyboard.press("Enter")
  await page.waitForTimeout(300)
  await page.keyboard.press("Control+s")
  await page.waitForTimeout(800)
  check("the workspace copy was saved", (await read("extra.data.json")).includes("Yan"), true)
  check("and the file on disk is untouched", fs.readFileSync(path.join(outside, "extra.data.json"), "utf8").includes("Yan"), false)

  // 8. The MCP server reaches the files in IndexedDB through the window.
  const status = await page.evaluate(() => window.sheetTools.mcpStatus())
  const mcp = async (name, args) => {
    const res = await fetch(status.url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${status.token}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    })
    return (await res.json()).result.content[0].text
  }
  check("MCP file_list sees the workspace files", (await mcp("file_list", {})).includes("extra.data.json"), true)
  await mcp("workbook_add_rows", { file: "people_2.data.json", sheet: "sheet_1", table: "people", rows: [["Mia", 22]] })
  check("an MCP edit is saved in IndexedDB", (await read("people_2.data.json")).includes("Mia"), true)
} catch (e) {
  failures++
  console.log("FAIL", e.message)
  await shot("error")
}
await app.close()
fs.rmSync(dir, { recursive: true, force: true })
console.log(failures ? `${failures} failed` : "all passed")
process.exit(failures ? 1 : 0)
