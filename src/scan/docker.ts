import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { PortEntry } from "../types.js";

const execFileAsync = promisify(execFile);
const TIMEOUT_MS = 3_000;

export type Container = NonNullable<PortEntry["docker"]>;
/** key: "tcp:5432", the port on this computer */
export type ContainersByPort = Map<string, Container>;

/** Reads `docker ps --format '{{json .}}'`: one container on each line. */
export function parseDockerPs(output: string): ContainersByPort {
  const found: ContainersByPort = new Map();
  for (const line of output.split("\n")) {
    if (!line.trim()) continue;
    let row: { ID?: string; Names?: string; Image?: string; Ports?: string };
    try {
      row = JSON.parse(line);
    } catch {
      continue;
    }
    const container = {
      containerId: row.ID ?? "",
      containerName: row.Names?.split(",")[0] ?? "",
      image: row.Image ?? "",
    };
    // "0.0.0.0:5432->5432/tcp, [::]:3000-3001->3000-3001/tcp, 6379/tcp": the last one is not open here
    for (const [, first, last, protocol] of (row.Ports ?? "").matchAll(
      /:(\d+)(?:-(\d+))?->[\d-]+\/(tcp|udp)/g,
    )) {
      for (let port = Number(first); port <= Number(last ?? first); port++) {
        found.set(`${protocol}:${port}`, container);
      }
    }
  }
  return found;
}

/** The running containers. None when Docker is not installed or does not answer. */
export async function listContainers(): Promise<ContainersByPort> {
  try {
    const { stdout } = await execFileAsync("docker", ["ps", "--format", "{{json .}}"], {
      timeout: TIMEOUT_MS,
    });
    return parseDockerPs(stdout);
  } catch {
    return new Map();
  }
}

export async function stopContainer(id: string): Promise<void> {
  await execFileAsync("docker", ["stop", "--", id], { timeout: 60_000 });
}
