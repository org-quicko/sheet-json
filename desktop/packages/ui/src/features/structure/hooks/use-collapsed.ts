import { useCallback, useState } from "react"

const KEY = "sheet-tools:outline-collapsed"

const load = (): Set<string> => {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(KEY) ?? "[]"))
  } catch {
    return new Set()
  }
}

/** Which outline nodes are collapsed, remembered between sessions. Nodes are identified by a path-like id. */
export function useCollapsed() {
  const [collapsed, setCollapsed] = useState(load)
  const update = useCallback((next: Set<string>) => {
    setCollapsed(next)
    try {
      localStorage.setItem(KEY, JSON.stringify([...next]))
    } catch {
      /* storage unavailable: the state just isn't remembered */
    }
  }, [])
  const toggle = (id: string, open?: boolean) => {
    const next = new Set(collapsed)
    const shouldOpen = open ?? next.has(id)
    shouldOpen ? next.delete(id) : next.add(id)
    update(next)
  }
  return { collapsed, toggle, collapseAll: (ids: string[]) => update(new Set(ids)), expandAll: () => update(new Set()) }
}
