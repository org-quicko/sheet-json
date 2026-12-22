import { useEffect, useRef, useState } from "react"
import { ChevronDown, ChevronRight, Plus, Trash2 } from "lucide-react"
import { FIELD_TYPES, type BlockDef, type FieldDef, type FieldType } from "@sheet-tools/core"
import { useModeler } from "#stores/modeler"
import { useStore } from "#stores/workspace"
import { cn } from "#lib/utils"
import { Button, Select } from "#components/ui"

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

const COLS = "2.5rem minmax(9rem,1.2fr) 7rem 5.5rem minmax(8rem,1fr) minmax(8rem,1fr) 6rem 6rem minmax(10rem,1.4fr) 2.5rem"
const HEAD = ["#", "Name", "Type", "Required", "Allowed values", "Pattern", "Min", "Max", "Description", ""]

interface FieldRowsProps {
  fields: FieldDef[]
  /** List keys may always be empty, so they have no Required box. Properties of an object have one. */
  isList?: boolean
  /** How deep these fields are inside object fields: 0 for the fields of the block. */
  depth: number
  update: (field: string, patch: Partial<FieldDef>) => void
  add: (name: string) => void
  remove: (field: string) => void
  /** Text for the "add" row. */
  addLabel: string
  addPlaceholder: string
}

/** Rows for a list of fields. An object field shows its properties below it, as rows of the same kind, indented. */
function FieldRows({ fields, isList, depth, update, add, remove, addLabel, addPlaceholder }: FieldRowsProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const newRef = useRef<HTMLInputElement>(null)
  const indent = { paddingLeft: `${depth * 1.25}rem` }

  const addField = (name: string) => {
    if (!name.trim()) return
    add(name.trim())
    setTimeout(() => newRef.current?.focus(), 0)
  }
  const changeType = (f: FieldDef, type: FieldType) => {
    if (type === f.type) return
    // Rules that do not fit the new type are dropped with it.
    const patch: Partial<FieldDef> = { type }
    if (type !== "string") Object.assign(patch, { pattern: undefined, minLength: undefined, maxLength: undefined })
    if (type !== "number" && type !== "integer") Object.assign(patch, { minimum: undefined, maximum: undefined, format: undefined })
    update(f.name, patch)
  }
  const toggle = (name: string) =>
    setCollapsed((c) => {
      const next = new Set(c)
      if (!next.delete(name)) next.add(name)
      return next
    })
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
        const open = isObject && !collapsed.has(f.name)
        const props = f.properties ?? []
        // A property change is a change of the object field that holds it.
        const setProps = (next: FieldDef[]) => update(f.name, { properties: next.length ? next : undefined })
        const updateProp = (name: string, patch: Partial<FieldDef>) => {
          const to = patch.name
          if (to !== undefined && to !== name && props.some((p) => p.name === to)) return useStore.getState().toast(`"${f.name}" already has a key named "${to}".`, "error")
          setProps(
            props.map((p) => {
              if (p.name !== name) return p
              const merged: FieldDef = { ...p, ...patch }
              if (merged.type !== "object") delete merged.properties
              return Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== undefined && v !== "")) as unknown as FieldDef
            }),
          )
        }
        const addProp = (name: string) => {
          if (props.some((p) => p.name === name)) return useStore.getState().toast(`"${f.name}" already has a key named "${name}".`, "error")
          setProps([...props, { name, type: "string" }])
        }
        return (
          <div key={f.name}>
            <div role="row" data-field={f.name} className="group grid h-8 border-b border-border hover:bg-muted/40" style={{ gridTemplateColumns: COLS }}>
              <div className="flex items-center justify-end border-r border-border bg-muted px-2 font-mono text-xs text-muted-foreground">{depth === 0 ? i + 1 : ""}</div>
              <div role="cell" className="flex items-center border-r border-border" style={indent}>
                {isObject && (
                  <button type="button" className="flex size-5 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground" aria-label={`${open ? "Hide" : "Show"} keys of ${f.name}`} aria-expanded={open} onClick={() => toggle(f.name)}>
                    {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                  </button>
                )}
                <TextCell mono label={`Name of ${f.name}`} value={f.name} onCommit={(t) => t.trim() && update(f.name, { name: t.trim() })} />
              </div>
              <div role="cell" className="flex items-center border-r border-border px-1">
                <Select aria-label={`Type of ${f.name}`} className="h-6 w-full border-transparent bg-transparent text-xs hover:border-input" value={f.type} onChange={(e) => changeType(f, e.target.value as FieldType)}>
                  {FIELD_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </Select>
              </div>
              <div role="cell" className="flex items-center justify-center border-r border-border">
                {isList ? (
                  <span className="text-xs text-muted-foreground" title="List values may always be empty">—</span>
                ) : (
                  <input type="checkbox" className="size-3.5 accent-[var(--primary)]" aria-label={`Required: ${f.name}`} checked={!!f.required} onChange={(e) => update(f.name, { required: e.target.checked || undefined })} />
                )}
              </div>
              <div role="cell" className="border-r border-border">
                <TextCell mono label={`Allowed values of ${f.name}`} disabled={isObject} placeholder={isObject ? "" : "any"} value={f.enum?.join(", ") ?? ""} onCommit={(t) => update(f.name, { enum: list(t) })} />
              </div>
              <div role="cell" className="border-r border-border">
                <TextCell mono label={`Pattern of ${f.name}`} disabled={f.type !== "string"} placeholder={f.type === "string" ? "regex" : ""} value={f.pattern ?? ""} onCommit={(t) => update(f.name, { pattern: t || undefined })} />
              </div>
              <div role="cell" className="border-r border-border">
                <TextCell label={`${f.type === "string" ? "Min length" : "Minimum"} of ${f.name}`} disabled={!ranged(f)} placeholder={f.type === "string" ? "min len" : numeric(f) ? "min" : ""} value={minOf(f)?.toString() ?? ""} onCommit={(t) => setBound(f, "min", t)} />
              </div>
              <div role="cell" className="border-r border-border">
                <TextCell label={`${f.type === "string" ? "Max length" : "Maximum"} of ${f.name}`} disabled={!ranged(f)} placeholder={f.type === "string" ? "max len" : numeric(f) ? "max" : ""} value={maxOf(f)?.toString() ?? ""} onCommit={(t) => setBound(f, "max", t)} />
              </div>
              <div role="cell" className="border-r border-border">
                <TextCell label={`Description of ${f.name}`} value={f.description ?? ""} onCommit={(t) => update(f.name, { description: t || undefined })} />
              </div>
              <div role="cell" className="flex items-center justify-center">
                <Button variant="ghost" size="icon" className="size-6 opacity-0 hover:text-destructive group-focus-within:opacity-100 group-hover:opacity-100" aria-label={`Delete field ${f.name}`} title="Delete field" onClick={() => remove(f.name)}>
                  <Trash2 />
                </Button>
              </div>
            </div>
            {open && (
              <FieldRows
                fields={props}
                depth={depth + 1}
                update={updateProp}
                add={addProp}
                remove={(name) => setProps(props.filter((p) => p.name !== name))}
                addLabel={`New key of ${f.name}`}
                addPlaceholder={props.length ? `Add a key to ${f.name}` : `Any object is allowed. Add a key to define the keys of ${f.name}`}
              />
            )}
          </div>
        )
      })}
      <div role="row" className="grid h-8 border-b border-border" style={{ gridTemplateColumns: COLS }}>
        <div className="flex items-center justify-center border-r border-border bg-muted text-muted-foreground">
          <Plus className="size-3.5" />
        </div>
        <div className="col-span-9" style={indent}>
          <TextCell clearOnCommit inputRef={newRef} mono label={addLabel} placeholder={addPlaceholder} value="" onCommit={addField} />
        </div>
      </div>
    </>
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
      <div className="min-w-[60rem]">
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
          depth={0}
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
