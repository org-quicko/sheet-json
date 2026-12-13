import { Kbd } from "#components/ui"
import { formatKeys } from "#lib/utils"

export interface Slide {
  id: string
  title: string
  text: string
  preview: React.ReactNode
}

const mono = "font-mono text-[11px] leading-5"

/** A slide's picture: a small, static mock of the real screen, so the carousel shows what the app looks like without screenshots to maintain. */
function Frame({ children }: { children: React.ReactNode }) {
  return <div className="h-full w-full overflow-hidden rounded-lg border border-border bg-background p-3 shadow-sm">{children}</div>
}

const Chip = ({ children }: { children: React.ReactNode }) => <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{children}</span>

const SchemaPreview = () => (
  <Frame>
    <div className="space-y-1 text-xs">
      <div className="font-medium">invoice.schema.json</div>
      <div className="ml-3 font-medium">Sheet: Invoice</div>
      <div className="ml-6 flex items-center gap-2">Table: items <Chip>3 columns</Chip></div>
      {[
        ["description", "string", true],
        ["quantity", "integer", true],
        ["note", "string", false],
      ].map(([n, t, req]) => (
        <div key={n as string} className="ml-10 flex items-center gap-2">
          <span>{n}</span>
          <Chip>{t as string}</Chip>
          {req && <Chip>Required</Chip>}
        </div>
      ))}
      <div className="ml-6 flex items-center gap-2">List: totals <Chip>2 items</Chip></div>
    </div>
  </Frame>
)

const GridPreview = () => {
  const cols = ["description", "quantity", "note"]
  const rows = [
    ["Design review", "2", ""],
    ["Build", "14", "phase 1"],
    ["Handover", "1", ""],
  ]
  return (
    <Frame>
      <div className="grid grid-cols-[1.5rem_repeat(3,1fr)] text-xs">
        <div className="border border-border bg-muted" />
        {cols.map((c) => (
          <div key={c} className="border border-border bg-muted px-2 py-1 font-medium">{c}</div>
        ))}
        {rows.map((r, i) => (
          <div key={i} className="contents">
            <div className="border border-border bg-muted text-center text-muted-foreground">{i + 1}</div>
            {r.map((v, j) => (
              <div key={j} className={`border border-border px-2 py-1 ${i === 1 && j === 1 ? "outline-2 outline-ring -outline-offset-2" : ""}`}>{v}</div>
            ))}
          </div>
        ))}
      </div>
    </Frame>
  )
}

const PalettePreview = () => (
  <Frame>
    <div className="space-y-1 text-xs">
      <div className="rounded border border-border px-2 py-1 text-muted-foreground">Type a command…</div>
      {[
        ["Insert row below", "$mod+Enter"],
        ["Go to file or block…", "$mod+p"],
        ["Toggle side bar", "$mod+b"],
        ["Next problem", "F8"],
      ].map(([l, k], i) => (
        <div key={l} className={`flex items-center justify-between rounded px-2 py-1 ${i === 0 ? "bg-muted" : ""}`}>
          {l}
          <Kbd>{formatKeys(k)}</Kbd>
        </div>
      ))}
    </div>
  </Frame>
)

const ProblemsPreview = () => (
  <Frame>
    <div className="space-y-1.5 text-xs">
      <div className="font-medium">Problems <Chip>2</Chip></div>
      <div className="flex gap-2 rounded bg-muted px-2 py-1"><span className="text-destructive">●</span> Invoice / items / row 3: quantity must be an integer</div>
      <div className="flex gap-2 rounded px-2 py-1"><span className="text-destructive">●</span> Invoice / items / row 5: description is required</div>
      <div className="px-2 text-muted-foreground">F8 jumps to the next one</div>
    </div>
  </Frame>
)

const FilesPreview = () => (
  <Frame>
    <pre className={`${mono} text-muted-foreground`}>{`invoice.schema.json   what a workbook looks like
invoice-001.data.json  the rows

{
  "Invoice": {
    "items": [
      { "description": "Build", "quantity": 14 }
    ]
  }
}`}</pre>
  </Frame>
)

const AiPreview = () => (
  <Frame>
    <div className="space-y-2 text-xs">
      <div className="flex flex-wrap gap-1.5">
        {["workbook_open", "workbook_add_rows", "schema_add_table", "workbook_validate", "file_save_as"].map((t) => (
          <span key={t} className={`rounded bg-muted px-1.5 py-0.5 ${mono}`}>{t}</span>
        ))}
        <Chip>+29 more</Chip>
      </div>
      <div className="text-muted-foreground">The desktop app runs a local MCP server. Nothing leaves your machine.</div>
    </div>
  </Frame>
)

export const SLIDES: Slide[] = [
  { id: "schemas", title: "Start with a schema", text: "Describe the sheets, tables and lists of a workbook once. Columns are optional unless you mark them Required.", preview: <SchemaPreview /> },
  { id: "workbooks", title: "Fill workbooks from it", text: "A grid that feels like a spreadsheet. You edit rows and the structure stays exactly as the schema says.", preview: <GridPreview /> },
  { id: "keyboard", title: "Keyboard first", text: `Everything is in the command palette (${formatKeys("$mod+k")}), and every shortcut can be rebound.`, preview: <PalettePreview /> },
  { id: "problems", title: "Problems as you type", text: "Values are checked against the schema live. Jump between problems without leaving the grid.", preview: <ProblemsPreview /> },
  { id: "files", title: "Plain JSON files", text: "Schemas are *.schema.json and workbooks are *.data.json. Open them anywhere, commit them, diff them.", preview: <FilesPreview /> },
  { id: "ai", title: "Ready for Claude", text: "34 local MCP tools let Claude read, edit and validate your workbooks, on the desktop app.", preview: <AiPreview /> },
]
