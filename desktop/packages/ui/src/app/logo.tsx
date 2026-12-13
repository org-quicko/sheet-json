import type { SVGProps } from "react"

/** The sheet-json mark: a crosshair and a closing corner, the two ends of a selected range. */
export function Logo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="80 80 860 860" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M290 100h110v190h420v110H400v420H290V400H100V290h190z" />
      <path d="M800 520h110v390H520V800h280z" />
    </svg>
  )
}
