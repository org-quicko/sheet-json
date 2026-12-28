import { useEffect, useId, useRef, useState } from "react"
import { Braces, ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react"
import { arrayItems, FIELD_FORMATS, FIELD_TYPES, type BlockDef, type FieldDef, type FieldFormat, type FieldType } from "@sheet-tools/core"
import { useModeler } from "#stores/modeler"
import { useStore } from "#stores/workspace"
import { cn } from "#lib/utils"
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, Select } from "#components/ui"

const list = (text: string): string[] | undefined => {
  const items = text.split(",").map((s) => s.trim()).filter(Boolean)
  return items.length ? items : undefined
}
const num = (text: string): number | undefined => (text.trim() !== "" && Number.isFinite(Number(text)) ? Number(text) : undefined)

interface TextCellProps {
  value: string
  label: string
  onCommit: (text: string) => void
  mono?: boolean
  disabled?: boolean
  placeholder?: string
  inputRef?: React.Ref<HTMLInputElement>
  /** Clears the text after committing (for an "add" row). */
  clearOnCommit?: boolean
}

/** A text cell that edits in place and commits on Enter or blur; Escape puts the old text back. */
function TextCell({ value, label, onCommit, mono, disabled, placeholder, inputRef, clearOnCommit }: TextCellProps) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  const commit = () => {
    if (text === value) return
    if (clearOnCommit) setText("")
    onCommit(text)
  }
  return (
    <input
      ref={inputRef}
      aria-label={label}
      disabled={disabled}
      placeholder={placeholder}
      value={text}
      className={cn("h-full w-full bg-transparent px-2.5 outline-none placeholder:text-muted-foreground/60 focus:bg-background focus:shadow-[inset_0_0_0_2px_var(--ring)] disabled:cursor-not-allowed disabled:bg-surface/60", mono && "font-mono text-xs")}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit()
        else if (e.key === "Escape") (setText(value), e.currentTarget.blur())
      }}
    />
  )
}

const COLS = "2.5rem minmax(9rem,1.2fr) 7rem 7rem 5.5rem minmax(8rem,1fr) minmax(8rem,1fr) 6rem 6rem minmax(10rem,1.4fr) 2.5rem"
const HEAD = ["#", "Name", "Type", "Format", "Required", "Allowed values", "Pattern", "Min", "Max", "Description", ""]

interface FieldRowsProps {
  fields: FieldDef[]
  /** List keys may always be empty, so they have no Required box. Keys of an object have one. */
  isList?: boolean
  /** Numbers the rows. Keys of an object are not numbered. */
  numbered?: boolean
  update: (field: string, patch: Partial<FieldDef>) => void
  add: (name: string) => void
  remove: (field: string) => void
  /** Text for the "add" row. */
  addLabel: string
  addPlaceholder: string
  /**
   * Shows the keys of an object field as rows below it, indented, in place of a dialog. The keys dialog uses this, so an object
   * inside an object is edited in the same place.
   */
  tree?: boolean
  /** How deep these fields are in the tree: 0 for the top. */
  depth?: number
}

const keysText = (f: FieldDef) => (f.properties?.length ? f.properties.map((p) => p.name).join(", ") : "Any object")

/**
 * Changes to a list of keys, kept as a draft until the keys dialog is saved. A key name can be used once in an object.
 */
function keyOps(owner: string, keys: FieldDef[], set: (next: FieldDef[]) => void) {
  const taken = (name: string) => {
    if (!keys.some((k) => k.name === name)) return false
    useStore.getState().toast(`"${owner}" already has a key named "${name}".`, "error")
    return true
  }
  return {
    update: (name: string, patch: Partial<FieldDef>) => {
      if (patch.name !== undefined && patch.name !== name && taken(patch.name)) return
      set(
        keys.map((k) => {
          if (k.name !== name) return k
          // `undefined` in a patch clears the rule, as in a model change.
          const merged: FieldDef = { ...k, ...patch }
          if (merged.type !== "object") delete merged.properties
          if (!merged.properties) delete merged.additionalProperties
          if (merged.type !== "array") delete merged.items
          // "Required" in the table sets both rules: the key is there and it is not null.
          if ("required" in patch) delete merged.nullable
          return Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== undefined && v !== "")) as unknown as FieldDef
        }),
      )
    },
    add: (name: string) => void (!taken(name) && set([...keys, { name, type: "string" }])),
    remove: (name: string) => set(keys.filter((k) => k.name !== name)),
  }
}

/**
 * One row per field, then a row to add one. In the field table, the keys of an object field are set in a dialog, from its Allowed
 * values cell. In the dialog (`tree`), they are rows below the field, and an object key has its keys below it in the same way.
 */
function FieldRows({ fields, isList, numbered, update, add, remove, addLabel, addPlaceholder, tree, depth = 0 }: FieldRowsProps) {
  const [editingKeys, setEditingKeys] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const indent = tree ? { paddingLeft: `${depth * 1.25}rem` } : undefined
  const toggle = (name: string, open?: boolean) =>
    setCollapsed((c) => {
      const next = new Set(c)
      if (open ?? c.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  const newRef = useRef<HTMLInputElement>(null)
  const editing = fields.find((f) => f.name === editingKeys && f.type === "object")

  const addField = (name: string) => {
    if (!name.trim()) return
    add(name.trim())
    setTimeout(() => newRef.current?.focus(), 0)
  }
  const changeType = (f: FieldDef, type: FieldType) => {
    if (type === f.type) return
    // Rules that do not fit the new type are dropped with it.
    const patch: Partial<FieldDef> = { type, format: undefined }
    if (type !== "string")
      Object.assign(patch, {
        pattern: undefined,
        minLength: undefined,
        maxLength: undefined,
      })
    if (type !== "number" && type !== "integer")
      Object.assign(patch, {
        minimum: undefined,
        maximum: undefined,
      })
    if (type === "object" || type === "array") patch.enum = undefined
    update(f.name, patch)
    // A new object field shows its keys at once: in the tree, or in the dialog (any object, or these keys).
    if (type === "object") tree ? toggle(f.name, true) : setEditingKeys(f.name)
  }
  const numeric = (f: FieldDef) => f.type === "number" || f.type === "integer"
  const ranged = (f: FieldDef) => f.type === "string" || numeric(f)
  const minOf = (f: FieldDef) => (f.type === "string" ? f.minLength : f.minimum)
  const maxOf = (f: FieldDef) => (f.type === "string" ? f.maxLength : f.maximum)
  const setBound = (f: FieldDef, which: "min" | "max", text: string) => {
    const key = f.type === "string" ? (which === "min" ? "minLength" : "maxLength") : which === "min" ? "minimum" : "maximum"
    update(f.name, { [key]: num(text) })
  }

  return (
    <>
      {fields.map((f, i) => {
        const isObject = f.type === "object"
        const open = tree && isObject && !collapsed.has(f.name)
        const keys = f.properties ?? []
        // In the tree, a change to a key is a change to the object that holds it.
        const ops = keyOps(f.name, keys, (next) => update(f.name, { properties: next.length ? next : undefined }))
        return (
          <div key={f.name}>
            <div role="row" data-field={f.name} className="group grid h-8 border-b border-border hover:bg-muted/40" style={{ gridTemplateColumns: COLS }}>
              <div className="flex items-center justify-end border-r border-border bg-muted px-2 font-mono text-xs text-muted-foreground">{numbered ? i + 1 : ""}</div>
              <div role="cell" className="flex items-center border-r border-border" style={indent}>
                {tree &&
                  (isObject ? (
                    <button
                      type="button"
                      className="flex size-5 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"
                      aria-label={`${open ? "Hide" : "Show"} keys of ${f.name}`}
                      aria-expanded={open}
                      onClick={() => toggle(f.name)}
                    >
                      {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                    </button>
                  ) : (
                    <span className="size-5 shrink-0" />
                  ))}
                <TextCell mono label={`Name of ${f.name}`} value={f.name} onCommit={(t) => t.trim() && update(f.name, { name: t.trim() })} />
              </div>
              <div role="cell" className="flex items-center border-r border-border px-1">
                <Select
                  aria-label={`Type of ${f.name}`}
                  className="h-6 w-full border-transparent bg-transparent text-xs hover:border-input"
                  value={f.type}
                  onChange={(e) => changeType(f, e.target.value as FieldType)}
                >
                  {FIELD_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </Select>
              </div>
              <div role="cell" className={cn("flex items-center border-r border-border px-1", !numeric(f) && "bg-surface/60")}>
                {numeric(f) && (
                  <Select
                    aria-label={`Format of ${f.name}`}
                    className="h-6 w-full border-transparent bg-transparent text-xs hover:border-input"
                    value={f.format ?? ""}
                    onChange={(e) => update(f.name, { format: (e.target.value || undefined) as FieldFormat | undefined })}
                  >
                    <option value="">none</option>
                    {FIELD_FORMATS.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </Select>
                )}
              </div>
              <div role="cell" className="flex items-center justify-center border-r border-border">
                {isList ? (
                  <span className="text-xs text-muted-foreground" title="List values may always be empty">
                    —
                  </span>
                ) : (
                  <input
                    type="checkbox"
                    className="size-3.5 accent-[var(--primary)]"
                    aria-label={`Required: ${f.name}`}
                    checked={!!f.required}
                    onChange={(e) =>
                      update(f.name, {
                        required: e.target.checked || undefined,
                      })
                    }
                  />
                )}
              </div>
              <div role="cell" className="border-r border-border">
                {f.type === "object" ? (
                  <button
                    type="button"
                    aria-label={`Keys of ${f.name}`}
                    title="Choose the keys of this object"
                    className="flex h-full w-full items-center gap-1.5 px-2.5 text-left font-mono text-xs hover:bg-muted focus:shadow-[inset_0_0_0_2px_var(--ring)] focus:outline-none"
                    onClick={() => (tree ? toggle(f.name) : setEditingKeys(f.name))}
                  >
                    <Braces className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className={cn("truncate", !f.properties?.length && "text-muted-foreground")}>{keysText(f)}</span>
                  </button>
                ) : f.type === "array" ? (
                  <Select
                    aria-label={`Items of ${f.name}`}
                    title="Choose what this array holds"
                    className="h-full w-full border-transparent bg-transparent text-xs hover:border-input"
                    value={f.items?.type ?? ""}
                    onChange={(e) => update(f.name, { items: e.target.value ? arrayItems(e.target.value as FieldType) : undefined })}
                  >
                    <option value="">Array of any type</option>
                    {FIELD_TYPES.map((t) => (
                      <option key={t} value={t}>{`Array of ${t}`}</option>
                    ))}
                  </Select>
                ) : (
                  <TextCell mono label={`Allowed values of ${f.name}`} placeholder="any" value={f.enum?.join(", ") ?? ""} onCommit={(t) => update(f.name, { enum: list(t) })} />
                )}
              </div>
              <div role="cell" className="border-r border-border">
                <TextCell
                  mono
                  label={`Pattern of ${f.name}`}
                  disabled={f.type !== "string"}
                  placeholder={f.type === "string" ? "regex" : ""}
                  value={f.pattern ?? ""}
                  onCommit={(t) => update(f.name, { pattern: t || undefined })}
                />
              </div>
              <div role="cell" className="border-r border-border">
                <TextCell
                  label={`${f.type === "string" ? "Min length" : "Minimum"} of ${f.name}`}
                  disabled={!ranged(f)}
                  placeholder={f.type === "string" ? "min len" : numeric(f) ? "min" : ""}
                  value={minOf(f)?.toString() ?? ""}
                  onCommit={(t) => setBound(f, "min", t)}
                />
              </div>
              <div role="cell" className="border-r border-border">
                <TextCell
                  label={`${f.type === "string" ? "Max length" : "Maximum"} of ${f.name}`}
                  disabled={!ranged(f)}
                  placeholder={f.type === "string" ? "max len" : numeric(f) ? "max" : ""}
                  value={maxOf(f)?.toString() ?? ""}
                  onCommit={(t) => setBound(f, "max", t)}
                />
              </div>
              <div role="cell" className="border-r border-border">
                <TextCell label={`Description of ${f.name}`} value={f.description ?? ""} onCommit={(t) => update(f.name, { description: t || undefined })} />
              </div>
              <div role="cell" className="flex items-center justify-center">
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-6 opacity-0 hover:text-destructive group-focus-within:opacity-100 group-hover:opacity-100"
                  aria-label={`Delete field ${f.name}`}
                  title="Delete field"
                  onClick={() => remove(f.name)}
                >
                  <Trash2 />
                </Button>
              </div>
            </div>
            {open && (
              <FieldRows
                tree
                depth={depth + 1}
                fields={keys}
                {...ops}
                addLabel={`New key of ${f.name}`}
                addPlaceholder={keys.length ? `Add a key to ${f.name}` : `Any object. Add a key to define the keys of ${f.name}`}
              />
            )}
          </div>
        )
      })}
      <div role="row" className="grid h-8 border-b border-border" style={{ gridTemplateColumns: COLS }}>
        <div className="flex items-center justify-center border-r border-border bg-muted text-muted-foreground">
          <Plus className="size-3.5" />
        </div>
        <div className="col-span-10" style={tree ? { paddingLeft: `${depth * 1.25 + 1.25}rem` } : undefined}>
          <TextCell clearOnCommit inputRef={newRef} mono label={addLabel} placeholder={addPlaceholder} value="" onCommit={addField} />
        </div>
      </div>
      {!tree && editing && <ObjectKeysDialog field={editing} onSave={(keys) => update(editing.name, { properties: keys })} onClose={() => setEditingKeys(null)} />}
    </>
  )
}

/**
 * Sets the keys of an object field: any object, or only the keys listed, each with the same rules as a field. The changes are a
 * draft until Save. A key that is an object has its own keys, as rows below it.
 */
function ObjectKeysDialog({ field, onSave, onClose }: { field: FieldDef; onSave: (keys: FieldDef[] | undefined) => void; onClose: () => void }) {
  const [defined, setDefined] = useState(!!field.properties?.length)
  const [keys, setKeys] = useState<FieldDef[]>(field.properties ?? [])
  // One radio group per dialog, so that two open dialogs do not share one.
  const group = useId()
  const ops = keyOps(field.name, keys, setKeys)
  const save = () => {
    onSave(defined && keys.length ? keys : undefined)
    onClose()
  }
  const choice = (value: boolean, title: string, detail: string) => (
    <label className={cn("flex flex-1 cursor-pointer items-start gap-2.5 rounded-md border p-3", defined === value ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40")}>
      <input type="radio" name={group} className="mt-0.5 accent-[var(--primary)]" checked={defined === value} onChange={() => setDefined(value)} />
      <span className="flex flex-col gap-0.5">
        <span className="text-sm font-medium text-foreground">{title}</span>
        <span className="text-xs text-muted-foreground">{detail}</span>
      </span>
    </label>
  )

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="top-[10%] max-w-[min(72rem,calc(100vw-2rem))]">
        <div className="flex max-h-[80vh] flex-col gap-3 p-5">
          <DialogTitle className="text-sm font-semibold">
            Keys of <span className="font-mono">{field.name}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">Choose what a value of this object field can contain.</DialogDescription>
          <div role="radiogroup" aria-label="Object schema" className="flex gap-2">
            {choice(false, "Any object", "No schema: a value can have any keys and any values.")}
            {choice(true, "Define its keys", field.additionalProperties ? "The keys below are checked against their rules. The schema also allows other keys." : "A value can only have the keys below, and each value is checked against its rules.")}
          </div>
          {defined && (
            <div className="min-h-0 flex-1 overflow-auto rounded-md border border-border" role="table" aria-label={`Keys of ${field.name}`}>
              <div className="min-w-[67rem]">
                <div role="row" className="sticky top-0 z-10 grid border-b border-border bg-muted text-xs font-semibold text-muted-foreground" style={{ gridTemplateColumns: COLS }}>
                  {HEAD.map((h, i) => (
                    <div key={i} role="columnheader" className="border-r border-border px-2.5 py-1.5 last:border-r-0">
                      {h === "Name" ? "Key" : h}
                    </div>
                  ))}
                </div>
                <FieldRows tree fields={keys} {...ops} addLabel={`New key of ${field.name}`} addPlaceholder="Add a key: type a name and press Enter" />
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="default" onClick={save}>
              Save
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/**
 * The fields of one block as a table, one row per field, edited in place, like the columns view of a database tool. Every change is
 * a model change: it is carried through to the bound data files, after a preview when it would touch values.
 */
export function SchemaTable({ sheet, block }: { sheet: string; block: BlockDef }) {
  const edit = useModeler((s) => s.edit)
  const fields: FieldDef[] = block.kind === "table" ? block.columns : block.items
  const isList = block.kind === "list"
  const report = (error: string | null) => error && useStore.getState().toast(error, "error")

  return (
    <div className="min-h-0 flex-1 overflow-auto" role="table" aria-label={`Fields of ${block.name}`}>
      <div className="min-w-[67rem]">
        <div role="row" className="sticky top-0 z-10 grid border-b border-border bg-muted text-xs font-semibold text-muted-foreground" style={{ gridTemplateColumns: COLS }}>
          {HEAD.map((h, i) => (
            <div key={i} role="columnheader" className="border-r border-border px-2.5 py-1.5 last:border-r-0">
              {h === "Required" && isList ? "Nullable" : h}
            </div>
          ))}
        </div>
        <FieldRows
          fields={fields}
          isList={isList}
          numbered
          update={(field, patch) => report(edit({ t: "updateField", sheet, block: block.name, field, patch }))}
          add={(name) => report(edit({ t: "addField", sheet, block: block.name, field: { name, type: "string" } }))}
          remove={(field) => report(edit({ t: "removeField", sheet, block: block.name, field }))}
          addLabel="New field name"
          addPlaceholder="Add a field: type a name and press Enter"
        />
        {fields.length === 0 && <p className="px-4 py-6 text-center text-muted-foreground">{block.kind === "table" ? "This table has no columns yet." : "This list has no keys yet."} Type a field name above to add one.</p>}
      </div>
    </div>
  )
}
