/**
 * Core data shape shared by the CLI and the web page. Defined once here;
 * they must render this type, never define their own shape.
 */
export interface PortEntry {
  host: string;
  port: number;
  protocol: "tcp" | "udp";
  bindAddress: string;
  /** Listens also to other computers, not only to this one. A firewall may still block them. */
  exposed: boolean;
  pid: number | null;
  processName: string | null;
  cmdline: string | null;
  cwd: string | null;
  startedAt: string | null;
  docker: {
    containerId: string;
    containerName: string;
    image: string;
  } | null;
  knownService: {
    name: string;
    description: string;
    source: "iana" | "custom";
    /** false: registered for the port number, but the process looks like something else. */
    matchesProcess: boolean;
  } | null;
  /** What the port is for, in short, as far as it is known. */
  note: string | null;
  history: {
    /** false only when the port has a usual occupant and this is another one. */
    usual: boolean;
    /** Days on which this occupant has been seen here. */
    observationCount: number;
    firstSeen: string | null;
    /** null: not seen on enough days to tell. */
    usualOccupant: string | null;
  };
  aiExplanation: string | null;
}
