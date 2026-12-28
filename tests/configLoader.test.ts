import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../src/config.js";
import { loadConfig, projectConfigPath, resolveConfigPaths } from "../src/configLoader.js";

let tmpDir: string | null = null;
afterEach(() => {
  if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
  tmpDir = null;
});

describe("loadConfig", () => {
  it("returns defaults untouched when no config file exists", async () => {
    tmpDir = mkdtempSync(path.join(os.tmpdir(), "portmind-test-"));
    const config = await loadConfig(tmpDir);
    expect(config).toEqual(DEFAULT_CONFIG);
  });

  it("applies a project .portmind.yaml override on top of defaults", async () => {
    tmpDir = mkdtempSync(path.join(os.tmpdir(), "portmind-test-"));
    writeFileSync(
      projectConfigPath(tmpDir),
      ["scan:", "  include_udp: false", "known_ports:", "  source: custom"].join("\n"),
    );

    const config = await loadConfig(tmpDir);
    expect(config.scan.includeUdp).toBe(false);
    expect(config.knownPorts.source).toBe("custom");
    // Untouched keys still fall back to defaults.
    expect(config.scan.docker).toBe(DEFAULT_CONFIG.scan.docker);
    expect(config.ai.enabled).toBe(DEFAULT_CONFIG.ai.enabled);
  });

  it("throws ConfigError for malformed YAML rather than silently ignoring it", async () => {
    tmpDir = mkdtempSync(path.join(os.tmpdir(), "portmind-test-"));
    writeFileSync(projectConfigPath(tmpDir), "scan:\n  - this is not valid: [for a map");

    await expect(loadConfig(tmpDir)).rejects.toThrow();
  });
});

describe("resolveConfigPaths", () => {
  it("reports whether the project config file exists", async () => {
    tmpDir = mkdtempSync(path.join(os.tmpdir(), "portmind-test-"));
    const before = await resolveConfigPaths(tmpDir);
    expect(before.projectExists).toBe(false);

    writeFileSync(projectConfigPath(tmpDir), "scan:\n  include_udp: false\n");
    const after = await resolveConfigPaths(tmpDir);
    expect(after.projectExists).toBe(true);
  });
});
