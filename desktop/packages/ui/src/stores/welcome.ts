/** Whether the Welcome screen is showing. It guides, it never blocks: it closes as soon as a file opens and can be skipped or reopened. */
import { create } from "zustand"
import { useModeler } from "#stores/modeler"

const HIDE_KEY = "sheet-tools:welcome-hidden"
const read = () => {
  try {
    return localStorage.getItem(HIDE_KEY) === "1"
  } catch {
    return false
  }
}

interface State {
  open: boolean
  /** "Don't show on start": remembered in this browser (or this app install). */
  hideOnStart: boolean
  /** Called once the workspace has loaded: opens the screen at launch only when nothing is open and it was not turned off. */
  showAtStart(): void
  show(): void
  /** Skip for now. */
  dismiss(): void
  setHideOnStart(v: boolean): void
}

export const useWelcome = create<State>((set, get) => ({
  open: false,
  hideOnStart: read(),
  showAtStart() {
    const m = useModeler.getState()
    if (!get().hideOnStart && !m.schema && !m.dataFile) set({ open: true })
  },
  show: () => set({ open: true }),
  dismiss: () => set({ open: false }),
  setHideOnStart(v) {
    set({ hideOnStart: v })
    try {
      localStorage.setItem(HIDE_KEY, v ? "1" : "0")
    } catch {
      /* not remembered */
    }
  },
}))

// Opening or creating any schema or workbook takes the person to it.
useModeler.subscribe((s, prev) => {
  if (useWelcome.getState().open && (s.schema?.file !== prev.schema?.file || s.dataFile !== prev.dataFile)) useWelcome.getState().dismiss()
})
