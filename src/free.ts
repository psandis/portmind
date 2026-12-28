import { setTimeout as sleep } from "node:timers/promises";
import type { PortmindConfig } from "./config.js";
import { stopContainer } from "./scan/docker.js";
import { scanPorts } from "./scan/index.js";
import { scanLocalPorts } from "./scan/scanner.js";
import type { PortEntry } from "./types.js";

const WAIT_MS = 5_000;
const STEP_MS = 250;

/** What listens on a TCP port, each process once. */
export async function listenersOn(port: number, config: PortmindConfig): Promise<PortEntry[]> {
  // Looking for something to stop is not a reason to remember it
  const quiet = {
    ...config,
    scan: { ...config.scan, includeUdp: false },
    history: { ...config.history, enabled: false },
  };
  const found = (await scanPorts(quiet)).filter((entry) => entry.port === port);
  return [
    ...new Map(found.map((entry) => [entry.docker?.containerId ?? entry.pid, entry])).values(),
  ];
}

/** The same process, and not a new one that has got the same number. */
const isSame = (a: PortEntry, b: PortEntry) =>
  a.docker?.containerId === b.docker?.containerId &&
  (a.docker !== null || (a.pid === b.pid && a.startedAt === b.startedAt));

/**
 * Asks the listener to stop, or with `force` makes it. Returns false when it
 * still listens after a while. Looks first that it is still the one that the
 * user has seen.
 */
export async function stopListener(
  listener: PortEntry,
  config: PortmindConfig,
  force = false,
): Promise<boolean> {
  const now = await listenersOn(listener.port, config);
  if (!now.some((entry) => isSame(entry, listener))) return true;

  if (listener.docker) {
    await stopContainer(listener.docker.containerId);
    return true;
  }
  const { pid, port } = listener;
  if (pid === null || pid <= 1) throw new Error("the process is not known");
  try {
    process.kill(pid, force ? "SIGKILL" : "SIGTERM");
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "ESRCH") return true;
    if (code === "EPERM") throw new Error(`process ${pid} belongs to another user`);
    throw error;
  }
  for (let waited = 0; waited < WAIT_MS; waited += STEP_MS) {
    await sleep(STEP_MS);
    const left = await scanLocalPorts({ includeUdp: false });
    if (!left.some((entry) => entry.port === port && entry.pid === pid)) return true;
  }
  return false;
}
