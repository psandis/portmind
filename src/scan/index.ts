import type { PortmindConfig } from "../config.js";
import { applyHistory } from "../history.js";
import { applyKnownPorts, buildKnownPortsIndex } from "../knownPorts/lookup.js";
import type { PortEntry } from "../types.js";
import { noteFor } from "./describe.js";
import { type ContainersByPort, listContainers } from "./docker.js";
import { applyEnrichment, enrichProcesses } from "./enrichProcess.js";
import { scanLocalPorts } from "./scanner.js";

/**
 * The full scan: listening sockets, the details of their processes, Docker
 * containers, known services, and what is usual on each port.
 */
export async function scanPorts(config: PortmindConfig): Promise<PortEntry[]> {
  const [bare, containers, knownPorts] = await Promise.all([
    scanLocalPorts(config.scan),
    config.scan.docker ? listContainers() : (new Map() as ContainersByPort),
    buildKnownPortsIndex(config.knownPorts),
  ]);
  const pids = bare.flatMap(({ pid }) => pid ?? []);
  const { details, cwds } = await enrichProcesses(pids);
  const entries = applyEnrichment(bare, details, cwds).map((entry) => ({
    ...entry,
    docker: containers.get(`${entry.protocol}:${entry.port}`) ?? null,
  }));
  const described = applyKnownPorts(entries, knownPorts).map((entry) => ({
    ...entry,
    note: noteFor(entry),
  }));
  return applyHistory(described, config.history);
}
