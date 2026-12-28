import { useState } from "react"
import { Kbd, useDialogOpen } from "#components/ui"
import { cn, formatKeys } from "#lib/utils"
import { reducedMotion, useTicker } from "./use-ticker"

/** Ticks per scene (700 ms each): the scene builds up over the first few, then holds for a moment before the next one starts. */
const SCENE_TICKS = 9
const TICK_MS = 700

const Chip = ({ children, tone }: { children: React.ReactNode; tone?: "green" }) => (
  <span className={cn("rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] text-muted-foreground", tone === "green" && "border-[#4caf50]/40 text-[#3d9a41] dark:text-[#5cc261]")}>{children}</span>
)

/** Fades and lifts its children in once `when` is true. */
const Reveal = ({ when, children, className }: { when: boolean; children: React.ReactNode; className?: string }) => (
  <div className={cn("transition-all duration-500", when ? "translate-y-0 opacity-100" : "translate-y-1.5 opacity-0", className)}>{children}</div>
)

/** The first `n` characters, then a caret. */
const typed = (text: string, n: number) => text.slice(0, Math.max(0, n))

interface SceneProps {
  /** Steps taken in this scene so far. */
  t: number
}

const COLS = ["description", "quantity", "note"]
const ROWS = [
  ["Design review", "2", ""],
  ["Build", "14", "phase 1"],
  ["Handover", "abc", ""],
]

function Tree({ t }: SceneProps) {
  const fields: [string, string, boolean][] = [
    ["description", "string", true],
    ["quantity", "integer", true],
    ["note", "string", false],
  ]
  return (
    <div className="space-y-1.5 p-5 text-[13px]">
      <div className="font-medium">invoice.schema.json</div>
      <Reveal when={t >= 0} className="ml-3 font-medium">▾ Invoice</Reveal>
      <Reveal when={t >= 1} className="ml-6 flex items-center gap-2">▾ items <Chip>table</Chip></Reveal>
      {fields.map(([n, ty, req], i) => (
        <Reveal key={n} when={t >= 2 + i} className="ml-10 flex items-center gap-2">
          <span className={t === 2 + i ? "text-[#3d9a41] dark:text-[#5cc261]" : ""}>{n}</span> <Chip>{ty}</Chip> {req && <Chip tone="green">Required</Chip>}
        </Reveal>
      ))}
      <Reveal when={t >= 5} className="ml-6 flex items-center gap-2">▸ totals <Chip>list</Chip></Reveal>
      <Reveal when={t >= 6} className="mt-3 rounded-md border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">Saved as invoice.schema.json. Plain JSON, no lock-in.</Reveal>
    </div>
  )
}

function Grid({ t, problems }: SceneProps & { problems?: boolean }) {
  // Cells fill left to right, top to bottom, one per step (the rows scene), or all at once (the problems scene).
  const order = [0, 1, 3, 4, 5, 6]
  const filled = (idx: number) => problems || (order.indexOf(idx) !== -1 && order.indexOf(idx) < t)
  const badTyped = problems ? t - 1 : 99
  return (
    <div className="p-5">
      <div className="grid grid-cols-[2rem_1.5fr_1fr_1fr] text-xs">
        <div className="border border-border bg-muted" />
        {COLS.map((c) => (
          <div key={c} className="border border-border bg-muted px-2.5 py-1.5 font-medium text-muted-foreground">{c}</div>
        ))}
        {ROWS.map((row, r) => (
          <div key={r} className="contents">
            <div className="border border-border bg-muted text-center leading-8 text-muted-foreground">{r + 1}</div>
            {row.map((v, c) => {
              const idx = r * 3 + c
              const isBad = problems && r === 2 && c === 1
              const shown = isBad ? typed(v, badTyped) : filled(idx) ? v : ""
              const active = !problems && order[Math.min(t, order.length) - 1] === idx
              return (
                <div key={c} className={cn("h-8 border border-border px-2.5 leading-8 transition-colors", active && "outline-2 -outline-offset-2 outline-[#4caf50]", isBad && badTyped >= 3 && "text-destructive")}>
                  {shown}
                  {(active || (isBad && badTyped >= 0 && badTyped < 3)) && <span className="ml-px inline-block h-3.5 w-px translate-y-0.5 animate-pulse bg-[#4caf50]" />}
                </div>
              )
            })}
          </div>
        ))}
      </div>
      {problems && (
        <Reveal when={t >= 5} className="mt-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          ● Invoice / items / row 3: quantity must be an integer <span className="opacity-70">(F8 for next)</span>
        </Reveal>
      )}
    </div>
  )
}

function Palette({ t }: SceneProps) {
  const query = typed("insert row", (t - 1) * 2)
  const results: [string, string][] = [
    ["Insert row below", "$mod+Enter"],
    ["Insert row above", "$mod+Shift+Enter"],
    ["Go to file or block…", "$mod+p"],
  ]
  const filtered = query.length >= 6 ? results.slice(0, 2) : results
  return (
    <div className="relative h-full">
      <div className="opacity-40"><Grid t={9} /></div>
      <Reveal when={t >= 0} className="absolute inset-x-8 top-6 rounded-xl border border-border bg-background p-2 shadow-2xl">
        <div className="rounded-md border border-border px-3 py-2 text-[13px]">
          {query || <span className="text-muted-foreground">Type a command…</span>}
          <span className="ml-px inline-block h-3.5 w-px translate-y-0.5 animate-pulse bg-[#4caf50]" />
        </div>
        <div className="mt-1.5 space-y-0.5 text-[13px]">
          {filtered.map(([label, keys], i) => (
            <Reveal key={label} when={t >= 3} className={cn("flex items-center justify-between rounded-md px-3 py-1.5", i === 0 && t >= 6 && "bg-muted")}>
              {label}
              <Kbd>{formatKeys(keys)}</Kbd>
            </Reveal>
          ))}
        </div>
      </Reveal>
    </div>
  )
}

interface Scene {
  id: string
  step: string
  file: string
  View: (p: SceneProps) => React.ReactNode
}

const SCENES: Scene[] = [
  { id: "schema", step: "Design Schema", file: "invoice.schema.json", View: Tree },
  { id: "rows", step: "Read/Write workbook", file: "invoice.data.json", View: (p) => <Grid {...p} /> },
  { id: "problems", step: "Verify Schema", file: "invoice.data.json", View: (p) => <Grid {...p} problems /> },
  { id: "palette", step: "Shortcuts for everything", file: "invoice.data.json", View: Palette },
]

/** The product, playing itself: four short scenes in a window. Hovering or an open dialog pauses it, the chips below jump to a scene. */
export function Stage() {
  const [hovered, setHovered] = useState(false)
  // a dialog's overlay takes the hover away, and a demo that moves behind a dialog looks like flicker
  const dialogOpen = useDialogOpen()
  const [tick] = useTicker(!hovered && !dialogOpen, TICK_MS)
  const [offset, setOffset] = useState(0)
  const abs = tick + offset
  const scene = Math.floor(abs / SCENE_TICKS) % SCENES.length
  // With reduced motion the scene is shown complete and only the chips change it.
  const t = reducedMotion() ? SCENE_TICKS : abs % SCENE_TICKS
  const jump = (i: number) => {
    setOffset(i * SCENE_TICKS - tick)
  }
  const s = SCENES[scene]
  return (
    <div className={cn("flex flex-col items-center gap-5", dialogOpen && "[&_*]:![animation-play-state:paused]")} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <div className="w-full overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_40px_120px_-30px_rgba(0,0,0,.6)] ring-1 ring-[#4caf50]/10 [transform:perspective(1600px)_rotateY(-5deg)_rotateX(2deg)]">
        <div className="flex h-9 items-center gap-1.5 border-b border-border px-3">
          <i className="size-2.5 rounded-full bg-border" />
          <i className="size-2.5 rounded-full bg-border" />
          <i className="size-2.5 rounded-full bg-border" />
          <span className="ml-3 font-mono text-[11px] text-muted-foreground">{s.file}</span>
        </div>
        <div key={s.id} className="h-[22rem]">
          <s.View t={t} />
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-2" role="tablist" aria-label="Product tour">
        {SCENES.map((x, i) => (
          <button
            key={x.id}
            role="tab"
            aria-selected={i === scene}
            onClick={() => jump(i)}
            className={cn("rounded-full border border-border px-3 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground", i === scene && "border-[#4caf50]/50 bg-[#4caf50]/10 text-foreground")}
          >
            <span className="mr-1.5 text-[#3d9a41] dark:text-[#5cc261]">{i + 1}</span>
            {x.step}
          </button>
        ))}
      </div>
    </div>
  )
}

export const SCENE_COUNT = SCENES.length
