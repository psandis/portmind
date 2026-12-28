import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const cliEntry = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "dist",
  "cli",
  "index.js",
);
const free = (port: string, ...options: string[]) =>
  spawnSync("node", [cliEntry, "free", port, ...options], { encoding: "utf-8", timeout: 25_000 });

let victim: ChildProcess | undefined;
afterEach(() => {
  victim?.kill("SIGKILL");
  victim = undefined;
});

/** Starts a server of our own and gives its port. */
async function start(before = ""): Promise<string> {
  const code = `${before};const s=require("net").createServer().listen(0,"127.0.0.1",()=>console.log(s.address().port))`;
  victim = spawn("node", ["-e", code], { stdio: ["ignore", "pipe", "inherit"] });
  const [text] = await once(victim.stdout as NodeJS.ReadableStream, "data");
  return String(text).trim();
}

describe("portmind free", () => {
  it("does not stop anything without asking", async () => {
    const port = await start();
    const result = free(port);
    expect(result.status).toBe(2);
    expect(result.stdout).toContain(`(${victim?.pid})`);
    expect(result.stderr).toContain("--yes");
    expect(victim?.exitCode).toBeNull();
    expect(victim?.signalCode).toBeNull();
  });

  it("stops the listener with --yes, and says when a port is free", async () => {
    const port = await start();
    const stopped = once(victim as ChildProcess, "exit");
    expect(free(port, "--yes").stdout).toContain(`Port ${port} is free.`);
    expect(await stopped).toEqual([null, "SIGTERM"]);
    const again = free(port);
    expect([again.status, again.stdout.trim()]).toEqual([0, `Port ${port} is free.`]);
  });

  it("makes a stubborn one stop only with --force", async () => {
    const port = await start('process.on("SIGTERM",()=>{})');
    const asked = free(port, "--yes");
    expect([asked.status, asked.stderr]).toEqual([1, expect.stringContaining("Use --force")]);
    const stopped = once(victim as ChildProcess, "exit");
    expect(free(port, "--yes", "--force").status).toBe(0);
    expect(await stopped).toEqual([null, "SIGKILL"]);
  }, 40_000);

  it("rejects what is not a port", () => {
    for (const port of ["0", "70000", "30x", "-1"]) expect(free(port).status).not.toBe(0);
  });
});
