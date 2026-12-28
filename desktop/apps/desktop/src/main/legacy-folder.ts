import { promises as fs } from "node:fs"
import { join } from "node:path"

/**
 * The names of the .json files in the workspace folder that versions before IndexedDB used. `chosen`: the person picked this
 * folder, so when it is missing (an external drive that is not connected) that is an error, not an empty workspace.
 */
export async function legacyNames(dir: string, chosen: boolean): Promise<string[]> {
  try {
    return (await fs.readdir(dir, { withFileTypes: true })).filter((e) => e.isFile() && e.name.endsWith(".json") && !e.name.startsWith(".")).map((e) => e.name)
  } catch (e) {
    if (!chosen && (e as NodeJS.ErrnoException).code === "ENOENT") return []
    throw e
  }
}

/** The text of one of those files. */
export async function legacyText(dir: string, name: string): Promise<string> {
  if (!(await legacyNames(dir, true)).includes(name)) throw new Error(`File not found: ${name}`)
  return fs.readFile(join(dir, name), "utf8")
}
