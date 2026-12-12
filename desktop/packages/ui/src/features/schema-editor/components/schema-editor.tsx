import { ResizeHandle, usePanelWidth } from "#components/resizable"
import { useMemo } from "react"
import { FilePlus2 } from "lucide-react"
import { ArrowDown, ArrowUp, Copy, Plus, Trash2, X } from "lucide-react"
import { workbookToJsonSchema, workbookToJsonSchemaText, FIELD_TYPES, type BlockDef, type FieldDef, type FieldType } from "@sheet-tools/core"
import { useStore, type Doc } from "#stores/workspace"
import { addField, deleteField, duplicateField, moveField } from "../actions"
import { cn, formatKeys } from "#lib/utils"
import { Badge, Button, Kbd, Select, Switch } from "#components/ui"
import { CommitInput, NumberInput } from "#components/commit-input"
import { SchemaOutline } from "./schema-outline"


function fieldsOf(b: BlockDef): FieldDef[] {
  return b.kind === "table" ? b.columns : b.items
}

function constraintSummary(f: FieldDef): string {
  const parts: string[] = []
  if (f.format) parts.push(f.format)
  if (f.pattern) parts.push(`pattern ${f.pattern}`)
  if (f.enum?.length) parts.push(`enum ${f.enum.join(", ")}`)
  if (f.minimum !== undefined) parts.push(`min ${f.minimum}`)
  if (f.maximum !== undefined) parts.push(`max ${f.maximum}`)
  if (f.minLength !== undefined) parts.push(`minLength ${f.minLength}`)
  if (f.maxLength !== undefined) parts.push(`maxLength ${f.maxLength}`)
  return parts.join(" · ")
}

function highlight(json: string) {
  const out: React.ReactNode[] = []
  const re = /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?|true|false|null)/g
  let last = 0
  let m: RegExpExecArray | null
  let i = 0
  while ((m = re.exec(json))) {
    if (m.index > last) out.push(json.slice(last, m.index))
    if (m[1] && m[2]) out.push(<span key={i++} className="text-ring">{m[1]}</span>, m[2])
    else if (m[1]) out.push(<span key={i++} className="text-success">{m[1]}</span>)
    else out.push(<span key={i++} className="text-muted-foreground">{m[3]}</span>)
    last = m.index + m[0].length
  }
  out.push(json.slice(last))
  return out
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-[11px] font-medium text-muted-foreground">
      {label}
      {children}
    </label>
  )
}

export function SchemaEditor({ doc }: { doc: Doc }) {
  const def = doc.def!
  const mutate = useStore((s) => s.mutateSchema)
  const setSel = useStore((s) => s.setSel)
  const toast = useStore((s) => s.toast)
  const sheetIdx = Math.min(doc.sel.sheet, def.sheets.length - 1)
  const sheet = def.sheets[sheetIdx]
  const blockIdx = Math.min(doc.sel.block, (sheet?.blocks.length ?? 1) - 1)
  const block = sheet?.blocks[blockIdx]
  const fields = block ? fieldsOf(block) : []
  const fieldIdx = Math.min(doc.sel.field, fields.length - 1)
  const field = fields[fieldIdx]

  const update = (fn: (f: FieldDef) => void, idx = fieldIdx) =>
    mutate(doc.file, (d) => {
      const b = d.sheets[sheetIdx]?.blocks[blockIdx]
      const f = b && fieldsOf(b)[idx]
      if (f) fn(f)
    })

  const preview = useMemo(() => {
    const full = workbookToJsonSchema(def) as any
    const frag = full.properties.sheets.items.oneOf[sheetIdx]?.properties.blocks.items.oneOf[blockIdx]
    return frag ? JSON.stringify(frag, null, 2) : ""
  }, [def, sheetIdx, blockIdx])

  const onListKey = (e: React.KeyboardEvent) => {
    const el = e.target as HTMLElement
    if (el.tagName === "INPUT" || el.tagName === "SELECT") return
    if (e.altKey || e.metaKey || e.ctrlKey) return
    if (e.key === "ArrowDown") (e.preventDefault(), setSel(doc.file, { field: Math.min(fields.length - 1, fieldIdx + 1) }))
    else if (e.key === "ArrowUp") (e.preventDefault(), setSel(doc.file, { field: Math.max(0, fieldIdx - 1) }))
    else if (e.key === "Delete" || e.key === "Backspace") (e.preventDefault(), deleteField(doc.file))
    else if (e.key === "F2" || e.key === "Enter") (e.preventDefault(), setDetails(true), requestAnimationFrame(() => document.getElementById("field-name")?.focus()))
  }
  const detailsPanel = usePanelWidth("details", 380, 280, 640)
  const newDataFromSchema = useStore((s) => s.newDataFromSchema)
  const detailsOpen = useStore((s) => s.details)
  const setDetails = useStore((s) => s.setDetails)

  return (
    <div className="flex min-h-0 flex-1">
      <SchemaOutline doc={doc} />

      {/* Fields */}
      <section className="flex min-w-0 flex-1 flex-col" onKeyDown={onListKey}>
        {block && sheet ? (
          <>
            <div className="flex h-8 items-center gap-2 border-b border-border px-3">
              <span className="truncate text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                {block.kind === "table" ? "Columns" : "Keys"} · {sheet.name} › {block.name}
              </span>
              <Badge>{block.kind}</Badge>
              <div className="flex-1" />
              <Button size="sm" variant="ghost" onClick={() => newDataFromSchema(doc.file)} title="Create an empty data file shaped by this schema">
                <FilePlus2 /> New data file from schema
              </Button>
            </div>
            <div className="grid grid-cols-[1.4fr_.8fr_.5fr_2fr_auto] gap-3 border-b border-border bg-surface px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <span>{block.kind === "table" ? "Column" : "Key"}</span>
              <span>Type</span>
              <span>Required</span>
              <span>Constraints</span>
              <span className="w-28" />
            </div>
            <div className="flex-1 overflow-auto" role="listbox" aria-label="Fields">
              {fields.map((f, i) => (
                <div
                  key={i}
                  role="option"
                  aria-selected={i === fieldIdx}
                  tabIndex={i === fieldIdx ? 0 : -1}
                  onClick={() => (setSel(doc.file, { field: i }), setDetails(true))}
                  onFocus={() => i !== fieldIdx && setSel(doc.file, { field: i })}
                  className={cn("group/row grid cursor-default grid-cols-[1.4fr_.8fr_.5fr_2fr_auto] items-center gap-3 border-b border-border px-3 py-1.5", i === fieldIdx && "bg-accent shadow-[inset_2px_0_0_var(--ring)]")}
                >
                  <CommitInput mono value={f.name} onCommit={(v) => update((x) => void (x.name = v.trim()), i)} aria-label={`Field ${i + 1} name`} />
                  <Select value={f.type} onChange={(e) => update((x) => void (x.type = e.target.value as FieldType), i)} aria-label={`Field ${i + 1} type`}>
                    {FIELD_TYPES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </Select>
                  <Switch checked={!!f.required} label={`Field ${i + 1} required`} onChange={(v) => update((x) => void (x.required = v || undefined), i)} />
                  <span className="truncate text-muted-foreground">{constraintSummary(f)}</span>
                  <span
                    className={cn(
                      "flex w-28 justify-end gap-0.5 transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100",
                      i === fieldIdx ? "opacity-100" : "opacity-0",
                    )}
                  >
                    <Button size="icon" variant="ghost" aria-label="Move up" title={`Move up (${formatKeys("Alt+ArrowUp")})`} className="size-6" disabled={i === 0} onClick={() => (setSel(doc.file, { field: i }), moveField(doc.file, -1))}>
                      <ArrowUp />
                    </Button>
                    <Button size="icon" variant="ghost" aria-label="Move down" title={`Move down (${formatKeys("Alt+ArrowDown")})`} className="size-6" disabled={i === fields.length - 1} onClick={() => (setSel(doc.file, { field: i }), moveField(doc.file, 1))}>
                      <ArrowDown />
                    </Button>
                    <Button size="icon" variant="ghost" aria-label="Duplicate field" title={`Duplicate (${formatKeys("$mod+d")})`} className="size-6" onClick={() => (setSel(doc.file, { field: i }), duplicateField(doc.file))}>
                      <Copy />
                    </Button>
                    <Button size="icon" variant="ghost" aria-label="Delete field" title="Delete (Del)" className="size-6 hover:text-destructive" onClick={() => (setSel(doc.file, { field: i }), deleteField(doc.file))}>
                      <Trash2 />
                    </Button>
                  </span>
                </div>
              ))}
              {fields.length === 0 && <div className="px-6 pb-2 pt-6 text-center text-muted-foreground">No {block.kind === "table" ? "columns" : "keys"} yet.</div>}
              <div className="p-3">
                <Button variant="outline" className="h-8 w-full border-dashed" onClick={() => addField(doc.file)}>
                  <Plus /> Add {block.kind === "table" ? "column" : "key"} <Kbd>{formatKeys("Alt+n")}</Kbd>
                </Button>
              </div>
              <p className="px-3 pb-3 text-muted-foreground">
                <Kbd>↑</Kbd> <Kbd>↓</Kbd> select · <Kbd>F2</Kbd> edit details · <Kbd>Del</Kbd> remove · <Kbd>{formatKeys("Alt+ArrowUp")}</Kbd> move
              </p>
            </div>
          </>
        ) : (
          <div className="p-8 text-center text-muted-foreground">This sheet has no blocks. Use the icons at the top of the outline to add a table or list.</div>
        )}
      </section>

      {/* Detail + preview */}
      {detailsOpen && (
      <aside className="relative flex shrink-0 flex-col border-l border-border" style={{ width: detailsPanel.width }} aria-label="Field details">
        <ResizeHandle panel={detailsPanel} edge="left" label="Resize field details" />
        <div className="flex items-center justify-between border-b border-border py-1.5 pl-3 pr-1.5 font-semibold">
          Field details
          <Button variant="ghost" size="icon" className="size-6" aria-label="Close field details" title={`Close (${formatKeys("$mod+Alt+b")})`} onClick={() => setDetails(false)}>
            <X />
          </Button>
        </div>
        {field ? (
          <div className="grid grid-cols-2 gap-3 border-b border-border p-3">
            <Field label="Name">
              <CommitInput id="field-name" mono value={field.name} onCommit={(v) => update((x) => void (x.name = v.trim()))} />
            </Field>
            <Field label="Type">
              <Select value={field.type} onChange={(e) => update((x) => void (x.type = e.target.value as FieldType))}>
                {FIELD_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </Field>
            <Field label="Format">
              <Select value={field.format ?? ""} onChange={(e) => update((x) => void (x.format = (e.target.value || undefined) as FieldDef["format"]))}>
                <option value="">none</option>
                <option>Long</option>
                <option>BigDecimal</option>
              </Select>
            </Field>
            <Field label="Required">
              <div className="flex h-7 items-center">
                <Switch checked={!!field.required} label="Required" onChange={(v) => update((x) => void (x.required = v || undefined))} />
              </div>
            </Field>
            <div className="col-span-2">
              <Field label="Description">
                <CommitInput value={field.description ?? ""} onCommit={(v) => update((x) => void (x.description = v || undefined))} />
              </Field>
            </div>
            {field.type === "string" && (
              <>
                <div className="col-span-2">
                  <Field label="Pattern (regex)">
                    <CommitInput mono value={field.pattern ?? ""} onCommit={(v) => update((x) => void (x.pattern = v || undefined))} />
                  </Field>
                </div>
                <Field label="Min length">
                  <NumberInput value={field.minLength} onCommit={(v) => update((x) => void (x.minLength = v))} />
                </Field>
                <Field label="Max length">
                  <NumberInput value={field.maxLength} onCommit={(v) => update((x) => void (x.maxLength = v))} />
                </Field>
              </>
            )}
            {(field.type === "number" || field.type === "integer") && (
              <>
                <Field label="Minimum">
                  <NumberInput value={field.minimum} onCommit={(v) => update((x) => void (x.minimum = v))} />
                </Field>
                <Field label="Maximum">
                  <NumberInput value={field.maximum} onCommit={(v) => update((x) => void (x.maximum = v))} />
                </Field>
              </>
            )}
            <div className="col-span-2">
              <Field label="Allowed values (comma separated)">
                <CommitInput
                  mono
                  value={field.enum?.join(", ") ?? ""}
                  onCommit={(v) => update((x) => void (x.enum = v.split(",").map((s) => s.trim()).filter(Boolean).length ? v.split(",").map((s) => s.trim()).filter(Boolean) : undefined))}
                />
              </Field>
            </div>
            <div className="col-span-2">
              <Field label="Examples (comma separated)">
                <CommitInput
                  mono
                  value={field.examples?.join(", ") ?? ""}
                  onCommit={(v) => update((x) => void (x.examples = v.split(",").map((s) => s.trim()).filter(Boolean).length ? v.split(",").map((s) => s.trim()).filter(Boolean) : undefined))}
                />
              </Field>
            </div>
          </div>
        ) : (
          <div className="border-b border-border p-4 text-muted-foreground">Select a field to edit its constraints.</div>
        )}
        <div className="flex items-center border-b border-border px-3 py-2 font-semibold">
          JSON Schema preview
          <span className="flex-1" />
          <Button
            size="sm"
            onClick={async () => {
              await navigator.clipboard?.writeText(workbookToJsonSchemaText(def))
              toast("Schema copied")
            }}
          >
            <Copy /> Copy
          </Button>
        </div>
        <pre className="m-0 flex-1 overflow-auto p-3 font-mono text-xs leading-relaxed">{highlight(preview)}</pre>
      </aside>
      )}
    </div>
  )
}
