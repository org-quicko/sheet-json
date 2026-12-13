import type { SVGProps } from "react"

/** The sheet-json mark: a crosshair and a closing corner, the two ends of a selected range. */
export function Logo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="70 70 880 880" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M270 90h160v180h370v160H430v370H270V430H90V270h180z" />
      <path d="M770 520h160v410H520V770h250z" />
    </svg>
  )
}
