import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { expandHome } from "../src/expandHome.js";

describe("expandHome", () => {
  it("expands only a leading ~ of its own", () => {
    expect(expandHome("~/ports.json")).toBe(path.join(os.homedir(), "ports.json"));
    expect(expandHome("~")).toBe(os.homedir());
    for (const other of ["/a/~/b", "~other/ports.json", "ports.json"]) {
      expect(expandHome(other)).toBe(other);
    }
  });
});
