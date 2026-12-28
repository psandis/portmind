/**
 * The config and its defaults. Resolution order, the last one wins: these
 * defaults, ~/.portmind/config.yaml, ./.portmind.yaml (see configLoader.ts).
 */
export interface PortmindConfig {
  scan: {
    includeUdp: boolean;
    docker: boolean;
  };
  knownPorts: {
    source: "iana" | "custom" | "both";
    customDbPath: string | null;
  };
  history: {
    enabled: boolean;
    dbPath: string;
    retentionDays: number;
  };
  ai: {
    enabled: boolean;
    /** A service of data/ai-services.json, one of `services`, or "none". */
    provider: string;
    /** null: the usual model of the service. */
    model: string | null;
    /** Services that the user has added or changed. */
    services: Record<string, AiServiceConfig>;
    fieldsSent: AiField[];
  };
}

export interface AiServiceConfig {
  url?: string;
  model?: string;
  /** The environment variable that has the key. */
  keyVariable?: string;
}

export type AiField = "process_name" | "cmdline" | "port" | "protocol" | "docker_image";

export const DEFAULT_CONFIG: PortmindConfig = {
  scan: {
    includeUdp: true,
    docker: true,
  },
  knownPorts: {
    source: "iana",
    customDbPath: null,
  },
  history: {
    enabled: true,
    dbPath: "~/.portmind/portmind.db",
    retentionDays: 180,
  },
  ai: {
    enabled: false,
    provider: "claude",
    model: null,
    services: {},
    fieldsSent: ["process_name", "cmdline", "port", "protocol", "docker_image"],
  },
};
