// End-to-end check of "Check against schema…": an open workbook is checked against any schema of the workspace.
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
  const paste = async (name, text) => {
    await menu(/^Import…/)
    await dialog().getByRole("tab", { name: "Paste" }).click()
    await dialog().getByLabel("JSON").fill(text)
    await dialog().getByLabel(/File name/).fill(name)
    await dialog().getByRole("button", { name: "Import", exact: true }).click()
    await settle()
  }
  const checkAgainst = async (schema) => {
    await menu(/^Check against schema…/)
    await dialog().getByLabel("Schema").selectOption(schema)
    await dialog().getByRole("button", { name: "Check", exact: true }).click()
    await settle()
  }
  const marked = () => page.locator('[role=gridcell][aria-invalid="true"]').allTextContents()
  const listed = () => page.getByRole("list", { name: "Problems" }).getByRole("listitem").count()
  const panel = () => page.getByRole("list", { name: "Problems" }).count()
  const said = async (re) => (await page.getByText(re).count()) > 0
  /** The workspace files in IndexedDB: the text of one, or its new text. */
  const file = (name, text) =>
    page.evaluate(
      ([name, text]) =>
        new Promise((resolve) => {
          const open = indexedDB.open("sheet-tools-web", 1)
          open.onsuccess = () => {
            const s = open.result.transaction("files", "readwrite").objectStore("files")
            const req = text === undefined ? s.get(name) : s.put(text, name)
            req.onsuccess = () => resolve(req.result)
          }
        }),
      [name, text],
    )

  // A new workspace shows the Welcome screen, which can take a moment to appear.
  await page.getByRole("button", { name: /Skip for now/ }).click()

  await paste("roster", team)
  await menu(/^Check against schema…/)
  check("no schema in the workspace: the dialog says what to do", [await dialog().getByText(/Import a schema/).count(), await dialog().getByRole("button", { name: "Import schema…" }).count()], [1, 1])
  await page.keyboard.press("Escape")

  await paste("rules", crew)
  await node("file:roster.data.json")
  check("before the check: no marks", [await marked(), await panel()], [[], 0])
  const before = await file("roster.data.json")

  // Keyboard only: the command palette, then Enter in the dialog.
  await page.keyboard.press("ControlOrMeta+Shift+p")
  await page.getByPlaceholder(/command/i).fill("Check against")
  await page.keyboard.press("Enter")
  await dialog().getByLabel("Schema").waitFor()
  await page.keyboard.press("Enter")
  await settle()
  check("applied: the bad cell is marked and listed, and the different name is not a problem", [await marked(), await listed(), await said(/differs from schema/)], [["old"], 1, false])
  check("applied: the panel names the schema", await said(/Checked against rules\.schema\.json/), true)
  check("applied: the workbook is not changed or unsaved", [await file("roster.data.json"), await said(/unsaved/)], [before, false])

  await page.getByRole("button", { name: "Stop checking" }).click()
  check("Stop checking: no marks and no panel", [await marked(), await panel(), await said(/unsaved/)], [[], 0, false])

  await checkAgainst("rules.schema.json")
  await paste("any", loose)
  await node("file:roster.data.json")
  await checkAgainst("any.schema.json")
  check("another schema: its rules apply", [await marked(), await said(/Matches the schema/)], [[], true])

  await file("broken.schema.json", "{ not json")
  await paste("zz", crew) // the list of files is read again
  await node("file:roster.data.json")
  await checkAgainst("rules.schema.json")
  await checkAgainst("broken.schema.json")
  check("a schema that cannot be read: says so, and the check stays", [await said(/Could not read broken\.schema\.json/), await marked(), await said(/Checked against rules\.schema\.json/)], [true, ["old"], true])

  // The open schema counts as shown on screen, with changes that are not saved.
  await node("schema:rules.schema.json")
  await node("block:sheet_1/people")
  await page.getByLabel("Type of age").selectOption("string")
  await node("file:roster.data.json")
  check("a change to the schema shows in the check", await marked(), [])
  await checkAgainst("rules.schema.json")
  check("applied again: the unsaved schema is the one used", await marked(), [])
  await node("schema:rules.schema.json")
  await menu(/^Revert/)
  await node("file:roster.data.json")
  check("the change is discarded: the check goes back", await marked(), ["old"])

  await paste("rules", loose)
  await node("file:roster.data.json")
  check("the schema is imported again: the check follows", await marked(), [])
  await paste("rules", crew)
  await node("file:roster.data.json")

  await node("schema:rules.schema.json", "right")
  await page.getByRole("menuitem", { name: "Rename" }).click()
  await dialog().getByRole("textbox").fill("renamed")
  await page.keyboard.press("Enter")
  await settle()
  await node("file:roster.data.json")
  check("the schema is renamed: the check names the new file", [await marked(), await said(/Checked against renamed\.schema\.json/)], [["old"], true])

  await page.getByRole("gridcell", { name: "old" }).dblclick()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.type("40")
  await page.keyboard.press("Enter")
  check("a corrected cell is no longer marked", [await marked(), await listed()], [[], 0])
  await page.keyboard.press("ControlOrMeta+z")
  await settle()

  await node("schema:renamed.schema.json", "right")
  await page.getByRole("menuitem", { name: "Delete" }).click()
  await settle()
  await node("file:roster.data.json")
  check("the schema is deleted: the check ends and says why", [await marked(), await panel(), await said(/Stopped checking roster\.data\.json/)], [[], 0, true])

  await checkAgainst("zz.schema.json")
  check("checked before closing", await marked(), ["old"])
  await menu(/^Close editor/)
  await node("file:roster.data.json")
  check("closed and opened again: not checked", [await marked(), await panel()], [[], 0])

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
    const ageIs = (type) => mcp("schema_update_field", { file: "zz.schema.json", sheet: "sheet_1", block: "people", field: "age", changes: { type } })

    await checkAgainst("zz.schema.json")
    await ageIs("string")
    check("MCP changes the checked schema, which is open: the check follows, the workbook stays on screen", [await marked(), await panel()], [[], 1])
    await node("schema:any.schema.json")
    await node("file:roster.data.json")
    await ageIs("integer")
    check("MCP changes the checked schema, which is not open: the check follows", await marked(), ["old"])

    await node("schema:zz.schema.json")
    await node("block:sheet_1/people")
    await page.getByLabel("Type of age").selectOption("string")
    await node("file:roster.data.json")
    await ageIs("number")
    check("MCP changes a schema with unsaved changes: the screen version still counts", await marked(), [])
    await node("schema:zz.schema.json")
    await menu(/^Revert/)
    await node("file:roster.data.json")
    check("then the unsaved changes are dropped: the new file counts", await marked(), ["old"])

    await mcp("schema_create", { name: "fresh" })
    await menu(/^Check against schema…/)
    check("MCP creates a schema: the dialog lists it", await dialog().getByRole("option", { name: "fresh.schema.json" }).count(), 1)
    await page.keyboard.press("Escape")

    // "Allow" the delete. This replaces the message box, which window.confirm uses too, so it comes last.
    await app.evaluate(({ dialog }) => void (dialog.showMessageBox = async () => ({ response: 0 }))) // "Allow"
    await mcp("file_delete", { file: "zz.schema.json" })
    check("MCP deletes the checked schema: the check ends and says why", [await marked(), await panel(), await said(/zz\.schema\.json is no longer/)], [[], 0, true])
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
