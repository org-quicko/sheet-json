/** Minimal RFC 4180 CSV: quoted fields, doubled quotes, CRLF or LF, optional BOM. */
export function parseCsv(input: string): string[][] {
  const src = input.replace(/^\uFEFF/, "")
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') (field += '"', i++)
        else quoted = false
      } else field += ch
    } else if (ch === '"' && field === "") quoted = true
    else if (ch === ",") (row.push(field), (field = ""))
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++
      row.push(field)
      rows.push(row)
      row = []
      field = ""
    } else field += ch
  }
  if (field !== "" || row.length) (row.push(field), rows.push(row))
  return rows.filter((r) => !(r.length === 1 && r[0] === ""))
}

export function toCsv(rows: string[][]): string {
  const esc = (s: string) => (/[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  return rows.map((r) => r.map(esc).join(",")).join("\n") + "\n"
}
