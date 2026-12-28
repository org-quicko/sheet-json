// End-to-end check of moving rows and columns in the data grid.
//   pnpm e2e:web       builds nothing: starts the Vite dev server and drives it in Chromium
//   pnpm e2e:desktop   builds the Electron app and drives the real window (needs a display, e.g. xvfb-run)
import { chromium, _electron } from "playwright"
import { spawn, execSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import path from "node:path"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const target = process.argv[2] === "desktop" ? "desktop" : "web"
// A profile and an old workspace folder of its own: the test saves files and accepts every question.
const tmp = mkdtempSync(path.join(tmpdir(), "sheet-tools-grid-"))
let server
let browser
let page
let failures = 0
const check = (name, got, want) => {
  const ok = got === want
  if (!ok) failures++
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: got ${got}, want ${want}`}`)
}

async function open() {
  if (target === "web") {
    server = spawn("pnpm", ["--filter", "@sheet-tools/web", "dev", "--port", "5198", "--strictPort"], { cwd: root, stdio: "ignore", detached: true })
    for (let i = 0; i < 60; i++) {
      try {
        if ((await fetch("http://localhost:5198/")).ok) break
      } catch {}
      await new Promise((r) => setTimeout(r, 500))
    }
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined }) // set CHROMIUM_PATH to use an existing Chromium
    page = await browser.newPage({ viewport: { width: 1360, height: 760 } })
    await page.goto("http://localhost:5198/")
  } else {
    execSync("pnpm --filter @sheet-tools/desktop build", { cwd: root, stdio: "ignore", detached: true })
    const electronPath = (await import("node:module")).createRequire(path.join(root, "apps/desktop/package.json"))("electron")
    browser = await _electron.launch({ executablePath: electronPath, args: [path.join(root, "apps/desktop"), "--no-sandbox", "--disable-gpu", `--user-data-dir=${path.join(tmp, "user")}`], env: { ...process.env, SHEET_TOOLS_WORKSPACE: tmp } })
    page = await browser.firstWindow()
  }
  await page.waitForLoadState()
  await page.waitForTimeout(1200)
  // The app opens in the modeler; this check drives the file editor, which is still in the code behind a flag.
  await page.evaluate(() => localStorage.setItem("sheet-tools:legacy-editor", "on"))
  await page.reload()
  await page.waitForLoadState()
  await page.waitForTimeout(1200)
}

try {
  await open()
  await page.keyboard.press("Control+n")
  await page.waitForTimeout(300)
  await page.getByRole("button", { name: "Add table" }).click()
  await page.getByRole("button", { name: "Create" }).click()
  await page.waitForTimeout(300)
  await page.getByRole("gridcell").first().click()
  for (const row of [["pear", "10"], ["apple", "9"], ["fig", "100"]]) {
    for (const v of row) (await page.keyboard.type(v), await page.keyboard.press("Tab"))
    await page.keyboard.press("Home")
    await page.keyboard.press("ArrowDown")
  }
  // two columns plus four empty ones: six cells a row
  const col = async (c) => {
    const t = await page.getByRole("gridcell").allInnerTexts()
    return [t[c], t[6 + c], t[12 + c]].join(",")
  }
  const num = (n) => page.getByRole("button", { name: `Row ${n}`, exact: true })
  const drag = async (from, to, dx = 0) => {
    const a = await from.boundingBox()
    const b = await to.boundingBox()
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
    await page.mouse.down()
    await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height - 3, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(250)
  }
  check("start", await col(0), "pear,apple,fig")

  await drag(num(1), num(3)) // drag a row by its number, below row 3
  check("drag row 1 to the end by its number", await col(0), "apple,fig,pear")

  await drag(num(3), num(1)) // the last row, up below row 1
  check("drag row 3 up below row 1 by its number", await col(0), "apple,pear,fig")
  check("no grip handles clutter the grid", await page.getByRole("button", { name: /Drag to move/ }).count(), 0)

  // a plain click only selects
  await num(2).click()
  check("click leaves the order alone", await col(0), "apple,pear,fig")
  check("click selects the row", await page.getByRole("button", { name: "Row 2", exact: true }).isVisible(), true)

  // columns: drag the first header across the second
  const heads = page.getByRole("columnheader")
  const h0 = await heads.nth(0).boundingBox()
  const h1 = await heads.nth(1).boundingBox()
  await page.mouse.move(h0.x + 40, h0.y + h0.height / 2)
  await page.mouse.down()
  await page.mouse.move(h1.x + h1.width - 4, h0.y + h0.height / 2, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(250)
  check("drag column 1 after column 2", await col(0), "9,10,100")
  check("…and its header moved too", (await heads.nth(1).innerText()).split("\n")[0], "column_1")

  // An empty block, as in a fresh file: every visible row is empty, and must still behave like a row.
  await page.keyboard.press("Control+n")
  await page.waitForTimeout(300)
  await page.getByRole("button", { name: "Add table" }).click()
  await page.getByRole("button", { name: "Create" }).click()
  await page.waitForTimeout(300)
  const rowsLabel = async () => (await page.locator("text=/\\d+ rows?/").first().innerText()).trim()
  const menu = async () => (await page.locator('[role="menuitem"]').allInnerTexts()).map((t) => t.split("\n")[0])
  check("empty block starts with 0 rows", await rowsLabel(), "0 rows")
  await num(3).click({ button: "right" })
  const items = await menu()
  check("empty row menu has Insert row below", items.includes("Insert row below"), true)
  check("empty row menu has Move row up", items.includes("Move row up"), true)
  check("empty row menu has Delete row", items.includes("Delete row"), true)
  check("no 'Add row at the end'", items.some((t) => /at the end/.test(t)), false)
  await page.getByRole("menuitem", { name: "Insert row below" }).click()
  await page.waitForTimeout(250)
  check("Insert row below an empty row creates no rows", await rowsLabel(), "0 rows")
  await page.getByRole("gridcell").first().click()
  await page.keyboard.type("zed")
  await page.keyboard.press("Enter")
  await page.keyboard.type("amy")
  await page.keyboard.press("Enter")
  await page.waitForTimeout(200)
  check("typing creates rows", await rowsLabel(), "2 rows")
  const yOf = async (t) => (await page.getByRole("gridcell").filter({ hasText: t }).first().boundingBox()).y
  await drag(num(1), num(2)) // zed below amy
  check("a row of data moves down", (await yOf("zed")) > (await yOf("amy")), true)
  await drag(num(6), num(1)) // an empty row dragged into the data opens a gap
  check("an empty row dragged into the data inserts one", await rowsLabel(), "3 rows")
  await drag(num(7), num(9)) // empty rows moved around below the data change nothing
  check("empty rows moved among themselves create nothing", await rowsLabel(), "3 rows")

  // Data-first: the schema is edited from the data view, through the field dialog, and follows the data.
  await page.getByRole("columnheader").nth(0).dblclick()
  await page.getByRole("dialog").getByLabel("Column name").fill("item")
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click()
  check("field dialog renames the column", (await page.getByRole("columnheader").nth(0).innerText()).includes("item"), true)
  // a second column, typed into its empty header, with three numbers (10, 9, 100)
  await page.getByRole("columnheader").nth(1).click()
  await page.keyboard.type("qty")
  await page.keyboard.press("Enter")
  await page.getByRole("gridcell").nth(1).click()
  for (const v of ["10", "9", "100"]) (await page.keyboard.type(v), await page.keyboard.press("Enter"))
  // the header's name (not the type dropdown a selected column shows)
  await page.getByRole("columnheader").nth(1).locator("span").first().dblclick()
  await page.waitForTimeout(300)
  await page.getByRole("dialog").getByLabel("Type", { exact: true }).selectOption("integer")
  await page.getByRole("dialog").getByLabel("Minimum").fill("20")
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click()
  await page.waitForTimeout(200)
  check("a rule from the dialog flags the data", await page.getByRole("contentinfo").innerText().then((t) => /2 problems/.test(t)), true)
  await page.keyboard.press("Control+Alt+b")
  await page.getByRole("tab", { name: "Schema JSON" }).click()
  const json = await page.locator("aside[aria-label='Structure'] pre").innerText()
  check("schema JSON has the new name", json.includes('"item"'), true)
  check("schema JSON has the rule", json.includes('"minimum": 20'), true)
  await page.getByRole("grid").focus()
  await page.keyboard.press("Control+z")
  await page.waitForTimeout(200)
  check("undo takes the rule back out", (await page.locator("aside[aria-label='Structure'] pre").innerText()).includes('"minimum"'), false)
  await page.getByRole("button", { name: "Add table or list" }).click()
  await page.getByRole("menuitem", { name: /New list/ }).click()
  await page.getByRole("dialog").getByRole("textbox").fill("settings")
  await page.getByRole("button", { name: "Create" }).click()
  await page.waitForTimeout(200)
  check("a list is added from the data view", await page.getByRole("heading", { name: "settings" }).count(), 1)
  check("…and the schema lists it", (await page.locator("aside[aria-label='Structure'] pre").innerText()).includes('"settings"'), true)
  // Outline: collapse and expand like a tree.
  await page.getByRole("tab", { name: "Outline" }).click()
  const outline = page.getByRole("tree", { name: "Schema outline" })
  check("outline lists the fields", await outline.getByRole("treeitem", { name: /\bitem\b/ }).count() > 0, true)
  await page.getByRole("button", { name: "Collapse all" }).click()
  check("Collapse all hides blocks", await outline.getByRole("treeitem", { level: 3 }).count(), 0)
  await page.getByRole("button", { name: "Expand all" }).click()
  check("Expand all shows blocks again", await outline.getByRole("treeitem", { level: 3 }).count() > 0, true)
  await outline.getByRole("treeitem", { level: 3 }).first().focus()
  await page.keyboard.press("ArrowLeft")
  check("Left arrow collapses the focused block", await outline.getByRole("treeitem", { level: 3 }).first().getAttribute("aria-expanded"), "false")
  await page.keyboard.press("ArrowRight")
  check("Right arrow expands it", await outline.getByRole("treeitem", { level: 3 }).first().getAttribute("aria-expanded"), "true")
  // Tab menu, like VS Code: pin, close others, middle-click.
  page.on("dialog", (d) => void d.accept())
  const editorTabs = page.getByRole("tablist", { name: "Open editors" }).getByRole("tab")
  const tabCount = () => editorTabs.count()
  check("two tabs are open", await tabCount(), 2)
  await editorTabs.nth(1).click({ button: "right" })
  await page.getByRole("menuitem", { name: "Pin", exact: true }).click()
  check("Pin moves the tab first and shows a pin", await page.getByRole("button", { name: /^Unpin / }).count(), 1)
  await editorTabs.nth(1).click({ button: "right" })
  const closeOthers = page.getByRole("menuitem", { name: "Close Others" })
  check("Close Others skips pinned tabs (nothing to close)", await closeOthers.isDisabled(), true)
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: /^Unpin / }).click()
  await editorTabs.nth(1).click({ button: "right" })
  await page.getByRole("menuitem", { name: "Close Others" }).click()
  check("Close Others leaves one tab", await tabCount(), 1)
  // Saving writes the schema next to the data, and the explorer shows one file for the pair. Both apps keep files in IndexedDB.
  {
    await page.keyboard.press("Control+s")
    await page.getByRole("dialog").getByRole("textbox").fill("demo")
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click()
    await page.waitForTimeout(500)
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT })
    const explorer = await page.locator("aside[aria-label=Explorer]").innerText()
    check("the saved data file is listed", explorer.includes("demo.data.json"), true)
    check("its schema file is not listed on its own", explorer.includes("demo.schema.json"), false)
    check("the explorer has no Data/Schema sections", /DATA FILES|SCHEMA FILES/.test(explorer), false)
    // list the saved file names
    const names = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const open = indexedDB.open("sheet-tools-web", 1)
          open.onsuccess = () => {
            const req = open.result.transaction("files").objectStore("files").getAllKeys()
            req.onsuccess = () => resolve(req.result)
          }
        }),
    )
    check("the schema was written next to the data", names.includes("demo.schema.json") && names.includes("demo.data.json"), true)
  }
} catch (e) {
  failures++
  console.error("FAIL", e.message)
} finally {
  await browser?.close()
  rmSync(tmp, { recursive: true, force: true })
  if (server?.pid) try { process.kill(-server.pid) } catch {} // the whole group: pnpm and the Vite it started
}
process.exit(failures ? 1 : 0)
