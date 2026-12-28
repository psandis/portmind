import { existsSync, readFileSync } from "node:fs";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseEnv } from "node:util";
import { parseDocument } from "yaml";
import type { PortmindConfig } from "../config.js";
import { ConfigError, USER_CONFIG_PATH } from "../configLoader.js";
import { type AskDeps, hasClaudeCode, listModels } from "./provider.js";
import { type AiService, chosenService, isSafeAddress, listServices } from "./services.js";

/** Where the user's own choices and keys are. */
export const USER_DIR = path.dirname(USER_CONFIG_PATH);
type Env = Record<string, string | undefined>;

const keysPath = (dir: string) => path.join(dir, "keys.env");

/** Keys saved with `portmind ai key`, and those in the environment, which come first. */
export function readKeys(env: Env = process.env, dir: string = USER_DIR): Env {
  const file = keysPath(dir);
  const saved: Env = existsSync(file) ? parseEnv(readFileSync(file, "utf-8")) : {};
  for (const [name, value] of Object.entries(env)) if (value) saved[name] = value;
  return saved;
}

export interface AiStatus {
  service: AiService;
  ready: boolean;
  /** What to do before it can be used. */
  needs: string | null;
  /** The models to choose from, when the service has no usual one. */
  models: string[];
}

export async function serviceStatus(
  service: AiService,
  keys: Env,
  deps: AskDeps = {},
): Promise<AiStatus> {
  const status = (needs: string | null, models: string[] = []): AiStatus => ({
    service,
    ready: needs === null,
    needs,
    models,
  });
  const { id, keyVariable, model, setup, url } = service;
  if (service.way === "claude-code") {
    return status((await hasClaudeCode(deps)) ? null : (setup ?? ""));
  }
  const key = keyVariable ? keys[keyVariable] : "";
  if (keyVariable && !key) return status(`needs a key: portmind ai key ${id}`);
  // A service with a key and a usual model is asked only when it is needed
  if (keyVariable && model) return status(null);
  const models = await listModels(service, key ?? "", deps);
  if (models === null) return status(setup ?? `${url} does not answer, or needs a key`);
  if (model) return status(null, models);
  if (models.length === 0) return status(setup ?? "has no models");
  return status(null, models);
}

/** The status of every service at once. */
export function allStatuses(
  config: PortmindConfig,
  keys: Env = readKeys(),
  deps: AskDeps = {},
): Promise<AiStatus[]> {
  return Promise.all(listServices(config).map((service) => serviceStatus(service, keys, deps)));
}

/** The chosen service, ready to be asked: with its key and its model. */
export async function readyService(
  config: PortmindConfig,
  keys: Env,
  deps: AskDeps = {},
): Promise<{ service: AiService; key: string }> {
  const service = chosenService(config);
  const { ready, needs, models } = await serviceStatus(service, keys, deps);
  if (!ready) throw new ConfigError(`${service.id} is not ready: ${needs}`);
  const key = (service.keyVariable && keys[service.keyVariable]) || "";
  if (service.model) return { service, key };
  const [only, ...others] = models;
  if (!only || others.length > 0) {
    const names = models.map((name) => `${service.id}/${name}`).join(", ");
    throw new ConfigError(`${service.id} has many models. Name one: ${names}`);
  }
  return { service: chosenService({ ...config, ai: { ...config.ai, model: only } }), key };
}

/** Changes the user's config file and keeps the rest of it, comments included. */
async function changeUserConfig(
  dir: string,
  change: (set: (keys: string[], value: unknown) => void) => void,
): Promise<string> {
  const file = path.join(dir, "config.yaml");
  const before = await readFile(file, "utf-8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "";
    throw new ConfigError(`could not read ${file}: ${error.message}`);
  });
  const doc = parseDocument(before);
  if (doc.errors[0]) throw new ConfigError(`invalid YAML in ${file}: ${doc.errors[0].message}`);
  change((keys, value) => {
    // A name without a value, such as "ai:", is null and can hold nothing before this
    for (let i = 1; i < keys.length; i++) {
      const parent = keys.slice(0, i);
      if (doc.getIn(parent) === null) doc.setIn(parent, doc.createNode({}));
    }
    doc.setIn(keys, value);
  });
  await mkdir(dir, { recursive: true });
  await writeFile(file, doc.toString());
  return file;
}

/** Turns AI on with this service and model. */
export const saveChoice = (service: AiService, dir: string = USER_DIR): Promise<string> =>
  changeUserConfig(dir, (set) => {
    set(["ai", "enabled"], true);
    set(["ai", "provider"], service.id);
    set(["ai", "model"], service.model ?? null);
  });

export const turnOff = (dir: string = USER_DIR): Promise<string> =>
  changeUserConfig(dir, (set) => set(["ai", "enabled"], false));

/** Adds a service that has the same interface as OpenAI. */
export async function addService(
  config: PortmindConfig,
  added: { id: string; url: string; model?: string | undefined },
  dir: string = USER_DIR,
): Promise<string> {
  const { id, model } = added;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id) || id === "none" || id === "anthropic") {
    throw new ConfigError(`"${id}" cannot be a name. Use small letters, numbers and dashes.`);
  }
  if (listServices(config).some((service) => service.id === id)) {
    throw new ConfigError(`${id} is already there. Choose another name.`);
  }
  if (!isSafeAddress(added.url)) {
    throw new ConfigError(
      "The address must be https, or http on this computer, for example http://localhost:1234/v1",
    );
  }
  return changeUserConfig(dir, (set) => {
    set(["ai", "services", id, "url"], added.url.replace(/\/+$/, ""));
    if (model) set(["ai", "services", id, "model"], model);
  });
}

/** Keeps a key in a file that only the user can read. */
export async function saveKey(
  service: AiService,
  key: string,
  dir: string = USER_DIR,
): Promise<string> {
  if (!/^[\w.+/=:~-]{8,}$/.test(key)) {
    throw new ConfigError("That is not a key. Nothing was saved.");
  }
  const variable =
    service.keyVariable ?? `${service.id.toUpperCase().replaceAll("-", "_")}_API_KEY`;
  if (!service.keyVariable) {
    await changeUserConfig(dir, (set) => {
      set(["ai", "services", service.id, "key_variable"], variable);
    });
  }
  const file = keysPath(dir);
  const keys = { ...readKeys({}, dir), [variable]: key };
  const lines = Object.entries(keys).map(([name, value]) => `${name}="${value}"\n`);
  await mkdir(dir, { recursive: true });
  await writeFile(file, lines.join(""), { mode: 0o600 });
  await chmod(file, 0o600);
  return file;
}
