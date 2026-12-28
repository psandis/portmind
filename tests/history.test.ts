import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyHistory, PortHistory } from "../src/history.js";
import type { PortEntry } from "../src/types.js";

const DAY = 86_400_000;
const START = Date.UTC(2026, 0, 1);
let dir: string;
let config: { enabled: boolean; dbPath: string; retentionDays: number };
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "portmind-history-"));
  config = { enabled: true, dbPath: path.join(dir, "test.db"), retentionDays: 30 };
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const entry = (cwd: string, port = 3000) =>
  ({
    port,
    protocol: "tcp",
    processName: "node",
    cwd,
    docker: null,
    history: { usual: true, observationCount: 0, firstSeen: null, usualOccupant: null },
  }) as PortEntry;
const seeOn = (day: number, one: PortEntry) =>
  applyHistory([one], config, START + day * DAY)[0]?.history;
const known = (port: number) => {
  const history = new PortHistory(config);
  const found = history.occupants(port);
  history.close();
  return found;
};

describe("history", () => {
  it("knows what is usual after three days, and then tells of another", () => {
    expect(seeOn(0, entry("/a"))).toMatchObject({ usual: true, usualOccupant: null });
    // Many times on one day is still one day
    for (let i = 0; i < 5; i++) seeOn(0, entry("/a"));
    expect(seeOn(1, entry("/b"))).toMatchObject({ usual: true, usualOccupant: null });
    seeOn(1, entry("/a"));
    expect(seeOn(2, entry("/a"))).toEqual({
      usual: true,
      observationCount: 3,
      firstSeen: "2026-01-01",
      usualOccupant: "node in /a",
    });
    expect(seeOn(2, entry("/b"))).toMatchObject({ usual: false, usualOccupant: "node in /a" });
    // The other one becomes usual too
    expect(seeOn(3, entry("/b"))).toMatchObject({ usual: true, observationCount: 3 });
    expect(known(3000).map(({ occupant, days }) => [occupant, days])).toEqual([
      ["node in /b", 3],
      ["node in /a", 3],
    ]);
  });

  it("forgets what is older than the config says, and temporary ports at once", () => {
    seeOn(0, entry("/a"));
    seeOn(0, entry("/a", 55_000));
    expect(known(3000)).toHaveLength(1);
    expect(known(55_000)).toHaveLength(0);
    seeOn(31, entry("/b", 4000));
    expect(known(3000)).toHaveLength(0);
  });

  it("does not stop the scan when it cannot be written, and remembers nothing when off", () => {
    const one = entry("/a");
    expect(applyHistory([one], { ...config, dbPath: "/dev/null/x.db" })).toEqual([one]);
    expect(applyHistory([one], { ...config, enabled: false })).toEqual([one]);
    expect(known(3000)).toHaveLength(0);
  });
});
