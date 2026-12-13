import { useEffect, useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "#components/ui"
import { cn } from "#lib/utils"
import { SLIDES } from "./slides"

/** The feature carousel: one slide at a time, arrow keys or the dots to move. It does not advance by itself. */
export function Carousel() {
  const [i, setI] = useState(0)
  const go = (n: number) => setI((n + SLIDES.length) % SLIDES.length)
  const slide = SLIDES[i]
  // Arrow keys work wherever focus is on the screen; the carousel only exists while the Welcome screen does.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).tagName === "INPUT") return
      if (e.key === "ArrowRight") setI((n) => (n + 1) % SLIDES.length)
      else if (e.key === "ArrowLeft") setI((n) => (n - 1 + SLIDES.length) % SLIDES.length)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])
  return (
    <section
      aria-roledescription="carousel"
      aria-label="What Sheet Tools does"
      className="w-full"
    >
      <div key={slide.id} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${SLIDES.length}`} className="grid min-h-48 grid-cols-[1.2fr_1fr] items-center gap-6">
        <div className="h-44">{slide.preview}</div>
        <div className="space-y-2">
          <h3 className="text-base font-semibold">{slide.title}</h3>
          <p className="text-muted-foreground">{slide.text}</p>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-center gap-3">
        <Button variant="ghost" size="icon" aria-label="Previous slide" onClick={() => go(i - 1)}>
          <ChevronLeft />
        </Button>
        <div className="flex gap-1.5">
          {SLIDES.map((s, n) => (
            <button key={s.id} aria-label={`Slide ${n + 1}: ${s.title}`} aria-current={n === i} onClick={() => setI(n)} className={cn("size-1.5 rounded-full bg-border", n === i && "w-4 bg-foreground")} />
          ))}
        </div>
        <Button variant="ghost" size="icon" aria-label="Next slide" onClick={() => go(i + 1)}>
          <ChevronRight />
        </Button>
      </div>
    </section>
  )
}
