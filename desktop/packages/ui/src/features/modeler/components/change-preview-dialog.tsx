import { describeOp } from "@sheet-tools/core"
import { useModeler } from "#stores/modeler"
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle } from "#components/ui"

/** Shown before a change to the model that would move, convert or delete values in its data files, like a migration preview. */
export function ChangePreviewDialog() {
  const preview = useModeler((s) => s.preview)
  const confirm = useModeler((s) => s.confirmPreview)
  const cancel = useModeler((s) => s.cancelPreview)
  return (
    <Dialog open={!!preview} onOpenChange={(o) => !o && cancel()}>
      {preview && (
        <DialogContent className="max-w-lg">
          <div className="flex flex-col gap-3 p-5">
            <DialogTitle className="text-sm font-semibold">{describeOp(preview.op)}</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">This changes the model and brings every bound data file along. Nothing is written to disk until you save.</DialogDescription>
            <ul className="flex flex-col divide-y divide-border rounded-md border border-border" aria-label="Effect on data files">
              {preview.files.map(({ file, impact }) => (
                <li key={file} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="truncate font-mono text-xs">{file}</span>
                  <span className="flex shrink-0 gap-3 text-xs">
                    {impact.carried > 0 && <span>{impact.carried} carried over</span>}
                    {impact.unconverted > 0 && <span className="text-destructive">{impact.unconverted} cannot be converted</span>}
                    {impact.lost > 0 && <span className="text-destructive">{impact.lost} deleted</span>}
                    {impact.carried + impact.unconverted + impact.lost === 0 && <span className="text-muted-foreground">no change</span>}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2">
              <Button onClick={cancel}>Cancel</Button>
              <Button variant="default" autoFocus onClick={confirm}>
                Apply to model and data
              </Button>
            </div>
          </div>
        </DialogContent>
      )}
    </Dialog>
  )
}
