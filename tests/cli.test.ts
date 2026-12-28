import { execFileSync, spawnSync } from "node:child_process";
import { once } from "node:events";
import { type AddressInfo, createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const cliEntry = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "dist",
  "cli",
  "index.js",
);

describe("portmind list (real scan, end to end)", () => {
  it("exits 0 and prints a table with a PORT header", () => {
    const output = execFileSync("node", [cliEntry, "list"], { encoding: "utf-8" });
    expect(output).toContain("PORT");
  });

  it("--json produces valid JSON matching the PortEntry shape", () => {
    const output = execFileSync("node", [cliEntry, "list", "--json"], { encoding: "utf-8" });
    const parsed = JSON.parse(output);
    expect(Array.isArray(parsed)).toBe(true);
    if (parsed.length > 0) {
      expect(parsed[0]).toHaveProperty("port");
      expect(parsed[0]).toHaveProperty("protocol");
    }
  });

  it("rejects a malformed --range", () => {
    expect(() =>
      execFileSync("node", [cliEntry, "list", "--range", "bogus"], { stdio: "pipe" }),
    ).toThrow();
  });
});

describe("portmind web", () => {
  it("says so when the port is in use, and does not claim to be running", async () => {
    const other = createServer().listen(0, "127.0.0.1");
    await once(other, "listening");
    const { port } = other.address() as AddressInfo;
    const args = [cliEntry, "web", "--no-open", "--port", String(port)];
    const result = spawnSync("node", args, { encoding: "utf-8", timeout: 10_000 });
    other.close();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`port ${port} is already in use`);
    expect(result.stderr).not.toContain("at ");
    expect(result.stdout).toBe("");
  });
});
