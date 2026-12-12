import { useEffect, useState } from "react"
import { Input } from "#components/ui"
import { cn } from "#lib/utils"

interface Props {
  value: string
  onCommit: (v: string) => void
  placeholder?: string
  className?: string
  id?: string
  mono?: boolean
  "aria-label"?: string
}

/** Text input that keeps local state and commits on Enter or blur (one undo step per edit). */
export function CommitInput({ value, onCommit, placeholder, className, id, mono, ...rest }: Props) {
  const [local, setLocal] = useState(value)
  useEffect(() => setLocal(value), [value])
  const commit = () => {
    if (local !== value) onCommit(local)
  }
  return (
    <Input
      id={id}
      aria-label={rest["aria-label"]}
      value={local}
      placeholder={placeholder}
      className={cn(mono && "font-mono text-xs", className)}
      onChange={(e) => setLocal(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          commit()
          ;(e.currentTarget as HTMLInputElement).blur()
          e.stopPropagation()
        } else if (e.key === "Escape") {
          setLocal(value)
          ;(e.currentTarget as HTMLInputElement).blur()
          e.stopPropagation()
        }
      }}
    />
  )
}

export function NumberInput({ value, onCommit, ...rest }: Omit<Props, "value" | "onCommit"> & { value: number | undefined; onCommit: (v: number | undefined) => void }) {
  return (
    <CommitInput
      {...rest}
      mono
      value={value === undefined ? "" : String(value)}
      onCommit={(t) => {
        const n = Number(t)
        onCommit(t.trim() === "" || !Number.isFinite(n) ? undefined : n)
      }}
    />
  )
}
