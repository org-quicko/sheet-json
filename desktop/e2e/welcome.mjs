// End-to-end check of the Welcome screen's demo: it moves, and it does not move behind a dialog.
//   node e2e/welcome.mjs   starts the Vite dev server and drives it in Chromium (set CHROMIUM_PATH to use an installed one)
import { chromium } from "playwright"
import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"
import path from "node:path"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
let failures = 0
const check = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) failures++
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`)
}

const APP = "http://localhost:5196/"
const server = spawn("pnpm", ["--filter", "@sheet-tools/web", "dev", "--port", "5196", "--strictPort"], { cwd: root, stdio: "ignore", detached: true })
let browser
try {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(APP)).ok) break
    } catch {}
    await new Promise((r) => setTimeout(r, 500))
  }
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const page = await (await browser.newContext({ viewport: { width: 1360, height: 780 } })).newPage()
  await page.goto(APP)
  await page.getByRole("button", { name: /Skip for now/ }).waitFor()
  // by CSS, not by role: an open dialog hides the rest of the page from the accessibility tree
  const demo = page.locator('[aria-label="Product tour"]').locator("..")
  /** Whether the screen changes during more than two steps of the demo (700 ms each). */
  const moves = async () => {
    const first = await page.screenshot()
    for (let i = 0; i < 20; i++) {
      await page.waitForTimeout(80)
      if (!(await page.screenshot()).equals(first)) return true
    }
    return false
  }
  /** The scene on show and how many of its parts have appeared. */
  const step = () => demo.evaluate((d) => [d.querySelector('[aria-selected="true"]').textContent, d.querySelectorAll(".opacity-100").length])
  /** Opening, closing and the last step's transition are over. */
  const settle = () => page.waitForTimeout(900)

  await page.mouse.move(5, 5)
  check("the demo moves", await moves(), true)

  for (const [name, key] of [["Import", "i"], ["command palette", "ControlOrMeta+Shift+p"], ["shortcuts", "?"]]) {
    await page.keyboard.press(key)
    await page.getByRole("dialog").waitFor()
    await settle()
    check(`${name} dialog open: nothing moves`, await moves(), false)
    await page.keyboard.press("Escape")
    await page.getByRole("dialog").waitFor({ state: "hidden" })
    check(`${name} dialog closed: the demo moves again`, await moves(), true)
  }

  // The caret blinks by itself, so a stopped ticker is not enough. The last scene always has one.
  const carets = demo.locator(".animate-pulse")
  const blinks = async () => {
    const seen = new Set()
    for (let i = 0; i < 8; i++) {
      seen.add(await carets.evaluateAll((cs) => cs.map((c) => getComputedStyle(c).opacity).join()))
      await page.waitForTimeout(170)
    }
    return seen.size > 1
  }
  await page.getByRole("tab", { name: /Shortcuts for everything/ }).click()
  await page.mouse.move(5, 5)
  check("the caret blinks", await blinks(), true)
  await page.keyboard.press("ControlOrMeta+Shift+p")
  await page.getByRole("dialog").waitFor()
  await settle()
  check("a dialog open: the caret does not blink", await blinks(), false)
  await page.keyboard.press("Escape")
  await page.getByRole("dialog").waitFor({ state: "hidden" })

  // hover stops the steps but not a caret, so this part starts on the first scene, which has none
  await page.getByRole("tab", { name: /Design Schema/ }).click()
  await demo.hover()
  await settle()
  check("the pointer on the demo: nothing moves", await moves(), false)
  const before = await step()
  await page.keyboard.press("ControlOrMeta+Shift+p")
  await page.getByRole("dialog").waitFor()
  await settle()
  check("a dialog opened from a paused demo: it stays paused", [await moves(), await step()], [false, before])
  await page.keyboard.press("Escape")
  await page.getByRole("dialog").waitFor({ state: "hidden" })
  await settle()
  check("closed with the pointer still there: still paused, at the same step", [await moves(), await step()], [false, before])
  await page.mouse.move(5, 5)
  check("the pointer leaves: it goes on", await moves(), true)
} catch (e) {
  failures++
  console.log("FAIL", e.message)
} finally {
  await browser?.close()
  if (server.pid) try { process.kill(-server.pid) } catch {}
}
console.log(failures ? `${failures} failed` : "all passed")
process.exit(failures ? 1 : 0)
