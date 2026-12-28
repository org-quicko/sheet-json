import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App, idbFiles } from "@sheet-tools/ui"
import "@sheet-tools/ui/styles.css"
import { createDesktopPlatform } from "./desktop-platform"
import { importLegacyFolder } from "./legacy-import"

const retry = (problem: string) =>
  window.confirm(`Some files of your old workspace folder could not be copied into Sheet Tools:\n\n${problem}\n\nThe folder is not changed. OK tries again at the next start. Cancel does not try again.`)

void importLegacyFolder({ source: window.sheetTools, files: idbFiles, memory: localStorage, retry })
  .catch((e) => console.error("Could not copy the old workspace folder", e))
  .then(() =>
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <App platform={createDesktopPlatform()} />
      </StrictMode>,
    ),
  )
