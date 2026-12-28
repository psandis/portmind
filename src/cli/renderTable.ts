import type { PortEntry } from "../types.js";
import { plain } from "./plain.js";

const COLUMNS = ["PORT", "PROTO", "PROCESS", "PID", "ACCESS", "DOCKER", "USUAL", "NOTE"] as const;

export function renderTable(entries: PortEntry[]): string {
  if (entries.length === 0) {
    return "No listening ports found.";
  }

  const rows = entries.map((entry) => [
    String(entry.port),
    entry.protocol,
    plain(entry.processName ?? "-"),
    entry.pid !== null ? String(entry.pid) : "-",
    entry.exposed ? "network" : "local",
    entry.docker?.containerName ?? "-",
    usualText(entry.history),
    plain(entry.note ?? "-"),
  ]);

  const widths = COLUMNS.map((col, i) =>
    Math.max(col.length, ...rows.map((row) => (row[i] ?? "").length)),
  );

  const formatRow = (cells: string[]) =>
    cells
      .map((cell, i) => cell.padEnd(widths[i] ?? 0))
      .join("  ")
      .trimEnd();

  return [formatRow([...COLUMNS]), ...rows.map(formatRow)].join("\n");
}

/** "-" until the port has been seen on enough days to tell. */
function usualText({ usual, usualOccupant }: PortEntry["history"]): string {
  if (usualOccupant === null) return "-";
  return usual ? "yes" : "NO";
}
