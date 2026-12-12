import { promises as fs, watch, type FSWatcher } from "node:fs"
import { basename, join, resolve, sep } from "node:path"

/** A folder of .json files. All file names are validated so the renderer can never escape it. */
export class Workspace {
  private watcher: FSWatcher | null = null
  private timer: NodeJS.Timeout | null = null

  constructor(public dir: string) {}

  async ensure() {
    await fs.mkdir(this.dir, { recursive: true })
  }

  /** Resolves a bare file name inside the workspace, or throws. */
  path(name: string): string {
    if (typeof name !== "string" || name !== basename(name) || !name.endsWith(".json") || name.startsWith(".") || name.length > 200) {
      throw new Error(`Invalid file name: ${name}`)
    }
    const full = resolve(this.dir, name)
    if (!full.startsWith(resolve(this.dir) + sep)) throw new Error(`Invalid file name: ${name}`)
    return full
  }

  async list(): Promise<string[]> {
    await this.ensure()
    const entries = await fs.readdir(this.dir, { withFileTypes: true })
    return entries
      .filter((e) => e.isFile() && e.name.endsWith(".json") && !e.name.startsWith("."))
      .map((e) => e.name)
      .sort()
  }

  read(name: string) {
    return fs.readFile(this.path(name), "utf8")
  }

  async write(name: string, text: string) {
    await this.ensure()
    // Write then rename so a crash never leaves a half-written file.
    const target = this.path(name)
    const tmp = join(this.dir, `.${basename(name)}.${process.pid}.tmp`)
    await fs.writeFile(tmp, text, "utf8")
    await fs.rename(tmp, target)
  }

  remove(name: string) {
    return fs.unlink(this.path(name))
  }

  watch(onChange: () => void) {
    this.unwatch()
    try {
      this.watcher = watch(this.dir, () => {
        if (this.timer) clearTimeout(this.timer)
        this.timer = setTimeout(onChange, 150)
      })
    } catch {
      /* folder missing: nothing to watch */
    }
  }

  unwatch() {
    this.watcher?.close()
    this.watcher = null
  }
}
