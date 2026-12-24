import { useEffect, useState } from "react"
import { useModeler } from "#stores/modeler"
import { useStore } from "#stores/workspace"
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, Select } from "#components/ui"

/** Pick a schema of the workspace to check the open workbook against. */
export function CheckDialog() {
  const open = useModeler((s) => s.checking)
  const schemas = useModeler((s) => s.schemas)
  const current = useStore((s) => s.docs[useModeler.getState().dataFile ?? ""]?.checkedBy?.file)
  const [picked, setPicked] = useState("")
  useEffect(() => {
    if (open) setPicked(current ?? useModeler.getState().schema?.file ?? useModeler.getState().schemas[0] ?? "")
  }, [open, current])
  const m = useModeler.getState()
  // the list can change while the dialog is open (MCP), so the choice is always one of the schemas that are there
  const choice = schemas.includes(picked) ? picked : (schemas[0] ?? "")
  return (
    <Dialog open={open} onOpenChange={(o) => !o && m.hideCheck()}>
      {open && (
        <DialogContent>
          <form
            className="flex flex-col gap-3 p-5"
            onSubmit={(e) => {
              e.preventDefault()
              m.hideCheck()
              void m.checkAgainst(choice)
            }}
          >
            <DialogTitle className="text-sm font-semibold">Check against schema</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {schemas.length ? "Cells that break the schema are marked. The workbook does not change." : "There is no schema in the workspace. Import a schema, then run this command again."}
            </DialogDescription>
            {schemas.length > 0 && (
              <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
                Schema
                <Select
                  autoFocus
                  value={choice}
                  onChange={(e) => setPicked(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return
                    e.preventDefault()
                    e.currentTarget.form?.requestSubmit()
                  }}
                >
                  {schemas.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </Select>
              </label>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" onClick={m.hideCheck}>
                Cancel
              </Button>
              {schemas.length ? (
                <Button type="submit" variant="default">
                  Check
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="default"
                  onClick={() => {
                    m.hideCheck()
                    m.showImport("schema")
                  }}
                >
                  Import schema…
                </Button>
              )}
            </div>
          </form>
        </DialogContent>
      )}
    </Dialog>
  )
}
