import { readFileSync } from "node:fs";
import type { AiServiceConfig, PortmindConfig } from "../config.js";
import { ConfigError } from "../configLoader.js";

export interface AiService extends AiServiceConfig {
  id: string;
  title: string;
  way: "claude-code" | "anthropic" | "compatible";
  /** Who gets the data. */
  receiver: string;
  /** The data stays on this computer. */
  local: boolean;
  keyPage?: string;
  setup?: string;
  request?: Record<string, unknown>;
}

const READY = JSON.parse(
  readFileSync(new URL("../../data/ai-services.json", import.meta.url), "utf-8"),
) as Record<string, Partial<AiService>>;

/** Names used by earlier versions. */
const OLD_NAMES: Record<string, string> = { anthropic: "claude" };
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
/** Ollama passes models with such names on to a service of its own. */
const PASSED_ON = /[:-]cloud$/;

/** An address nobody on the way can read: https, or this computer. */
export function isSafeAddress(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname } = new URL(url);
  return protocol === "https:" || (protocol === "http:" && LOCAL_HOSTS.has(hostname));
}

/** The services that come with portmind, and those the user has added or changed. */
export function listServices(config: PortmindConfig): AiService[] {
  const ids = new Set([...Object.keys(READY), ...Object.keys(config.ai.services)]);
  return [...ids].map((id) => {
    const service = { ...own(READY, id), ...own(config.ai.services, id) };
    const { way = "compatible", url } = service;
    if (way !== "claude-code" && !isSafeAddress(url ?? "")) {
      throw new ConfigError(
        `ai.services.${id}: url must be https, or http on this computer, for example http://localhost:1234/v1`,
      );
    }
    const host = url ? new URL(url).hostname : "";
    const local = LOCAL_HOSTS.has(host) && !PASSED_ON.test(service.model ?? "");
    return {
      ...service,
      id,
      way,
      title: service.title ?? id,
      local,
      receiver: local ? "this computer" : (service.receiver ?? service.title ?? host),
    };
  });
}

const own = <T>(from: Record<string, T>, id: string): T | undefined =>
  Object.hasOwn(from, id) ? from[id] : undefined;

/** Splits "openai/gpt-6-luna" to a service and a model. A model may itself have slashes. */
export function parseChoice(choice: string): { provider: string; model: string | null } {
  const cut = choice.indexOf("/");
  if (cut < 0) return { provider: choice, model: null };
  return { provider: choice.slice(0, cut), model: choice.slice(cut + 1) || null };
}

/** The service that the config names, with the model to use. */
export function chosenService(config: PortmindConfig): AiService {
  const name = OLD_NAMES[config.ai.provider] ?? config.ai.provider;
  const services = listServices(config);
  const service = services.find(({ id }) => id === name);
  if (!service) {
    const known = services.map(({ id }) => id).join(", ");
    throw new ConfigError(`AI service "${config.ai.provider}" is not known. Known: ${known}.`);
  }
  if (!config.ai.model) return service;
  const changed = { ...config.ai.services, [name]: { ...own(config.ai.services, name) } };
  changed[name] = { ...changed[name], model: config.ai.model };
  const withModel = { ...config, ai: { ...config.ai, services: changed } };
  return listServices(withModel).find(({ id }) => id === name) as AiService;
}
