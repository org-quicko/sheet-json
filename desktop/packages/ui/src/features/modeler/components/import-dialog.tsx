import { useEffect, useState } from "react"
import { ClipboardPaste, FolderOpen, Link } from "lucide-react"
import { useModeler } from "#stores/modeler"
import { useStore } from "#stores/workspace"
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, Input } from "#components/ui"
import { cn } from "#lib/utils"

type Source = "file" | "paste" | "url"

const SOURCES: { id: Source; label: string; icon: React.ReactNode }[] = [
  { id: "file", label: "File", icon: <FolderOpen /> },
  { id: "paste", label: "Paste", icon: <ClipboardPaste /> },
  { id: "url", label: "URL", icon: <Link /> },
]

/** Import a schema or workbook: from a file on disk, from pasted text, or from a web address. */
export function ImportDialog() {
  const importing = useModeler((s) => s.importing)
  const [source, setSource] = useState<Source>("file")
  const [text, setText] = useState("")
  const [name, setName] = useState("")
  const [url, setUrl] = useState("")
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!importing) return
    setText("")
    setName("")
    setUrl("")
    setBusy(false)
  }, [importing])

  const m = useModeler.getState()
  const expect = importing?.expect
  const what = expect ?? "schema or workbook"
  const to = importing?.to
  // a schema for a check is not kept, so the dialog says so before the import
  const check = to && to !== "schemas" ? to : undefined
  const applying = expect === "schema" && !!check
  const title = applying ? "Apply schema" : `Import ${expect ?? ""}`
  const submit = applying ? "Apply" : "Import"
  const effect = !check
    ? `A copy of the ${what} goes into the workspace and opens.`
    : expect === "schema"
      ? "Cells that break the schema are marked. The workbook does not change, and the schema does not go into the workspace."
      : check.check
        ? "A workbook goes into the workspace and opens. A schema only checks the open workbook and does not go into the workspace."
        : "A workbook goes into the workspace and opens. To apply a schema to a workbook, open the workbook first."
  // A dialog that was closed and opened again is a new one: an import started in the old one does not touch it.
  const wanted = () => useModeler.getState().importing === importing
  const run = async (fn: () => Promise<boolean>) => {
    setBusy(true)
    try {
      if ((await fn()) && wanted()) m.hideImport()
    } catch (e) {
      useStore.getState().toast(`Could not import: ${(e as Error).message}`, "error")
    } finally {
      if (wanted()) setBusy(false)
    }
  }

  return (
    <Dialog open={!!importing} onOpenChange={(o) => !o && m.hideImport()}>
      {importing && (
        <DialogContent className="max-w-lg">
          <div className="flex flex-col gap-3 p-5">
            <DialogTitle className="text-sm font-semibold">{title}</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">{effect}</DialogDescription>
            <div role="tablist" aria-label="Import from" className="flex gap-1 border-b border-border">
              {SOURCES.map((s) => (
                <button
                  key={s.id}
                  role="tab"
                  type="button"
                  aria-selected={source === s.id}
                  onClick={() => setSource(s.id)}
                  className={cn("-mb-px flex items-center gap-1.5 border-b-2 px-3 py-1.5 text-xs [&_svg]:size-3.5", source === s.id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
                >
                  {s.icon}
                  {s.label}
                </button>
              ))}
            </div>

            {source === "file" && (
              <div className="flex flex-col items-start gap-3 py-2">
                <p className="text-xs text-muted-foreground">Choose a .json file on this computer.</p>
                <Button variant="default" disabled={busy} onClick={() => void run(() => m.importFile({ expect, to }))}>
                  <FolderOpen /> Choose file…
                </Button>
              </div>
            )}

            {source === "paste" && (
              <form
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (text.trim()) void run(() => m.importText(name.trim(), text, { expect, to }))
                }}
              >
                <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                  JSON
                  <textarea
                    autoFocus
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    spellCheck={false}
                    placeholder={`Paste the ${what} here`}
                    className="h-48 w-full resize-y rounded-md border border-input bg-background p-2.5 font-mono text-[12px] text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                  File name (optional)
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="When empty, the name in the content is used" />
                </label>
                <div className="flex justify-end">
                  <Button type="submit" variant="default" disabled={busy || !text.trim()}>
                    {submit}
                  </Button>
                </div>
              </form>
            )}

            {source === "url" && (
              <form
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (url.trim()) void run(() => m.importUrl(url, { expect, to, wanted }))
                }}
              >
                <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                  Address
                  <Input autoFocus type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/report.schema.json" />
                </label>
                <div className="flex justify-end">
                  <Button type="submit" variant="default" disabled={busy || !url.trim()}>
                    {busy ? "Downloading…" : submit}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </DialogContent>
      )}
    </Dialog>
  )
}
