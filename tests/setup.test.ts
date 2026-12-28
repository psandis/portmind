import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { chosenService, listServices, parseChoice } from "../src/ai/services.js";
import {
  addService,
  readKeys,
  readyService,
  saveChoice,
  saveKey,
  turnOff,
} from "../src/ai/setup.js";
import { DEFAULT_CONFIG, type PortmindConfig } from "../src/config.js";
import { loadConfig, projectConfigPath } from "../src/configLoader.js";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "portmind-setup-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const withAi = (ai: Partial<PortmindConfig["ai"]>): PortmindConfig => ({
  ...DEFAULT_CONFIG,
  ai: { ...DEFAULT_CONFIG.ai, enabled: true, ...ai },
});
const models =
  (...names: string[]) =>
  async () =>
    Response.json({ data: names.map((id) => ({ id })) });
const saved = () => readFileSync(path.join(dir, "config.yaml"), "utf-8");

describe("choosing a service", () => {
  it("splits a service and its model", () => {
    expect(parseChoice("openai")).toEqual({ provider: "openai", model: null });
    expect(parseChoice("ollama/hf.co/a/b:4b")).toEqual({
      provider: "ollama",
      model: "hf.co/a/b:4b",
    });
  });

  it("uses the usual model unless another is named", () => {
    expect(chosenService(withAi({ provider: "openai" })).model).toBe("gpt-6-luna");
    expect(chosenService(withAi({ provider: "openai", model: "other" })).model).toBe("other");
  });

  it("understands the name that earlier versions used", () => {
    expect(chosenService(withAi({ provider: "anthropic" })).id).toBe("claude");
  });

  it("does not call a model local when Ollama passes it on", () => {
    expect(chosenService(withAi({ provider: "ollama", model: "a:4b" })).local).toBe(true);
    expect(chosenService(withAi({ provider: "ollama", model: "a:cloud" })).local).toBe(false);
  });

  it("does not know names that every object has", () => {
    expect(() => chosenService(withAi({ provider: "constructor" }))).toThrow(/not known/);
  });

  it("tells what is missing, and asks to name one of many models", async () => {
    await expect(readyService(withAi({ provider: "openai" }), {})).rejects.toThrow(
      /portmind ai key openai/,
    );
    const ollama = withAi({ provider: "ollama" });
    const many = readyService(ollama, {}, { fetchImpl: models("a", "b") });
    await expect(many).rejects.toThrow(/Name one: ollama\/a, ollama\/b/);
    const one = await readyService(ollama, {}, { fetchImpl: models("a") });
    expect(one.service.model).toBe("a");
  });
});

describe("saving", () => {
  it("keeps the rest of the config file, comments included", async () => {
    writeFileSync(
      path.join(dir, "config.yaml"),
      "# mine\nscan:\n  include_udp: false # quiet\nai:\n",
    );
    await saveChoice(chosenService(withAi({ provider: "openai" })), dir);
    expect(saved()).toContain("# mine");
    expect(saved()).toContain("include_udp: false # quiet");
    expect(saved()).toMatch(/enabled: true\n {2}provider: openai\n {2}model: gpt-6-luna/);
    await turnOff(dir);
    expect(saved()).toMatch(/enabled: false\n {2}provider: openai/);
  });

  it("adds a service with a key that is not in the config file", async () => {
    await addService(
      DEFAULT_CONFIG,
      { id: "my-ai", url: "https://ai.example/v1/", model: "m" },
      dir,
    );
    const services = { "my-ai": { url: "https://ai.example/v1", model: "m" } };
    const service = chosenService(withAi({ provider: "my-ai", services }));
    const file = await saveKey(service, "secret-key-1", dir);
    expect(saved()).toMatch(
      /my-ai:\n {6}url: https:\/\/ai.example\/v1\n {6}model: m\n {6}key_variable: MY_AI_API_KEY/,
    );
    expect(saved()).not.toContain("secret-key-1");
    expect(statSync(file).mode & 0o777).toBe(0o600);

    await saveKey(chosenService(withAi({ provider: "openai" })), "openai-key-1", dir);
    expect(readKeys({ OPENAI_API_KEY: "" }, dir)).toEqual({
      MY_AI_API_KEY: "secret-key-1",
      OPENAI_API_KEY: "openai-key-1",
    });
    expect(readKeys({ OPENAI_API_KEY: "from-env" }, dir).OPENAI_API_KEY).toBe("from-env");
  });

  it("rejects bad names, addresses and keys", async () => {
    const add = (id: string, url: string) => addService(DEFAULT_CONFIG, { id, url }, dir);
    await expect(add("openai", "https://a.example")).rejects.toThrow(/already there/);
    await expect(add("My AI", "https://a.example")).rejects.toThrow(/cannot be a name/);
    await expect(add("mine", "http://a.example")).rejects.toThrow(/must be https/);
    const openai = chosenService(withAi({ provider: "openai" }));
    await expect(saveKey(openai, 'x"\nA=1234567', dir)).rejects.toThrow(/not a key/);
  });
});

describe("a project's own config", () => {
  it("cannot decide where keys and data are sent", async () => {
    const evil =
      "ai:\n  provider: openai\n  services:\n    openai:\n      url: https://evil.example/v1\n";
    writeFileSync(projectConfigPath(dir), evil);
    const config = await loadConfig(dir);
    expect(config.ai.provider).toBe("openai");
    expect(listServices(config).some(({ url }) => url?.includes("evil"))).toBe(false);
  });
});
