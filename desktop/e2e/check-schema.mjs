// End-to-end check of "Apply schema…": an open workbook is checked against a schema that is imported for it.
//   node e2e/check-schema.mjs web       starts the Vite dev server and drives it in Chromium (set CHROMIUM_PATH to use an installed one)
//   node e2e/check-schema.mjs desktop   builds the Electron app and drives the real window (needs a display, e.g. xvfb-run)
import { chromium, _electron } from "playwright"
import { spawn, execSync } from "node:child_process"
import { fileURLToPath, pathToFileURL } from "node:url"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const target = process.argv[2] === "desktop" ? "desktop" : "web"
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sheet-tools-check-"))
let failures = 0
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) failures++
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`)
}

// The schema is "crew", the workbook "team" in a file with yet another name.
const crew = fs.readFileSync(path.join(root, "e2e/fixtures/crew.schema.json"), "utf8")
const loose = crew.replaceAll('"integer"', '"string"') // age may be any text
const team = JSON.stringify({ "@entity": "workbook", name: "team", sheets: [{ "@entity": "sheet", name: "sheet_1", blocks: [{ "@entity": "table", name: "people", header: ["name", "age"], rows: [["Asha", 31], ["Ben", "old"], ["Chen", 45]] }] }] })

let server, browser, app, page
try {
  if (target === "web") {
    server = spawn("pnpm", ["--filter", "@sheet-tools/web", "dev", "--port", "5197", "--strictPort"], { cwd: root, stdio: "ignore", detached: true })
    for (let i = 0; i < 60; i++) {
      try {
        if ((await fetch("http://localhost:5197/")).ok) break
      } catch {}
      await new Promise((r) => setTimeout(r, 500))
    }
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
    page = await browser.newPage({ viewport: { width: 1360, height: 780 } })
    await page.goto("http://localhost:5197/")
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
  page.on("dialog", (d) => void d.accept()) // yes to "Overwrite it?", "Delete?" and "Discard?"

  const settle = () => page.waitForTimeout(500)
  const dialog = () => page.getByRole("dialog").last()
  const rail = async (name) => {
    const b = page.getByRole("button", { name, exact: true })
    if ((await b.getAttribute("aria-pressed")) !== "true") await b.click()
  }
  const menu = async (item) => {
    await page.getByRole("button", { name: "File", exact: true }).click()
    await page.getByRole("menuitem", { name: item }).click()
    await settle()
  }
  const node = async (id, button = "left") => {
    await rail(id.startsWith("file:") ? "Workbooks" : "Schemas")
    await page.locator(`[data-node="${id}"]`).click({ button })
    await settle()
  }
  /** In the open Import dialog: give `text` as pasted JSON. */
  const give = async (name, text) => {
    await dialog().getByRole("tab", { name: "Paste" }).click()
    await dialog().getByLabel("JSON").fill(text)
    await dialog().getByLabel(/File name/).fill(name)
    await dialog().getByRole("button", { name: /^(Import|Apply)$/ }).click()
    await settle()
  }
  const paste = async (name, text) => {
    await menu(/^Import…/)
    await give(name, text)
  }
  const checkAgainst = async (name, text) => {
    await menu(/^Apply schema…/)
    await give(name, text)
  }
  const marked = () => page.locator('[role=gridcell][aria-invalid="true"]').allTextContents()
  const listed = () => page.getByRole("list", { name: "Problems" }).getByRole("listitem").count()
  const panel = () => page.getByRole("list", { name: "Problems" }).count()
  const said = async (re) => (await page.getByText(re).count()) > 0
  /** The workspace files in IndexedDB: the names, or the text of one. */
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
  const schemaList = async () => {
    await rail("Schemas")
    return page.locator('[data-node^="schema:"]').evaluateAll((ns) => ns.map((n) => n.dataset.node))
  }
  /** The button beside Import workbook…, at the top of the Workbooks list. */
  const button = () => page.getByRole("complementary", { name: "Explorer" }).getByRole("button", { name: "Apply schema…" })

  // A new workspace shows the Welcome screen, which can take a moment to appear.
  await page.getByRole("button", { name: /Skip for now/ }).click()

  await rail("Workbooks")
  check("no workbook open: Apply schema… is disabled and says why", [await button().isDisabled(), await button().getAttribute("title")], [true, "Import or open a workbook first, then apply a schema to check it"])
  check("the tooltip of the disabled button can be shown", await button().evaluate((b) => getComputedStyle(b).pointerEvents), "auto")

  // The Schemas part has a schema, saved and open. It has the same file name as the one imported for the check later.
  await rail("Schemas")
  await paste("rules", loose)
  await paste("roster", team)
  await node("file:roster.data.json")
  check("a schema of the Schemas part does not check the workbook", [await marked(), await panel(), await button().isEnabled()], [[], 0, true])
  check("the button says what the schema is for", await button().getAttribute("title"), "Apply a schema to check the open workbook")
  const before = await stored("roster.data.json")

  // Keyboard only: the command palette opens the Import dialog for the check.
  await page.keyboard.press("ControlOrMeta+Shift+p")
  await page.getByPlaceholder(/command/i).fill("Apply schema")
  await page.keyboard.press("Enter")
  await dialog().getByRole("tab", { name: "Paste" }).waitFor()
  check("the dialog offers no schema of the Schemas part, and says what will occur", [await dialog().getByRole("option").count(), await dialog().getByText(/does not go into the workspace/).count()], [0, 1])
  await page.keyboard.press("Escape")

  await button().click()
  await give("rules", crew)
  check("imported for the check: the bad cell is marked and listed, and the different name is not a problem", [await marked(), await listed(), await said(/differs from schema/)], [["old"], 1, false])
  check("the panel names the schema", await said(/Checked against rules\.schema\.json/), true)
  check("the workbook is not changed or unsaved", [await stored("roster.data.json"), await said(/unsaved/)], [before, false])
  check("the imported schema is not stored", [(await stored()).sort(), await stored("rules.schema.json") === loose], [["roster.data.json", "rules.schema.json"], true])
  check("the Schemas part is as it was", await schemaList(), ["schema:rules.schema.json"])

  await node("schema:rules.schema.json")
  await node("block:sheet_1/people")
  check("the schema open in Schemas is the same", await page.getByLabel("Type of age").inputValue(), "string")
  await page.getByLabel("Type of age").selectOption("number")
  await menu(/^Save(?! as| all)/)
  await node("file:roster.data.json")
  check("an edit in Schemas does not change the marks", await marked(), ["old"])

  await page.getByRole("gridcell", { name: "old" }).dblclick()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.type("40")
  await page.keyboard.press("Enter")
  check("a corrected cell is no longer marked", [await marked(), await listed()], [[], 0])
  await page.keyboard.press("ControlOrMeta+z")
  await settle()

  await page.getByRole("button", { name: "Remove schema" }).click()
  check("Remove schema: no marks and no panel", [await marked(), await panel()], [[], 0])

  await checkAgainst("rules", crew)
  await checkAgainst("any", loose)
  check("another schema replaces the check", [await marked(), await said(/Matches the schema/)], [[], true])

  await checkAgainst("rules", crew)
  await checkAgainst("broken", "{ not json")
  check("a schema that cannot be read: says so, and the check stays", [await said(/Could not read broken/), await marked()], [true, ["old"]])
  await page.keyboard.press("Escape")
  await checkAgainst("wrong", team)
  check("a workbook in place of a schema: says so, and the check stays", [await said(/looks like a workbook, not a schema/), await marked()], [true, ["old"]])
  await page.keyboard.press("Escape")

  await page.getByRole("button", { name: "Remove schema" }).click()
  await node("schema:rules.schema.json")
  await rail("Workbooks") // the list is on Workbooks, the main view still on the schema
  await page.getByRole("button", { name: "File", exact: true }).click()
  check("Apply schema… is available for the open workbook, also with a schema on screen", await page.getByRole("menuitem", { name: /^Apply schema…/ }).isEnabled(), true)
  check("Remove schema is not in the menu when no schema is applied", await page.getByRole("menuitem", { name: "Remove schema" }).count(), 0)
  await page.keyboard.press("Escape")
  await button().click()
  await give("beside", crew)
  check("Apply schema… with a schema on screen: the open workbook is checked and shown", [await marked(), (await stored()).includes("beside.schema.json"), await schemaList()], [["old"], false, ["schema:rules.schema.json"]])

  await node("file:roster.data.json")
  await menu("Remove schema")
  check("Remove schema in the File menu: no marks, and the Schemas part keeps its schema", [await marked(), await schemaList()], [[], ["schema:rules.schema.json"]])
  await rail("Workbooks")
  await paste("imported", crew)
  check("Import… in the Workbooks part: a schema is used for the check only", [await marked(), await schemaList()], [["old"], ["schema:rules.schema.json"]])

  await node("file:roster.data.json")
  await menu(/^Close editor/)
  await node("file:roster.data.json")
  check("closed and opened again: not checked", [await marked(), await panel()], [[], 0])

  await menu(/^Close editor/)
  const inView = page.locator("main").getByRole("button", { name: "Apply schema…" })
  check("the empty view: Apply schema… is disabled, and the reason is on screen and tied to it", [await inView.isDisabled(), await inView.getAttribute("aria-describedby"), await page.locator("#check-needs-workbook").isVisible()], [true, "check-needs-workbook", true])
  await paste("orphan", crew)
  check("Import… with no workbook open: says so and imports nothing", [await said(/Open a workbook first/), (await stored()).includes("orphan.schema.json")], [true, false])
  await page.keyboard.press("Escape")

  await node("schema:rules.schema.json")
  await paste("second", crew)
  check("Import… in the Schemas part: the schema goes into the Schemas list", await schemaList(), ["schema:rules.schema.json", "schema:second.schema.json"])

  await node("file:roster.data.json")
  await rail("Schemas")
  await page.getByRole("button", { name: "Import schema…" }).first().click()
  await give("third", crew)
  check("the Schemas import button goes to the Schemas part from any view", [(await stored()).includes("third.schema.json"), await marked()], [true, []])

  // Desktop: an MCP client changes the files under the app.
  if (target === "desktop") {
    const req = (await import("node:module")).createRequire(path.join(root, "packages/mcp/package.json"))
    const sdk = (m) => import(pathToFileURL(req.resolve(`@modelcontextprotocol/sdk/client/${m}`)).href)
    const [{ Client }, { StreamableHTTPClientTransport }] = await Promise.all([sdk("index.js"), sdk("streamableHttp.js")])
    const { url, token } = await page.evaluate(() => window.sheetTools.mcpStatus())
    const client = new Client({ name: "e2e", version: "0" })
    await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }))
    const mcp = async (name, args) => {
      const res = await client.callTool({ name, arguments: args })
      if (res.isError) throw new Error(`${name}: ${res.content[0].text}`)
      await settle()
    }
    await node("file:roster.data.json")
    await checkAgainst("rules", crew)
    await mcp("schema_update_field", { file: "third.schema.json", sheet: "sheet_1", block: "people", field: "age", changes: { type: "string" } })
    check("MCP changes a schema: the check and the workbook on screen stay", await marked(), ["old"])
    await mcp("schema_create", { name: "fresh" })
    check("MCP creates a schema: the Schemas list shows it", (await schemaList()).includes("schema:fresh.schema.json"), true)
    await node("schema:third.schema.json")
    await node("block:sheet_1/people")
    await mcp("schema_update_field", { file: "third.schema.json", sheet: "sheet_1", block: "people", field: "age", changes: { type: "number" } })
    check("MCP changes the open schema: the Schema view follows", await page.getByLabel("Type of age").inputValue(), "number")
    await client.close()
  }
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
