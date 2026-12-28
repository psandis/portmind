import { readFileSync } from "node:fs";
import { request, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createWebServer } from "../src/web/server.js";

const PORT = 45781;
const BASE_URL = `http://127.0.0.1:${PORT}`;

let server: Server;

beforeAll(() => {
  server = createWebServer({ port: PORT });
});

afterAll(() => {
  server.close();
});

describe("web server", () => {
  it("serves the dashboard page at /", async () => {
    const res = await fetch(BASE_URL);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("<title>portmind</title>");
  });

  it("serves PortEntry[] JSON at /api/ports", async () => {
    const res = await fetch(`${BASE_URL}/api/ports`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
  });

  it("returns 404 for unknown routes", async () => {
    const res = await fetch(`${BASE_URL}/nope`);
    expect(res.status).toBe(404);
  });

  it("POST /api/explain returns 400 when AI is disabled (the default)", async () => {
    const res = await fetch(`${BASE_URL}/api/explain`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ port: 3000, processName: "node", protocol: "tcp" }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/AI is disabled/);
  });

  it("never puts scanned values on the page as HTML", async () => {
    const res = await fetch(BASE_URL);
    expect(res.headers.get("content-security-policy")).toMatch(/script-src 'sha256-[^']+'/);
    const page = readFileSync(new URL("../static/index.html", import.meta.url), "utf-8");
    expect(page).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/);
  });
});

/** fetch does not let a test choose Host, so this goes one level lower. */
function send(
  path: string,
  headers: Record<string, string>,
  body?: string,
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const method = body === undefined ? "GET" : "POST";
    const req = request({ host: "127.0.0.1", port: PORT, path, method, headers }, (res) => {
      let text = "";
      res.on("data", (chunk) => {
        text += chunk;
      });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

describe("requests from other web pages", () => {
  const own = `127.0.0.1:${PORT}`;
  const json = { "content-type": "application/json" };
  const entry = JSON.stringify({ port: 3000, processName: "node", protocol: "tcp" });

  it("rejects a domain made to point at this computer (DNS rebinding)", async () => {
    for (const host of [`evil.example:${PORT}`, "evil.example", `localhost.evil.example:${PORT}`]) {
      for (const path of ["/", "/api/ports"]) {
        const res = await send(path, { host });
        expect(res.status).toBe(403);
        expect(res.text).not.toContain("processName");
      }
    }
  });

  it("accepts this computer by its usual names", async () => {
    for (const host of [own, `localhost:${PORT}`, `[::1]:${PORT}`]) {
      expect((await send("/", { host })).status).toBe(200);
    }
  });

  it("rejects another origin", async () => {
    for (const origin of ["https://evil.example", "null", "http://localhost:1"]) {
      expect((await send("/api/explain", { ...json, origin }, entry)).status).toBe(403);
    }
    expect((await send("/api/ports", { "sec-fetch-site": "cross-site" })).status).toBe(403);
  });

  it("accepts the dashboard's own requests", async () => {
    const headers = { ...json, origin: `http://${own}`, "sec-fetch-site": "same-origin" };
    const res = await send("/api/explain", headers, entry);
    expect(res.status).toBe(400);
    expect(res.text).toMatch(/AI is disabled/);
  });

  it("rejects what a page can send without asking first, and what is not a port", async () => {
    expect((await send("/api/explain", { "content-type": "text/plain" }, entry)).status).toBe(415);
    expect((await send("/api/explain", json, "{ oops")).status).toBe(400);
    expect((await send("/api/explain", json, '{"port":"x"}')).text).toMatch(/not a scanned port/);
    expect((await send("/api/explain", json, "x".repeat(300_000))).status).toBe(413);
  });
});
