import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "@sheet-tools/ui"
import "@sheet-tools/ui/styles.css"
import { createDesktopPlatform } from "./desktop-platform"

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App platform={createDesktopPlatform()} />
  </StrictMode>,
)
