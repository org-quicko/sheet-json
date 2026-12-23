import { useEffect, useState } from "react"
import { PlatformContext, type Platform } from "#lib/platform"
import { useStore } from "#stores/workspace"
import type { Links } from "#stores/modeler"
import { Workbench } from "./workbench"

/** `links`: addresses of files to import and open at start. */
export function App({ platform, links }: { platform: Platform; links?: Links }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    void useStore.getState().init(platform).then(() => setReady(true))
  }, [platform])
  return <PlatformContext.Provider value={platform}>{ready ? <Workbench links={links} /> : null}</PlatformContext.Provider>
}
