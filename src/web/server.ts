import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  createServer as createHttpServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { isIP } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { explainPort } from "../ai/explain.js";
import { ConfigError, loadConfig } from "../configLoader.js";
import { scanPorts } from "../scan/index.js";
import type { PortEntry } from "../types.js";

const packageRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const indexHtmlPath = path.join(packageRoot, "static", "index.html");

/** A scanned port is far smaller than this. */
const MAX_BODY_BYTES = 256 * 1024;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface WebServerOptions {
  port: number;
  /** Bind host - defaults to 127.0.0.1, never expose externally without an explicit override. */
  host?: string;
}

/**
 * Local-only dashboard server. Binds to 127.0.0.1 by default (per spec:
 * "no external network exposure by default"). Three routes: the static
 * page, a JSON API returning the same PortEntry[] shape as
 * `portmind list --json`, and an AI explain endpoint that only ever fires
 * on an explicit client request (the page's "Explain with AI" button),
 * never automatically.
 *
 * Being bound to 127.0.0.1 does not keep web pages out: any page open in the
 * browser can send requests here, so every request is checked first (see
 * `assertFromDashboard`).
 *
 * The returned server is still starting: wait for "listening", and handle
 * "error" (for example a port already in use).
 */
export function createWebServer(options: WebServerOptions): Server {
  const host = options.host ?? "127.0.0.1";

  return createHttpServer(async (req, res) => {
    try {
      await handle(req, res, host);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      sendJson(res, status, { error: (error as Error).message });
    }
  }).listen(options.port, host);
}

async function handle(req: IncomingMessage, res: ServerResponse, host: string): Promise<void> {
  assertFromDashboard(req, host);
  const { pathname } = new URL(req.url ?? "/", "http://localhost");

  if (req.method === "GET" && pathname === "/api/ports") {
    const config = await loadConfig();
    const entries = await scanPorts(config);
    sendJson(res, 200, entries);
    return;
  }

  if (req.method === "POST" && pathname === "/api/explain") {
    const entry = await readPortEntry(req);
    const config = await loadConfig();
    try {
      sendJson(res, 200, { explanation: await explainPort(entry, config) });
    } catch (error) {
      throw new HttpError(error instanceof ConfigError ? 400 : 502, (error as Error).message);
    }
    return;
  }

  if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
    const html = await readFile(indexHtmlPath, "utf-8");
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": contentSecurityPolicy(html),
      "X-Content-Type-Options": "nosniff",
    });
    res.end(html);
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain" });
  res.end("Not found");
}

/**
 * Rejects requests that other web pages make through the user's browser.
 *
 *  - Host: with DNS rebinding a page's own domain is made to point at
 *    127.0.0.1, and the browser then lets it read the answers. Such a request
 *    still carries the domain in Host, so only localhost, an IP address and
 *    the host the server was told to use are accepted.
 *  - Origin / Sec-Fetch-Site: a browser tells here that another page sent
 *    the request. Tools such as curl send neither, and are accepted.
 */
function assertFromDashboard(req: IncomingMessage, host: string): void {
  const hostHeader = req.headers.host ?? "";
  const name = hostHeader
    .replace(/:\d+$/, "")
    .replace(/^\[(.*)\]$/, "$1")
    .toLowerCase();
  if (name !== "localhost" && name !== host.toLowerCase() && isIP(name) === 0) {
    throw new HttpError(403, "Host not allowed");
  }

  const { origin } = req.headers;
  if (origin !== undefined && origin !== `http://${hostHeader}`) {
    throw new HttpError(403, "Origin not allowed");
  }
  // Opening the dashboard from a link on another page is fine, using its API from there is not
  const site = req.headers["sec-fetch-site"];
  const isApi = (req.url ?? "").startsWith("/api/");
  if (isApi && site !== undefined && site !== "same-origin" && site !== "none") {
    throw new HttpError(403, "Origin not allowed");
  }
}

/** Only the page's own script may run, and it may only talk to this server. */
function contentSecurityPolicy(html: string): string {
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
  const hash = createHash("sha256").update(script).digest("base64");
  return [
    "default-src 'none'",
    `script-src 'sha256-${hash}'`,
    "style-src 'unsafe-inline'",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(body));
}

async function readPortEntry(req: IncomingMessage): Promise<PortEntry> {
  if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) {
    throw new HttpError(415, "Content-Type must be application/json");
  }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, "Request is too large");
    chunks.push(chunk);
  }

  let body: unknown;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf-8"));
  } catch {
    throw new HttpError(400, "Request is not valid JSON");
  }
  if (!isPortEntry(body)) throw new HttpError(400, "Request is not a scanned port");
  return body;
}

/** Checks the fields that `explainPort` uses. */
function isPortEntry(value: unknown): value is PortEntry {
  if (typeof value !== "object" || value === null) return false;
  const { port, protocol, processName, cmdline } = value as Record<string, unknown>;
  const isText = (field: unknown) =>
    field === undefined || field === null || typeof field === "string";
  return (
    Number.isInteger(port) &&
    (protocol === "tcp" || protocol === "udp") &&
    isText(processName) &&
    isText(cmdline)
  );
}
