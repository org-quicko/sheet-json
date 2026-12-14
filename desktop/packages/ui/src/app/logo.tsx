import type { SVGProps } from "react"

/** The sheet-json mark: a crosshair and a closing corner, the two ends of a selected range. Their outer edges share one frame. */
export function Logo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="70 70 860 860" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M290 90h110v200h510v110H400v510H290V400H90V290h200z" />
      <path d="M800 520h110v390H520V800h280z" />
    </svg>
  )
}
