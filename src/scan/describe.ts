import type { PortEntry } from "../types.js";

/** Whether an address can be reached only from this computer. */
export const isLoopback = (address: string): boolean =>
  /^(127\.|::1$|::ffff:127\.|localhost$)/i.test(address) || address.endsWith("%lo0");

/**
 * Port numbers are registered for a service, but any program may use them. A
 * registered service is believed only when the process or the Docker image has
 * its name: "postgres" on a port of "postgresql", "mysqld" on one of "mysql".
 */
export function looksLike(service: string, entry: PortEntry): boolean {
  const name = service.toLowerCase();
  const image = entry.docker?.image.split("/").at(-1)?.split(":")[0];
  return [entry.processName, image].some((one) => {
    const other = one?.toLowerCase() ?? "";
    return (
      Math.min(name.length, other.length) >= 3 && (name.startsWith(other) || other.startsWith(name))
    );
  });
}

export function noteFor({ knownService, docker, cwd }: PortEntry): string | null {
  if (knownService?.source === "custom") return knownService.description;
  if (knownService?.matchesProcess) return knownService.description;
  if (docker) return docker.image;
  return cwd && cwd !== "/" ? cwd : null;
}
