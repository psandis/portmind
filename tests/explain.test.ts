import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiExplanationCache } from "../src/ai/cache.js";
import { explainPort } from "../src/ai/explain.js";
import { DEFAULT_CONFIG } from "../src/config.js";
import { ConfigError } from "../src/configLoader.js";
import type { PortEntry } from "../src/types.js";

function makeEntry(overrides: Partial<PortEntry> = {}): PortEntry {
  return {
    host: "localhost",
    port: 5432,
    protocol: "tcp",
    bindAddress: "127.0.0.1",
    exposed: false,
    pid: 1,
    processName: "postgres",
    cmdline: "postgres -D /data",
    cwd: "/data",
    startedAt: null,
    docker: null,
    knownService: null,
    note: null,
    history: { usual: true, observationCount: 1, firstSeen: null, usualOccupant: null },
    aiExplanation: null,
    ...overrides,
  };
}

let tmpDir: string | null = null;
afterEach(() => {
  if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
  tmpDir = null;
});

function tmpDbPath(): string {
  tmpDir = mkdtempSync(path.join(os.tmpdir(), "portmind-explain-"));
  return path.join(tmpDir, "test.db");
}

describe("explainPort", () => {
  it("throws ConfigError when ai.enabled is false", async () => {
    const config = { ...DEFAULT_CONFIG, ai: { ...DEFAULT_CONFIG.ai, enabled: false } };
    await expect(explainPort(makeEntry(), config)).rejects.toThrow(ConfigError);
  });

  it("throws ConfigError when provider is none", async () => {
    const config = {
      ...DEFAULT_CONFIG,
      ai: { ...DEFAULT_CONFIG.ai, enabled: true, provider: "none" },
    };
    await expect(explainPort(makeEntry(), config)).rejects.toThrow(ConfigError);
  });

  it("throws ConfigError when the API key env var is missing", async () => {
    const dbPath = tmpDbPath();
    const config = {
      ...DEFAULT_CONFIG,
      ai: { ...DEFAULT_CONFIG.ai, enabled: true, provider: "claude" },
      history: { ...DEFAULT_CONFIG.history, dbPath },
    };
    await expect(explainPort(makeEntry(), config, { env: {} })).rejects.toThrow(
      /portmind ai key claude/,
    );
  });

  it("asks once, and again only when the question or the model is another", async () => {
    const cache = new AiExplanationCache(tmpDbPath());
    const fetchImpl = vi.fn(async () =>
      Response.json({ content: [{ type: "text", text: `Answer ${fetchImpl.mock.calls.length}` }] }),
    );
    const ask = (entry: PortEntry, model: string | null = null) => {
      const ai = { ...DEFAULT_CONFIG.ai, enabled: true, provider: "claude", model };
      const deps = { cache, fetchImpl, env: { ANTHROPIC_API_KEY: "test-key" } };
      return explainPort(entry, { ...DEFAULT_CONFIG, ai }, deps);
    };
    expect(await ask(makeEntry())).toBe("Answer 1");
    expect(await ask(makeEntry({ pid: 2 }))).toBe("Answer 1");
    expect(await ask(makeEntry({ cmdline: "postgres -D /other" }))).toBe("Answer 2");
    expect(await ask(makeEntry(), "another-model")).toBe("Answer 3");
    cache.close();
  });

  it("throws ConfigError for a misspelled provider instead of asking another one", async () => {
    const config = {
      ...DEFAULT_CONFIG,
      ai: { ...DEFAULT_CONFIG.ai, enabled: true, provider: "cluade" },
    };
    const fetchImpl = vi.fn();
    const deps = { fetchImpl, env: { OPENAI_API_KEY: "test", ANTHROPIC_API_KEY: "test" } };
    await expect(explainPort(makeEntry(), config, deps)).rejects.toThrow(/"cluade" is not known/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("closes the cache that it opened, also when it fails", async () => {
    const close = vi.spyOn(AiExplanationCache.prototype, "close");
    const config = {
      ...DEFAULT_CONFIG,
      history: { ...DEFAULT_CONFIG.history, dbPath: tmpDbPath() },
      ai: { ...DEFAULT_CONFIG.ai, enabled: true, provider: "claude" },
    };
    const fetchImpl = vi.fn().mockRejectedValue(new Error("down"));
    const env = { ANTHROPIC_API_KEY: "test-key" };
    await expect(explainPort(makeEntry(), config, { fetchImpl, env })).rejects.toThrow("down");
    expect(close).toHaveBeenCalledTimes(1);
    close.mockRestore();
  });
});
