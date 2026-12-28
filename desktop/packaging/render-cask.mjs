// Renders the Homebrew cask for a desktop release. Every value must be filled from a checksum
// that is in the checksum file, or nothing is written.
//
//   node desktop/packaging/render-cask.mjs --version 1.2.3 --checksums SHA256SUMS --out Casks/sheet-tools.rb

import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname } from "node:path"
import { parseArgs } from "node:util"

const template = new URL("homebrew/sheet-tools.rb.tmpl", import.meta.url)

const { values } = parseArgs({
  options: { version: { type: "string" }, checksums: { type: "string" }, out: { type: "string" } },
})
for (const flag of ["version", "checksums", "out"]) {
  if (!values[flag]) throw new Error(`--${flag} is required`)
}
const { version } = values
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`--version must be MAJOR.MINOR.PATCH, got '${version}'`)

// `<sha256>  Sheet-Tools-mac-arm64.dmg`, as `sha256sum` writes it, keyed by architecture.
const checksums = new Map()
for (const line of (await readFile(values.checksums, "utf8")).split("\n")) {
  const match = /^([0-9a-f]{64})\s+\*?Sheet-Tools-mac-([a-z0-9]+)\.dmg$/.exec(line.trim())
  if (match) checksums.set(match[2], match[1])
}

const missing = []
const cask = (await readFile(template, "utf8"))
  .replaceAll("{{version}}", version)
  .replaceAll(/\{\{sha256:([a-z0-9]+)\}\}/g, (_, arch) => {
    const sha = checksums.get(arch)
    if (!sha) missing.push(arch)
    return sha ?? ""
  })
if (missing.length > 0) throw new Error(`no checksum for ${missing.join(", ")}: the release files are incomplete`)

const leftover = /\{\{[^}]*\}\}/.exec(cask)
if (leftover) throw new Error(`unfilled placeholder ${leftover[0]} in the cask template`)

await mkdir(dirname(values.out), { recursive: true })
await writeFile(values.out, cask)
console.log(`${values.out}  sheet-tools ${version}`)
