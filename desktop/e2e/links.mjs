// End-to-end check of the web app's ?schema_url= and ?data_url= parameters.
//   node e2e/links.mjs   starts the Vite dev server and drives it in Chromium (set CHROMIUM_PATH to use an installed one)
import { chromium } from "playwright"
import { spawn } from "node:child_process"
import { createServer } from "node:http"
import { fileURLToPath } from "node:url"
import fs from "node:fs"
import path from "node:path"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const crew = fs.readFileSync(path.join(root, "e2e/fixtures/crew.schema.json"), "utf8")
const crew2 = crew.replaceAll('"age"', '"years"')
const workbook = (name, rows) => JSON.stringify({ "@entity": "workbook", name, sheets: [{ "@entity": "sheet", name: "sheet_1", blocks: [{ "@entity": "table", name: "people", header: ["name", "age"], rows }] }] })
let failures = 0
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) failures++
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`)
}

const served = { "/crew.schema.json": crew, "/team.data.json": workbook("team", [["Asha", 31]]), "/api/export?id=7&v=2": workbook("from_api", [["Ben", 27]]), "/100%.data.json": workbook("percent", [["Chen", 45]]) }
const hits = {}
const files = createServer((req, res) => {
  hits[req.url] = (hits[req.url] ?? 0) + 1
  if (req.url === "/locked.data.json") return res.writeHead(200).end(workbook("locked", []))
  res.writeHead(served[req.url] ? 200 : 404, { "access-control-allow-origin": "*" }).end(served[req.url] ?? "not found")
})
await new Promise((r) => files.listen(0, "127.0.0.1", r))
const base = `http://127.0.0.1:${files.address().port}`

const APP = "http://localhost:5198/"
const server = spawn("pnpm", ["--filter", "@sheet-tools/web", "dev", "--port", "5198", "--strictPort"], { cwd: root, stdio: "ignore", detached: true })
let browser
try {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(APP)).ok) break
    } catch {}
    await new Promise((r) => setTimeout(r, 500))
  }
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  /** A browser with an empty workspace. `answer` is what the person says to "Overwrite it?". */
  const visitor = async () => {
    const context = await browser.newContext({ viewport: { width: 1360, height: 780 } })
    const page = await context.newPage()
    const v = { page, asked: 0, answer: false }
    page.on("dialog", (d) => (v.asked++, v.answer ? d.accept() : d.dismiss()))
    v.open = async (params) => {
      await page.goto(APP + "?" + new URLSearchParams(params))
      await page.getByRole("button", { name: /Skip for now|^Workbooks$/ }).first().waitFor()
      await page.waitForTimeout(400)
    }
    v.view = async () => ({ schema: await page.locator("[role=row][data-field]").evaluateAll((rs) => rs.map((r) => r.dataset.field)), data: (await page.getByText("Asha", { exact: true }).count()) + (await page.getByText("Ben", { exact: true }).count()) + (await page.getByText("Chen", { exact: true }).count()) > 0 })
    v.listed = (name) => page.locator(`[data-node="schema:${name}"]`).count()
    v.toast = async (re) => (await page.getByText(re).count()) > 0
    return v
  }

  let v = await visitor()
  await v.open({ schema_url: `${base}/crew.schema.json` })
  check("schema_url: opens in the Schema view", await v.view(), { schema: ["name", "age"], data: false })
  check("schema_url: downloaded once", hits["/crew.schema.json"], 1)
  await v.open({ schema_url: `${base}/crew.schema.json` })
  check("the same link again: opens without a question", [await v.view(), v.asked], [{ schema: ["name", "age"], data: false }, 0])
  served["/crew.schema.json"] = crew2
  await v.open({ schema_url: `${base}/crew.schema.json` })
  check("the file changed, Cancel: asks, and opens the copy that is there", [(await v.view()).schema, v.asked], [["name", "age"], 1])
  v.answer = true
  await v.open({ schema_url: `${base}/crew.schema.json` })
  check("the file changed, OK: shows the new file", [(await v.view()).schema, v.asked], [["name", "years"], 2])
  await v.open({ data_url: `${base}/team.data.json` })
  check("data_url with a schema in the workspace: still opens in the Data view", await v.view(), { schema: [], data: true })

  v = await visitor()
  await v.open({ data_url: `${base}/team.data.json` })
  check("data_url: opens in the Data view, with no Welcome screen", [await v.view(), await v.toast(/Skip for now/)], [{ schema: [], data: true }, false])

  v = await visitor()
  await v.open({ schema_url: `${base}/crew.schema.json`, data_url: `${base}/api/export?id=7&v=2` })
  check("both: the workbook is on screen, from an address with its own query", await v.view(), { schema: [], data: true })
  await v.page.getByRole("button", { name: "Schemas", exact: true }).click()
  check("both: the schema is in the workspace", await v.listed("crew.schema.json"), 1)

  v = await visitor()
  await v.open({ data_url: `${base}/100%.data.json` })
  check("a stray % in the address: opens", (await v.view()).data, true)

  for (const [name, params, message] of [
    ["not found", { data_url: `${base}/missing.data.json` }, /answered 404/],
    ["no CORS", { data_url: `${base}/locked.data.json` }, /CORS/],
    ["a schema in data_url", { data_url: `${base}/crew.schema.json` }, /looks like a schema, not a workbook/],
    ["not http(s)", { schema_url: "javascript:alert(1)" }, /Only http and https/],
    ["not an address", { schema_url: "crew" }, /Enter a full address/],
  ]) {
    v = await visitor()
    await v.open(params)
    check(`${name}: the app starts and says why`, await v.toast(message), true)
  }
  v = await visitor()
  await v.open({})
  check("no parameters: the Welcome screen, as before", await v.toast(/Skip for now/), true)
} catch (e) {
  failures++
  console.log("FAIL", e.message)
} finally {
  await browser?.close()
  files.close()
  if (server.pid) try { process.kill(-server.pid) } catch {}
}
console.log(failures ? `${failures} failed` : "all passed")
process.exit(failures ? 1 : 0)
