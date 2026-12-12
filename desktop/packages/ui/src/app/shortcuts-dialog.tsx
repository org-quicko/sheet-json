import { useStore } from "#stores/workspace"
import { getCommands } from "./commands"
import { formatKeys } from "#lib/utils"
import { Dialog, DialogContent, DialogDescription, DialogTitle, Kbd } from "#components/ui"

const GRID: [string, string][] = [
  ["Move", "↑ ↓ ← →"],
  ["Next / previous cell", "Tab / Shift+Tab"],
  ["Edit cell", "F2 or Enter or type"],
  ["Commit / cancel edit", "Enter / Esc"],
  ["Clear cell", "Delete"],
  ["Copy / cut / paste", "Mod+C / X / V"],
  ["Start / end of row", "Home / End"],
  ["Top / bottom", "Mod+↑ / Mod+↓"],
]

export function ShortcutsDialog() {
  const open = useStore((s) => s.help)
  const setHelp = useStore((s) => s.setHelp)
  const groups: Record<string, { label: string; keys: string }[]> = {}
  for (const c of getCommands()) {
    if (!c.keys) continue
    ;(groups[c.group] ??= []).push({ label: c.label, keys: formatKeys(c.keys) })
  }
  const mod = formatKeys("$mod")
  return (
    <Dialog open={open} onOpenChange={setHelp}>
      <DialogContent className="top-[8%] max-w-3xl p-6">
        <DialogTitle className="text-base font-semibold">Keyboard shortcuts</DialogTitle>
        <DialogDescription className="mb-4 text-muted-foreground">Everything is also reachable from the command palette ({formatKeys("$mod+k")}).</DialogDescription>
        <div className="grid max-h-[66vh] grid-cols-2 gap-x-8 gap-y-5 overflow-auto">
          {Object.entries(groups).map(([g, items]) => (
            <section key={g}>
              <h3 className="mb-1 border-b border-border pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{g}</h3>
              {items.map((i) => (
                <div key={i.label} className="flex items-center justify-between py-1">
                  <span>{i.label}</span>
                  <Kbd>{i.keys}</Kbd>
                </div>
              ))}
            </section>
          ))}
          <section>
            <h3 className="mb-1 border-b border-border pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Data grid</h3>
            {GRID.map(([l, k]) => (
              <div key={l} className="flex items-center justify-between py-1">
                <span>{l}</span>
                <Kbd>{k.replace(/Mod/g, mod)}</Kbd>
              </div>
            ))}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  )
}
