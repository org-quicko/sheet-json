import { useEffect, useState } from "react"
import { FIELD_TYPES, type FieldType } from "@sheet-tools/core"
import { useModeler } from "#stores/modeler"
import { useStore } from "#stores/workspace"
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, Select, Switch } from "#components/ui"

interface Props {
  /** The header the user typed in the data grid; null keeps the dialog closed. */
  name: string | null
  sheet: string
  block: string
  onClose: () => void
}

/** "Add field to model": typing a new header in the grid asks here instead of silently changing the model. */
export function AddFieldDialog({ name, sheet, block, onClose }: Props) {
  const [type, setType] = useState<FieldType>("string")
  const [required, setRequired] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setType("string")
    setRequired(false)
    setError(null)
  }, [name])
  if (name === null) return null
  const add = async () => {
    const problem = await useModeler.getState().requestOp({ t: "addField", sheet, block, field: { name, type, ...(required ? { required: true } : {}) } })
    if (problem) return setError(problem)
    useStore.getState().toast(`Added “${name}” to the model`)
    onClose()
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent onCloseAutoFocus={(e) => (e.preventDefault(), useStore.getState().requestFocus())}>
        <form
          className="flex flex-col gap-3 p-5"
          onSubmit={(e) => {
            e.preventDefault()
            void add()
          }}
        >
          <DialogTitle className="text-sm font-semibold">Add field “{name}” to the model?</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">The model defines which fields exist. Every data file bound to it gets an empty column for this field.</DialogDescription>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[11px] font-medium text-muted-foreground">
              Type
              <Select aria-label="Type" autoFocus value={type} onChange={(e) => setType(e.target.value as FieldType)}>
                {FIELD_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </label>
            <div className="flex flex-col gap-1 text-[11px] font-medium text-muted-foreground">
              Required
              <div className="flex h-7 items-center gap-2 font-normal text-foreground">
                <Switch checked={required} label="Required" onChange={setRequired} />
                {required ? "Must be filled in" : "Optional"}
              </div>
            </div>
          </div>
          {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="default">
              Add to model
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
