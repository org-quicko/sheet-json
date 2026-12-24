import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "@sheet-tools/ui"
import "@sheet-tools/ui/styles.css"
import { createDesktopPlatform, importLegacyFolder } from "./desktop-platform"

void importLegacyFolder()
  .catch((e) => console.error("Could not copy the old workspace folder", e))
  .then(() =>
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <App platform={createDesktopPlatform()} />
      </StrictMode>,
    ),
  )
