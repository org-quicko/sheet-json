/** Colours the keys, strings and literals of a JSON text. */
export function highlightJson(json: string): React.ReactNode[] {
  const out: React.ReactNode[] = []
  const re = /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?|true|false|null)/g
  let last = 0
  let m: RegExpExecArray | null
  let i = 0
  while ((m = re.exec(json))) {
    if (m.index > last) out.push(json.slice(last, m.index))
    if (m[1] && m[2]) out.push(<span key={i++} className="text-ring">{m[1]}</span>, m[2])
    else if (m[1]) out.push(<span key={i++} className="text-success">{m[1]}</span>)
    else out.push(<span key={i++} className="text-muted-foreground">{m[3]}</span>)
    last = m.index + m[0].length
  }
  out.push(json.slice(last))
  return out
}
