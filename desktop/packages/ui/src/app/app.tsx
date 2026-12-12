import { useEffect, useState } from "react"
import { PlatformContext, type Platform } from "#lib/platform"
import { useStore } from "#stores/workspace"
import { Workbench } from "./workbench"

export function App({ platform }: { platform: Platform }) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    void useStore.getState().init(platform).then(() => setReady(true))
  }, [platform])
  return <PlatformContext.Provider value={platform}>{ready ? <Workbench /> : null}</PlatformContext.Provider>
}
