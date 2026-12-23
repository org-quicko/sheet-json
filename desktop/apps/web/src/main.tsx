import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App, createWebPlatform } from "@sheet-tools/ui"
import "@sheet-tools/ui/styles.css"

// ?schema_url= opens a schema in the Schema view, ?data_url= opens a workbook in the Data view.
const query = new URLSearchParams(window.location.search)
const links = { schema: query.get("schema_url") ?? undefined, data: query.get("data_url") ?? undefined }

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App platform={createWebPlatform()} links={links} />
  </StrictMode>,
)
