import { describe, expect, it } from "vitest";
import { isLoopback, looksLike, noteFor } from "../src/scan/describe.js";
import type { PortEntry } from "../src/types.js";

const entry = (values: Partial<PortEntry>) =>
  ({ processName: null, docker: null, knownService: null, cwd: null, ...values }) as PortEntry;
const container = (image: string) => ({ containerId: "a", containerName: "db", image });

describe("isLoopback", () => {
  it("knows which addresses only this computer reaches", () => {
    for (const one of ["127.0.0.1", "::1", "127.0.0.53", "::ffff:127.0.0.1", "fe80::1%lo0"]) {
      expect(isLoopback(one)).toBe(true);
    }
    for (const one of ["0.0.0.0", "::", "192.168.1.2", "fe80::1%en0"]) {
      expect(isLoopback(one)).toBe(false);
    }
  });
});

describe("looksLike", () => {
  it.each([
    ["postgresql", "postgres", true],
    ["mysql", "mysqld", true],
    ["ssh", "sshd", true],
    ["xserveraid", "rapportd", false],
    ["commplex-main", "ControlCenter", false],
    ["hbci", "node", false],
    ["http", "h", false],
  ])("%s and %s: %s", (service, processName, expected) => {
    expect(looksLike(service, entry({ processName }))).toBe(expected);
  });

  it("looks at the Docker image too", () => {
    const docker = container("docker.io/library/postgres:16");
    expect(looksLike("postgresql", entry({ processName: "com.docker", docker }))).toBe(true);
  });
});

describe("noteFor", () => {
  const known = { name: "hbci", description: "HBCI", source: "iana" as const };
  it("tells the registered service only when it fits the process", () => {
    const cwd = "/work/app";
    expect(noteFor(entry({ cwd, knownService: { ...known, matchesProcess: true } }))).toBe("HBCI");
    expect(noteFor(entry({ cwd, knownService: { ...known, matchesProcess: false } }))).toBe(cwd);
    expect(noteFor(entry({ cwd: "/", docker: container("redis:7") }))).toBe("redis:7");
    expect(noteFor(entry({ cwd: "/" }))).toBeNull();
  });
});
