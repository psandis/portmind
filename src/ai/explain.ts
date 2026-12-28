import type { PortmindConfig } from "../config.js";
import { ConfigError } from "../configLoader.js";
import type { PortEntry } from "../types.js";
import { buildExplainPayload } from "./allowlist.js";
import { AiExplanationCache } from "./cache.js";
import { type AskDeps, askService } from "./provider.js";
import type { AiService } from "./services.js";
import { readKeys, readyService } from "./setup.js";

export interface ExplainDeps extends AskDeps {
  cache?: AiExplanationCache;
  env?: Record<string, string | undefined>;
  /** Told just before anything is sent. */
  onAsk?: (service: AiService) => void;
}

/**
 * Explains a port with the chosen AI service. Disabled or not ready is a
 * ConfigError (CLI exit code 2). The same question to the same model is
 * answered from the cache without asking again.
 */
export async function explainPort(
  entry: PortEntry,
  config: PortmindConfig,
  deps: ExplainDeps = {},
): Promise<string> {
  if (!config.ai.enabled || config.ai.provider === "none") {
    throw new ConfigError("AI is disabled. Choose a service: portmind ai use <service>");
  }

  const { service, key } = await readyService(config, deps.env ?? readKeys(), deps);
  const payload = buildExplainPayload(entry, config.ai.fieldsSent);
  const question = JSON.stringify([service.id, service.url, service.model, payload]);
  const cache = deps.cache ?? new AiExplanationCache(config.history.dbPath);
  try {
    const cached = cache.get(question);
    if (cached !== null) return cached;
    deps.onAsk?.(service);
    const explanation = await askService(service, key, payload, deps);
    cache.set(question, explanation);
    return explanation;
  } finally {
    // A cache that was given is closed by the one who gave it
    if (!deps.cache) cache.close();
  }
}
