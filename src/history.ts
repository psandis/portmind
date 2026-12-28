import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type { PortmindConfig } from "./config.js";
import { expandHome } from "./expandHome.js";
import type { PortEntry } from "./types.js";

/** Something seen on this many days is usual. */
const USUAL_DAYS = 3;
/** The system gives ports from here up to any program for a moment. They are not remembered. */
const FIRST_TEMPORARY_PORT = 49_152;
const DAY_MS = 86_400_000;

export interface Occupant {
  protocol: "tcp" | "udp";
  occupant: string;
  days: number;
  firstSeen: string;
  lastSeen: string;
}

/** Who is on the port. The same program in another folder is another occupant. */
export function occupantOf({ docker, processName, cwd }: PortEntry): string {
  if (docker) return `${docker.containerName} (Docker)`;
  const name = processName ?? "unknown";
  return cwd && cwd !== "/" ? `${name} in ${cwd}` : name;
}

const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Remembers for each day who was on which port. */
export class PortHistory {
  private db: Database.Database;

  constructor(config: PortmindConfig["history"]) {
    const file = expandHome(config.dbPath);
    mkdirSync(path.dirname(file), { recursive: true });
    this.db = new Database(file);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS port_days (
        protocol TEXT NOT NULL,
        port INTEGER NOT NULL,
        occupant TEXT NOT NULL,
        day TEXT NOT NULL,
        PRIMARY KEY (protocol, port, occupant, day)
      )
    `);
  }

  /** Marks these ports as seen today, and forgets what is older than the config says. */
  record(entries: PortEntry[], retentionDays: number, now = Date.now()): void {
    const add = this.db.prepare(
      "INSERT OR IGNORE INTO port_days (protocol, port, occupant, day) VALUES (?, ?, ?, ?)",
    );
    this.db.transaction(() => {
      for (const entry of entries) {
        if (entry.port >= FIRST_TEMPORARY_PORT) continue;
        add.run(entry.protocol, entry.port, occupantOf(entry), dayOf(now));
      }
      this.db
        .prepare("DELETE FROM port_days WHERE day < ?")
        .run(dayOf(now - retentionDays * DAY_MS));
    })();
  }

  /** Who has been on the port, the most usual first. */
  occupants(port: number): Occupant[] {
    return this.db
      .prepare(
        `SELECT protocol, occupant, COUNT(*) AS days, MIN(day) AS firstSeen, MAX(day) AS lastSeen
         FROM port_days WHERE port = ? GROUP BY protocol, occupant
         ORDER BY days DESC, lastSeen DESC`,
      )
      .all(port) as Occupant[];
  }

  compare(entry: PortEntry): PortEntry["history"] {
    const seen = this.occupants(entry.port).filter(({ protocol }) => protocol === entry.protocol);
    const current = seen.find(({ occupant }) => occupant === occupantOf(entry));
    const usual = seen.filter(({ days }) => days >= USUAL_DAYS);
    return {
      usual: usual.length === 0 || (current !== undefined && usual.includes(current)),
      observationCount: current?.days ?? 0,
      firstSeen: current?.firstSeen ?? null,
      usualOccupant: usual[0]?.occupant ?? null,
    };
  }

  close(): void {
    this.db.close();
  }
}

/** Records the entries and tells of each whether it is the usual one. */
export function applyHistory(
  entries: PortEntry[],
  config: PortmindConfig["history"],
  now = Date.now(),
): PortEntry[] {
  if (!config.enabled) return entries;
  let history: PortHistory | undefined;
  try {
    history = new PortHistory(config);
    history.record(entries, config.retentionDays, now);
    return entries.map((entry) => ({
      ...entry,
      history: (history as PortHistory).compare(entry),
    }));
  } catch {
    // The list of ports is worth showing also when the history cannot be read or written
    return entries;
  } finally {
    history?.close();
  }
}
