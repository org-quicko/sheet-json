/** File naming: schemas are *.schema.json and data documents are *.data.json. A plain *.json still opens as data. */
export const SCHEMA_EXT = ".schema.json"
export const DATA_EXT = ".data.json"

export function fileKind(name: string): "schema" | "data" {
  return name.endsWith(SCHEMA_EXT) ? "schema" : "data"
}

/** The extension a file name carries: .schema.json, .data.json, or a legacy plain .json. */
export function extOf(name: string): string {
  return name.endsWith(SCHEMA_EXT) ? SCHEMA_EXT : name.endsWith(DATA_EXT) ? DATA_EXT : name.endsWith(".json") ? ".json" : ""
}

export function stripExt(name: string): string {
  const ext = extOf(name)
  return ext ? name.slice(0, -ext.length) : name
}

/** `report` or `report.json` becomes `report.data.json`. Schema names are left for the caller to reject. */
export function toDataFileName(name: string): string {
  return name.endsWith(DATA_EXT) || name.endsWith(SCHEMA_EXT) ? name : `${stripExt(name)}${DATA_EXT}`
}

/** `report` or `report.json` becomes `report.schema.json`. */
export function toSchemaFileName(name: string): string {
  return name.endsWith(SCHEMA_EXT) ? name : `${name.endsWith(DATA_EXT) ? stripExt(name) : name.replace(/\.json$/, "")}${SCHEMA_EXT}`
}

/** Last path segment of an absolute path, a workspace name, or an opaque file key. */
export function baseName(key: string): string {
  return key.split(/[\\/]/).pop() ?? key
}
