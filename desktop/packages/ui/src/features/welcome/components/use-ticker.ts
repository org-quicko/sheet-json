import { useEffect, useState } from "react"

export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches

/** A counter that goes up every `ms` while `running`. With reduced motion it never runs, and the stage shows each scene complete. */
export function useTicker(running: boolean, ms: number) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!running || reducedMotion()) return
    const id = setInterval(() => setTick((t) => t + 1), ms)
    return () => clearInterval(id)
  }, [running, ms])
  return [tick, setTick] as const
}
