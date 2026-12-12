import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  if (!el || !el.tagName) return false
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable
}

export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

/** Formats a tinykeys-style binding ("$mod+Shift+P") for display. */
export function formatKeys(binding: string): string {
  const mac = isMac
  return binding
    .split(" ")[0]!
    .split("+")
    .map((p) => {
      if (p === "$mod") return mac ? "⌘" : "Ctrl"
      if (p === "Shift") return mac ? "⇧" : "Shift"
      if (p === "Alt") return mac ? "⌥" : "Alt"
      if (p === "ArrowUp") return "↑"
      if (p === "ArrowDown") return "↓"
      if (p === "ArrowLeft") return "←"
      if (p === "ArrowRight") return "→"
      if (p === "Backspace") return "⌫"
      if (p === "Delete") return "Del"
      if (p === "Escape") return "Esc"
      return p.length === 1 ? p.toUpperCase() : p
    })
    .join(mac ? "" : "+")
}

export function fileKind(name: string): "schema" | "data" {
  return name.endsWith(".schema.json") ? "schema" : "data"
}

export function stripExt(name: string): string {
  return name.replace(/\.schema\.json$/, "").replace(/\.json$/, "")
}
