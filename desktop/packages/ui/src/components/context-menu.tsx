import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { cn, formatKeys } from "../lib/utils"

export type MenuItem =
  | "separator"
  | { label: string; icon?: React.ReactNode; keys?: string; danger?: boolean; disabled?: boolean; run: () => void }

export interface MenuState {
  x: number
  y: number
  items: MenuItem[]
}

/** Right-click menu state for a component: `open(e, items)` from onContextMenu, `menu` to render. */
export function useContextMenu() {
  const [menu, setMenu] = useState<MenuState | null>(null)
  return {
    menu,
    open: (e: React.MouseEvent, items: MenuItem[]) => {
      e.preventDefault()
      e.stopPropagation()
      setMenu({ x: e.clientX, y: e.clientY, items })
    },
    close: () => setMenu(null),
  }
}

/** A small, keyboard-friendly context menu in the style of the VS Code explorer. */
export function ContextMenu({ menu, onClose }: { menu: MenuState | null; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x: 0, y: 0 })

  // Keep the menu on screen.
  useLayoutEffect(() => {
    if (!menu || !ref.current) return
    const r = ref.current.getBoundingClientRect()
    setPos({ x: Math.max(4, Math.min(menu.x, window.innerWidth - r.width - 4)), y: Math.max(4, Math.min(menu.y, window.innerHeight - r.height - 4)) })
  }, [menu])

  useEffect(() => {
    if (!menu) return
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')?.focus()
    const down = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose()
    }
    const close = () => onClose()
    window.addEventListener("mousedown", down, true)
    window.addEventListener("blur", close)
    window.addEventListener("resize", close)
    window.addEventListener("wheel", close, { passive: true })
    return () => {
      window.removeEventListener("mousedown", down, true)
      window.removeEventListener("blur", close)
      window.removeEventListener("resize", close)
      window.removeEventListener("wheel", close)
    }
  }, [menu, onClose])

  if (!menu) return null

  const onKeyDown = (e: React.KeyboardEvent) => {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])]
    const i = items.indexOf(document.activeElement as HTMLElement)
    if (e.key === "ArrowDown") (e.preventDefault(), items[(i + 1) % items.length]?.focus())
    else if (e.key === "ArrowUp") (e.preventDefault(), items[(i - 1 + items.length) % items.length]?.focus())
    else if (e.key === "Home") (e.preventDefault(), items[0]?.focus())
    else if (e.key === "End") (e.preventDefault(), items[items.length - 1]?.focus())
    else if (e.key === "Escape" || e.key === "Tab") (e.preventDefault(), e.stopPropagation(), onClose())
    else return
    e.stopPropagation()
  }

  return createPortal(
    <div
      ref={ref}
      role="menu"
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos.x, top: pos.y }}
      className="fixed z-50 min-w-48 rounded-md border border-border bg-background p-1 text-[13px] shadow-lg"
    >
      {menu.items.map((item, i) =>
        item === "separator" ? (
          <div key={i} role="separator" className="my-1 h-px bg-border" />
        ) : (
          <button
            key={i}
            role="menuitem"
            aria-disabled={item.disabled || undefined}
            tabIndex={-1}
            onClick={() => {
              if (item.disabled) return
              onClose()
              item.run()
            }}
            className={cn(
              "flex w-full items-center gap-2 rounded px-2 py-1 text-left outline-none focus:bg-accent hover:bg-accent",
              item.danger && "text-destructive",
              item.disabled && "pointer-events-none opacity-50",
            )}
          >
            <span className="flex size-3.5 shrink-0 items-center justify-center text-muted-foreground [&_svg]:size-3.5">{item.icon}</span>
            <span className="flex-1">{item.label}</span>
            {item.keys && <span className="pl-6 text-[11px] text-muted-foreground">{formatKeys(item.keys)}</span>}
          </button>
        ),
      )}
    </div>,
    document.body,
  )
}
