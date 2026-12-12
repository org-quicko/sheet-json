import { Command } from "cmdk"
import { FileJson, Table2, List } from "lucide-react"
import { docTitle, useStore } from "#stores/workspace"
import { enabledCommands } from "./commands"
import { formatKeys, fileKind } from "#lib/utils"
import { Dialog, DialogContent, DialogDescription, DialogTitle, Kbd } from "#components/ui"

export function CommandPalette() {
  const mode = useStore((s) => s.palette)
  const setPalette = useStore((s) => s.setPalette)
  const files = useStore((s) => s.files)
  const docs = useStore((s) => s.docs)
  const schemas = useStore((s) => s.schemas)
  const open = mode !== "closed"
  const close = () => {
    setPalette("closed")
    useStore.getState().requestFocus()
  }

  const items = mode === "commands" ? enabledCommands() : []
  const blocks: { file: string; sheet: number; block: number; label: string; kind: "table" | "list" }[] = []
  if (mode === "goto") {
    for (const f of [...files, ...Object.keys(docs).filter((k) => !files.includes(k))]) {
      const def = fileKind(f) === "schema" ? (docs[f]?.def ?? schemas[f]) : undefined
      const data = docs[f]?.data
      if (def) def.sheets.forEach((s, si) => s.blocks.forEach((b, bi) => blocks.push({ file: f, sheet: si, block: bi, label: `${s.name} › ${b.name}`, kind: b.kind })))
      if (data) data.sheets.forEach((s, si) => s.blocks.forEach((b, bi) => blocks.push({ file: f, sheet: si, block: bi, label: `${s.name} › ${b.name}`, kind: b["@entity"] })))
    }
  }

  const gotoFile = async (file: string, sheet?: number, block?: number) => {
    close()
    await useStore.getState().openFile(file)
    if (sheet !== undefined) useStore.getState().setSel(file, { sheet, block: block ?? 0, field: 0, r: 0, c: 0 })
  }

  const grouped = items.reduce<Record<string, typeof items>>((acc, c) => ((acc[c.group] ??= []).push(c), acc), {})

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent hideClose className="top-[12%] max-w-xl overflow-hidden p-0" onCloseAutoFocus={(e) => e.preventDefault()}>
        <DialogTitle className="sr-only">{mode === "goto" ? "Go to file or block" : "Command palette"}</DialogTitle>
        <DialogDescription className="sr-only">Type to filter, arrows to move, Enter to run.</DialogDescription>
        <Command loop className="flex max-h-[60vh] flex-col">
          <div className="flex items-center border-b border-border px-3">
            <Command.Input
              autoFocus
              placeholder={mode === "goto" ? "Go to file or block…" : "Type a command…"}
              className="h-11 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            <Kbd>Esc</Kbd>
          </div>
          <Command.List className="overflow-auto p-1.5">
            <Command.Empty className="px-3 py-6 text-center text-muted-foreground">No results</Command.Empty>
            {mode === "commands" &&
              Object.entries(grouped).map(([group, cmds]) => (
                <Command.Group key={group} heading={group} className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground">
                  {cmds.map((c) => (
                    <Command.Item
                      key={c.id}
                      value={`${c.group} ${c.label}`}
                      onSelect={() => {
                        close()
                        setTimeout(() => void c.run(), 0)
                      }}
                      className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 data-[selected=true]:bg-muted"
                    >
                      <span>{c.label}</span>
                      {c.keys && <Kbd>{formatKeys(c.keys)}</Kbd>}
                    </Command.Item>
                  ))}
                </Command.Group>
              ))}
            {mode === "goto" && (
              <>
                <Command.Group heading="Files" className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground">
                  {[...files, ...Object.keys(docs).filter((k) => !files.includes(k))].map((f) => (
                    <Command.Item key={f} value={`file ${f}`} onSelect={() => void gotoFile(f)} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 data-[selected=true]:bg-muted">
                      <FileJson className="size-3.5 text-muted-foreground" />
                      {docTitle(f)}
                    </Command.Item>
                  ))}
                </Command.Group>
                {blocks.length > 0 && (
                  <Command.Group heading="Blocks" className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground">
                    {blocks.map((b) => (
                      <Command.Item key={`${b.file}:${b.sheet}:${b.block}`} value={`block ${b.label} ${b.file}`} onSelect={() => void gotoFile(b.file, b.sheet, b.block)} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 data-[selected=true]:bg-muted">
                        {b.kind === "table" ? <Table2 className="size-3.5 text-muted-foreground" /> : <List className="size-3.5 text-muted-foreground" />}
                        <span>{b.label}</span>
                        <span className="ml-auto text-xs text-muted-foreground">{b.file}</span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}
              </>
            )}
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  )
}
