import type { IdbFiles } from "@sheet-tools/ui"

/** "1" after everything was copied (or the person gave up); before that, a JSON list of the files that were copied. */
export const IMPORTED = "sheet-tools:folder-imported"

interface Host {
  source: { legacyFiles(): Promise<string[]>; legacyFile(name: string): Promise<string> }
  files: Pick<IdbFiles, "create">
  memory: Pick<Storage, "getItem" | "setItem">
  /** Told what could not be copied; whether to try again at the next start. */
  retry(problem: string): boolean
}

/**
 * Copies the files of the workspace folder that older versions used into IndexedDB, once. A file already there is kept. What
 * cannot be copied does not stop the rest, and is tried again at the next start. A file that was copied is not copied again, so
 * one that was deleted in the app since does not come back.
 */
export async function importLegacyFolder({ source, files, memory, retry }: Host): Promise<void> {
  const state = memory.getItem(IMPORTED)
  if (state === "1") return
  const copied = new Set<string>(state ? (JSON.parse(state) as string[]) : [])
  const problems: string[] = []
  try {
    for (const name of await source.legacyFiles()) {
      if (copied.has(name)) continue
      try {
        await files.create(name, await source.legacyFile(name))
        copied.add(name)
        memory.setItem(IMPORTED, JSON.stringify([...copied]))
      } catch (e) {
        problems.push(`${name}: ${(e as Error).message}`)
      }
    }
  } catch (e) {
    problems.push((e as Error).message)
  }
  if (!problems.length || !retry(problems.join("\n"))) memory.setItem(IMPORTED, "1")
}
