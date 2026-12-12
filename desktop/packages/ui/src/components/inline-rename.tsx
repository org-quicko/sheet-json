import { useEffect, useRef, useState } from "react"
import { cn } from "../lib/utils"

interface Props {
  value: string
  /** Returns a message when the name is not allowed (shown under the field, Enter is blocked). */
  validate?: (name: string) => string | null
  onCommit: (name: string) => void
  onCancel: () => void
  className?: string
  "aria-label": string
}

/** The text box that replaces a tree row's label while renaming, like the VS Code explorer. */
export function InlineRename({ value, validate, onCommit, onCancel, className, ...rest }: Props) {
  const [text, setText] = useState(value)
  const done = useRef(false)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])
  const name = text.trim()
  const error = name && name !== value ? (validate?.(name) ?? null) : null
  const finish = (commit: boolean) => {
    if (done.current) return
    if (commit && name && name !== value && !error) {
      done.current = true
      onCommit(name)
    } else {
      done.current = true
      onCancel()
    }
  }
  return (
    <span className={cn("relative block min-w-0 flex-1", className)}>
      <input
        ref={ref}
        aria-label={rest["aria-label"]}
        aria-invalid={!!error}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        onBlur={() => finish(!error)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === "Enter") {
            e.preventDefault()
            if (!error) finish(true)
          } else if (e.key === "Escape") {
            e.preventDefault()
            finish(false)
          }
        }}
        className={cn(
          "h-5 w-full rounded-sm border bg-background px-1 font-mono text-xs text-foreground outline-none",
          error ? "border-destructive" : "border-ring",
        )}
      />
      {error && <span className="absolute left-0 top-full z-10 mt-0.5 rounded-sm border border-destructive bg-background px-1.5 py-0.5 text-[11px] text-destructive shadow">{error}</span>}
    </span>
  )
}
