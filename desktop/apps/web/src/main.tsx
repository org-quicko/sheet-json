import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App, createWebPlatform } from "@sheet-tools/ui"
import "@sheet-tools/ui/styles.css"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App platform={createWebPlatform()} />
  </StrictMode>,
)
