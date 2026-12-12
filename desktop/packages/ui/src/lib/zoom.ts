/** Page zoom for View > Zoom in / out / reset. Remembered between visits. */
const KEY = "sheet-tools:zoom"
const MIN = 0.5
const MAX = 2

function apply(z: number) {
  ;(document.documentElement.style as CSSStyleDeclaration & { zoom: string }).zoom = z === 1 ? "" : String(z)
}

export function getZoom(): number {
  try {
    const z = Number(localStorage.getItem(KEY))
    return z >= MIN && z <= MAX ? z : 1
  } catch {
    return 1
  }
}

/** Set the zoom to `z` (1 = 100%), kept between 50% and 200%. */
export function setZoom(z: number) {
  const next = Math.min(MAX, Math.max(MIN, Math.round(z * 10) / 10))
  apply(next)
  try {
    localStorage.setItem(KEY, String(next))
  } catch {
    /* not remembered */
  }
}

export const zoomBy = (delta: number) => setZoom(getZoom() + delta)
export const initZoom = () => apply(getZoom())
