export { buildExplainPayload } from "./ai/allowlist.js";
export { type ExplainDeps, explainPort } from "./ai/explain.js";
export { AiProviderError } from "./ai/provider.js";
export { sanitizeCmdline } from "./ai/sanitize.js";
export type { AiField, PortmindConfig, SshHostConfig } from "./config.js";
export { DEFAULT_CONFIG } from "./config.js";
export {
  ConfigError,
  type LoadedConfigPaths,
  loadConfig,
  projectConfigPath,
  resolveConfigPaths,
  USER_CONFIG_PATH,
} from "./configLoader.js";
export type { KnownPortsConfig, KnownPortsIndex } from "./knownPorts/lookup.js";
export { type ScanOptions, scanPorts } from "./scan/index.js";
export type { PortEntry, RiskFlag } from "./types.js";
