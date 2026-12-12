import { useEffect, useState } from "react"
import { FIELD_TYPES, type FieldDef, type FieldType } from "@sheet-tools/core"
import { useStore } from "#stores/workspace"
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, Input, Select, Switch } from "#components/ui"
import { applyFieldEdit, fieldError, readField, type FieldTarget } from "../api/field-edit"

const list = (text: string): string[] | undefined => {
  const items = text.split(",").map((s) => s.trim()).filter(Boolean)
  return items.length ? items : undefined
}
const num = (text: string): number | undefined => (text.trim() !== "" && Number.isFinite(Number(text)) ? Number(text) : undefined)

function Row({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={`flex flex-col gap-1 text-[11px] font-medium text-muted-foreground ${wide ? "col-span-2" : ""}`}>
      {label}
      {children}
    </label>
  )
}

interface Props {
  file: string
  /** The field being edited; null keeps the dialog closed. */
  target: FieldTarget | null
  /** Names a table column "column" and a list key "key" in the wording. */
  noun: "column" | "key"
  onClose: () => void
}

/**
 * Everything the schema knows about one column or list key: name, type, required, constraints and notes. The data view is the only
 * editor, so this is where rules are defined. Changes apply together, as one undo step, when you press Save.
 */
export function FieldDialog({ file, target, noun, onClose }: Props) {
  const [draft, setDraft] = useState<FieldDef | null>(null)
  const [enumText, setEnumText] = useState("")
  const [examplesText, setExamplesText] = useState("")
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const f = target ? readField(file, target) : undefined
    setDraft(f ? { ...f } : null)
    setEnumText(f?.enum?.join(", ") ?? "")
    setExamplesText(f?.examples?.join(", ") ?? "")
    setError(null)
  }, [file, target])

  if (!target || !draft) return null
  const set = (patch: Partial<FieldDef>) => setDraft({ ...draft, ...patch })
  const full = (): FieldDef => {
    const d = { ...draft, enum: list(enumText), examples: list(examplesText) }
    // Constraints that do not fit the chosen type are not kept.
    if (d.type !== "string") (delete d.pattern, delete d.minLength, delete d.maxLength)
    if (d.type !== "number" && d.type !== "integer") (delete d.minimum, delete d.maximum, delete d.format)
    return Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined && v !== "")) as unknown as FieldDef
  }
  const save = () => {
    const f = full()
    const problem = fieldError(file, target, f) ?? applyFieldEdit(file, target, f)
    if (problem) return setError(problem)
    useStore.getState().requestFocus()
    onClose()
  }
  const label = noun === "column" ? "Column" : "Key"
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="top-[10%] max-w-lg" onCloseAutoFocus={(e) => (e.preventDefault(), useStore.getState().requestFocus())}>
        <form
          className="flex flex-col gap-4 p-5"
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          <div>
            <DialogTitle className="text-sm font-semibold">Edit {noun}: {target.name}</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">Rules are checked against the data and saved with the file’s schema.</DialogDescription>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Row label={`${label} name`}>
              <Input autoFocus className="font-mono text-xs" aria-label={`${label} name`} value={draft.name} onChange={(e) => set({ name: e.target.value })} onFocus={(e) => e.currentTarget.select()} />
            </Row>
            <Row label="Type">
              <Select aria-label="Type" value={draft.type} onChange={(e) => set({ type: e.target.value as FieldType })}>
                {FIELD_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </Row>
            {noun === "column" && (
              <Row label="Required">
                <div className="flex h-7 items-center gap-2 font-normal">
                  <Switch checked={!!draft.required} label="Required" onChange={(v) => set({ required: v || undefined })} />
                  <span>{draft.required ? "Must be filled in" : "Optional (empty allowed)"}</span>
                </div>
              </Row>
            )}
            {(draft.type === "number" || draft.type === "integer") && (
              <Row label="Number format">
                <Select aria-label="Number format" value={draft.format ?? ""} onChange={(e) => set({ format: (e.target.value || undefined) as FieldDef["format"] })}>
                  <option value="">none</option>
                  <option>Long</option>
                  <option>BigDecimal</option>
                </Select>
              </Row>
            )}
            <Row label="Description" wide>
              <Input aria-label="Description" value={draft.description ?? ""} onChange={(e) => set({ description: e.target.value })} />
            </Row>
            {draft.type === "string" && (
              <>
                <Row label="Pattern (regex)" wide>
                  <Input aria-label="Pattern" className="font-mono text-xs" value={draft.pattern ?? ""} onChange={(e) => set({ pattern: e.target.value })} />
                </Row>
                <Row label="Min length">
                  <Input aria-label="Min length" inputMode="numeric" value={draft.minLength ?? ""} onChange={(e) => set({ minLength: num(e.target.value) })} />
                </Row>
                <Row label="Max length">
                  <Input aria-label="Max length" inputMode="numeric" value={draft.maxLength ?? ""} onChange={(e) => set({ maxLength: num(e.target.value) })} />
                </Row>
              </>
            )}
            {(draft.type === "number" || draft.type === "integer") && (
              <>
                <Row label="Minimum">
                  <Input aria-label="Minimum" inputMode="decimal" value={draft.minimum ?? ""} onChange={(e) => set({ minimum: num(e.target.value) })} />
                </Row>
                <Row label="Maximum">
                  <Input aria-label="Maximum" inputMode="decimal" value={draft.maximum ?? ""} onChange={(e) => set({ maximum: num(e.target.value) })} />
                </Row>
              </>
            )}
            <Row label="Allowed values (comma separated)" wide>
              <Input aria-label="Allowed values" className="font-mono text-xs" value={enumText} onChange={(e) => setEnumText(e.target.value)} />
            </Row>
            <Row label="Examples (comma separated)" wide>
              <Input aria-label="Examples" className="font-mono text-xs" value={examplesText} onChange={(e) => setExamplesText(e.target.value)} />
            </Row>
          </div>
          {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="default">
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
