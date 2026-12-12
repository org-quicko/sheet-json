import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import { timingSafeEqual } from "node:crypto"
import type { AddressInfo } from "node:net"
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"

export interface HttpOptions {
  token: string
  preferredPort: number
  /** Builds a fresh server per request (stateless Streamable HTTP). */
  createServer(): McpServer
  onRequest?(): void
}

export interface RunningHttp {
  url: string
  port: number
  close(): Promise<void>
}

const MAX_BODY = 5 * 1024 * 1024

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  return ab.length === bb.length && timingSafeEqual(ab, bb)
}

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on("data", (c: Buffer) => {
      size += c.length
      if (size > MAX_BODY) {
        reject(new Error("Request too large"))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8")
        resolve(raw ? JSON.parse(raw) : undefined)
      } catch (e) {
        reject(e)
      }
    })
    req.on("error", reject)
  })
}

function reply(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body))
}

/** Localhost only. Requires a bearer token and rejects browser origins (blocks DNS rebinding and cross-site calls). */
export function isAllowedHost(host: string | undefined, port: number): boolean {
  return host === `127.0.0.1:${port}` || host === `localhost:${port}`
}

export async function startHttp(opts: HttpOptions): Promise<RunningHttp> {
  const handler = async (req: IncomingMessage, res: ServerResponse) => {
    const port = (req.socket.localPort ?? 0) as number
    if (!isAllowedHost(req.headers.host, port)) return reply(res, 403, { error: "Forbidden host" })
    if (req.headers.origin) return reply(res, 403, { error: "Browser origins are not allowed" })
    const auth = req.headers.authorization ?? ""
    if (!auth.startsWith("Bearer ") || !safeEqual(auth.slice(7), opts.token)) return reply(res, 401, { error: "Unauthorized" })
    if (req.url?.split("?")[0] !== "/mcp") return reply(res, 404, { error: "Not found" })
    if (req.method !== "POST") return reply(res, 405, { error: "Use POST" })
    try {
      const body = await readBody(req)
      opts.onRequest?.()
      const server = opts.createServer()
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
      res.on("close", () => {
        void transport.close()
        void server.close()
      })
      await server.connect(transport)
      await transport.handleRequest(req, res, body)
    } catch (e) {
      if (!res.headersSent) reply(res, 400, { error: (e as Error).message })
    }
  }

  const http: Server = createServer((req, res) => void handler(req, res))
  const listen = (port: number) =>
    new Promise<void>((resolve, reject) => {
      http.once("error", reject)
      http.listen(port, "127.0.0.1", () => {
        http.off("error", reject)
        resolve()
      })
    })
  try {
    await listen(opts.preferredPort)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EADDRINUSE") throw e
    await listen(0)
  }
  const port = (http.address() as AddressInfo).port
  return {
    port,
    url: `http://127.0.0.1:${port}/mcp`,
    close: () => new Promise<void>((resolve) => (http.closeAllConnections?.(), http.close(() => resolve()))),
  }
}
