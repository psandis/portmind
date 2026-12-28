import { createInterface } from "node:readline/promises";
import type { PortmindConfig } from "../config.js";
import { loadConfig } from "../configLoader.js";
import { listenersOn, stopListener } from "../free.js";
import type { PortEntry } from "../types.js";
import { plain } from "./plain.js";

export interface FreeOptions {
  yes?: boolean;
  force?: boolean;
}

/** Stops what listens on a port, after asking. Returns the exit code. */
export async function freePort(port: number, options: FreeOptions): Promise<number> {
  const config = await loadConfig();
  const listeners = await listenersOn(port, config);
  if (listeners.length === 0) {
    console.log(`Port ${port} is free.`);
    return 0;
  }
  for (const listener of listeners) console.log(describe(listener));

  if (!options.yes) {
    if (!process.stdin.isTTY) {
      console.error("portmind free: nobody to ask. Add --yes to stop it without asking");
      return 2;
    }
    if (!(await confirm(listeners.length > 1 ? "Stop all of these?" : "Stop it?"))) return 1;
  }

  for (const listener of listeners) {
    if (!(await stop(listener, config, options))) {
      console.error(`portmind free: ${nameOf(listener)} did not stop. Use --force`);
      return 1;
    }
  }

  const [next] = await listenersOn(port, config);
  if (next) {
    console.error(`portmind free: port ${port} was taken again by ${nameOf(next)}`);
    return 1;
  }
  console.log(`Port ${port} is free.`);
  return 0;
}

async function stop(
  listener: PortEntry,
  config: PortmindConfig,
  { yes, force }: FreeOptions,
): Promise<boolean> {
  if (await stopListener(listener, config)) return true;
  const really =
    force ||
    (!yes && (await confirm(`${nameOf(listener)} did not stop. Force it? Unsaved data is lost`)));
  return really ? stopListener(listener, config, true) : false;
}

const nameOf = ({ docker, processName, pid }: PortEntry): string =>
  docker ? `container ${docker.containerName}` : `${plain(processName ?? "process")} (${pid})`;

function describe(entry: PortEntry): string {
  const lines = [`Port ${entry.port}: ${nameOf(entry)}`];
  if (entry.docker) lines.push(`  image    ${entry.docker.image}`);
  else {
    if (entry.cmdline) lines.push(`  command  ${plain(entry.cmdline)}`);
    if (entry.cwd) lines.push(`  folder   ${plain(entry.cwd)}`);
    if (entry.startedAt) lines.push(`  started  ${new Date(entry.startedAt).toLocaleString()}`);
  }
  return lines.join("\n");
}

async function confirm(question: string): Promise<boolean> {
  const reader = createInterface({ input: process.stdin, output: process.stderr });
  const closed = new Promise<string>((resolve) => reader.once("close", () => resolve("")));
  try {
    const answer = await Promise.race([reader.question(`${question} [y/N] `), closed]);
    return /^y(es)?$/i.test(answer.trim());
  } finally {
    reader.close();
  }
}
