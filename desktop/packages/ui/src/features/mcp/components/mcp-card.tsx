import { useCallback, useEffect, useState } from "react"
import { Check, Copy, Plug } from "lucide-react"
import type { McpStatus } from "#lib/platform"
import { usePlatform } from "#lib/platform"
import { useStore } from "#stores/workspace"
import { Button, Switch } from "#components/ui"

export function useMcpStatus() {
  const platform = usePlatform()
  const [status, setStatus] = useState<McpStatus | null>(null)
  const refresh = useCallback(async () => {
    if (platform.mcp) setStatus(await platform.mcp.status())
  }, [platform])
  useEffect(() => {
    void refresh()
    const t = setInterval(refresh, 2000)
    return () => clearInterval(t)
  }, [refresh])
  return { status, setStatus, refresh }
}

/** Sidebar card for the local MCP server (desktop only). */
export function McpCard() {
  const platform = usePlatform()
  const toast = useStore((s) => s.toast)
  const { status, setStatus } = useMcpStatus()
  const [copied, setCopied] = useState("")
  if (!platform.mcp || !status) return null

  const copy = async (label: string, value: string) => {
    await platform.copyText?.(value)
    setCopied(label)
    toast(`${label} copied`)
    setTimeout(() => setCopied(""), 1500)
  }

  return (
    <section className="m-3 rounded-lg border border-border bg-background p-3" aria-label="MCP server">
      <div className="flex items-center gap-2 font-medium">
        <Plug className="size-3.5" />
        MCP server
        <span className="flex-1" />
        <Switch checked={status.running} label="MCP server" onChange={async (v) => setStatus(await platform.mcp!.setEnabled(v))} />
      </div>
      <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className={status.running ? "size-2 rounded-full bg-success" : "size-2 rounded-full bg-muted-foreground/50"} />
        {status.error ? <span className="text-destructive">{status.error}</span> : status.running ? `Running · ${status.url.replace("http://", "")}` : "Off"}
      </p>
      {status.running && (
        <>
          <div className="mt-2 flex items-center gap-2 text-xs">
            <Switch checked={status.writeEnabled} label="Allow MCP writes" onChange={async (v) => setStatus(await platform.mcp!.setWriteEnabled(v))} />
            <span>Allow writes</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Button size="sm" onClick={() => copy("Claude Code command", status.claudeCodeCommand)}>
              {copied === "Claude Code command" ? <Check /> : <Copy />} Claude Code
            </Button>
            <Button size="sm" onClick={() => copy("Claude Desktop config", status.claudeDesktopConfig)}>
              {copied === "Claude Desktop config" ? <Check /> : <Copy />} Claude Desktop
            </Button>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">
            42 tools: <code>schema_*</code> (15) edit schemas, <code>data_*</code> (23) edit data, <code>file_*</code> (4) manage files.
          </p>
          <div className="mt-2 max-h-24 overflow-auto text-[11px] text-muted-foreground" aria-label="MCP activity">
            {status.activity.length === 0 && <p>No tool calls yet.</p>}
            {status.activity.slice(0, 6).map((a, i) => (
              <p key={i} className={a.ok ? "" : "text-destructive"}>
                {new Date(a.time).toLocaleTimeString()} · {a.tool} · {a.summary}
              </p>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
