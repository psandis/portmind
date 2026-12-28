import type { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { AiProviderError, askService, listModels } from "../src/ai/provider.js";
import { type AiService, chosenService } from "../src/ai/services.js";
import { DEFAULT_CONFIG } from "../src/config.js";

const service = (provider: string, model: string | null = null): AiService =>
  chosenService({ ...DEFAULT_CONFIG, ai: { ...DEFAULT_CONFIG.ai, provider, model } });
const answering = (body: unknown, status = 200) =>
  vi.fn(async (_url: string, _init: RequestInit) => Response.json(body, { status }));
const sent = (mock: ReturnType<typeof answering>) => {
  const [url, init] = mock.mock.calls[0] as [string, RequestInit];
  const headers = init.headers as Record<string, string>;
  return { url, init, headers, body: JSON.parse(init.body as string) };
};

describe("askService", () => {
  it("asks Claude as the Messages API wants, with room for thinking", async () => {
    const fetchImpl = answering({
      content: [{ type: "thinking" }, { type: "text", text: "A db." }],
    });
    const answer = await askService(service("claude"), "k", { port: 5432 }, { fetchImpl });
    expect(answer).toBe("A db.");
    const { url, init, headers, body } = sent(fetchImpl);
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(headers["x-api-key"]).toBe("k");
    expect(body.model).toBe("claude-sonnet-5-5");
    expect(body.max_tokens).toBe(2000);
    expect(body.messages[0].content).toContain('"port": 5432');
    expect(init.redirect).toBe("error");
  });

  it.each([
    ["openai", "https://api.openai.com/v1/chat/completions"],
    ["gemini", "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"],
    ["grok", "https://api.grok.com/v1/chat/completions"],
  ])("asks %s as Chat Completions wants", async (id, address) => {
    const fetchImpl = answering({ choices: [{ message: { content: "MySQL." } }] });
    expect(await askService(service(id, "my-model"), "k", {}, { fetchImpl })).toBe("MySQL.");
    const { url, headers, body } = sent(fetchImpl);
    expect(url).toBe(address);
    expect(headers.authorization).toBe("Bearer k");
    expect(body.model).toBe("my-model");
  });

  it("asks Claude Code without tools, with the prompt on stdin", async () => {
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(),
      stdout: new PassThrough(),
    });
    const spawnImpl = vi.fn(() => child);
    const asking = askService(
      service("claude-code"),
      "",
      { port: 1 },
      {
        spawnImpl: spawnImpl as unknown as typeof spawn,
      },
    );
    child.stdout.end("A server.\n");
    child.stdout.on("end", () => child.emit("close", 0));
    expect(await asking).toBe("A server.");
    const [command, args] = spawnImpl.mock.calls[0] as unknown as [string, string[]];
    expect(command).toBe("claude");
    expect(args[args.indexOf("--tools") + 1]).toBe("");
    expect(String(child.stdin.read())).toContain('"port": 1');
  });

  it("tells when a service fails or gives no answer", async () => {
    const ask = (fetchImpl: ReturnType<typeof answering>) =>
      askService(service("claude"), "k", {}, { fetchImpl });
    await expect(ask(answering({ error: "bad key" }, 401))).rejects.toThrow(/Claude error: 401/);
    await expect(ask(answering({ content: [] }))).rejects.toThrow(AiProviderError);
  });
});

describe("listModels", () => {
  it("gives the names, or null when nobody answers", async () => {
    const fetchImpl = answering({ data: [{ id: "a" }, { id: "b" }] });
    expect(await listModels(service("ollama"), "", { fetchImpl })).toEqual(["a", "b"]);
    const down = vi.fn().mockRejectedValue(new Error("down"));
    expect(await listModels(service("ollama"), "", { fetchImpl: down })).toBeNull();
  });
});
