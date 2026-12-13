import type { SVGProps } from "react"

/** The sheet-json mark: a plus and a closing corner, the two ends of a selected range. Their edges share one grid. */
export function Logo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="70 70 880 880" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M270 90h160v180h190v160H430v190H270V430H90V270h180z" />
      <path d="M770 430h160v500H430V770h340z" />
    </svg>
  )
}
