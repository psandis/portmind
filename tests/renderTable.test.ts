import { describe, expect, it } from "vitest";
import { renderTable } from "../src/cli/renderTable.js";
import type { PortEntry } from "../src/types.js";

function makeEntry(overrides: Partial<PortEntry> = {}): PortEntry {
  return {
    host: "localhost",
    port: 3000,
    protocol: "tcp",
    bindAddress: "127.0.0.1",
    exposed: false,
    pid: 41822,
    processName: "node",
    cmdline: "node server.js",
    cwd: "~/Projects/react-dashboard",
    startedAt: null,
    docker: null,
    knownService: null,
    note: null,
    history: { usual: true, observationCount: 5, firstSeen: null, usualOccupant: null },
    aiExplanation: null,
    ...overrides,
  };
}

describe("renderTable", () => {
  it("reports no listening ports when the list is empty", () => {
    expect(renderTable([])).toBe("No listening ports found.");
  });

  it("includes the header and each port's core fields", () => {
    const output = renderTable([makeEntry()]);
    expect(output).toContain("PORT");
    expect(output).toContain("3000");
    expect(output).toContain("node");
    expect(output).toContain("41822");
  });

  it("flags unusual entries as NO instead of yes", () => {
    const output = renderTable([
      makeEntry({
        history: { usual: false, observationCount: 1, firstSeen: null, usualOccupant: "node" },
      }),
    ]);
    expect(output).toContain("NO");
  });

  it("does not claim to know what is usual before it does", () => {
    const row = renderTable([makeEntry()]).split("\n")[1];
    expect(row).toMatch(/local {3}- +- /);
    expect(renderTable([makeEntry({ exposed: true })])).toContain("network");
  });

  it("does not let a name move the cursor", () => {
    expect(renderTable([makeEntry({ processName: "a\u001b[2Jb" })])).not.toContain("\u001b");
  });

  it("shows the docker container name when present", () => {
    const output = renderTable([
      makeEntry({
        docker: { containerId: "abc123", containerName: "pg-container", image: "postgres:16" },
      }),
    ]);
    expect(output).toContain("pg-container");
  });
});
