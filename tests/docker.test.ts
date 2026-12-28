import { describe, expect, it } from "vitest";
import { parseDockerPs } from "../src/scan/docker.js";

const row = (Names: string, Ports: string) =>
  JSON.stringify({ ID: `id-${Names}`, Names, Image: "postgres:16", Ports });

describe("parseDockerPs", () => {
  it("finds the container of each port that is open on this computer", () => {
    const found = parseDockerPs(
      [
        row("db", "0.0.0.0:5433->5432/tcp, [::]:5433->5432/tcp"),
        row("many", "127.0.0.1:3000-3002->3000-3002/tcp, 0.0.0.0:53->53/udp"),
        row("closed", "6379/tcp"),
        "not json",
        "",
      ].join("\n"),
    );
    expect([...found.keys()].sort()).toEqual([
      "tcp:3000",
      "tcp:3001",
      "tcp:3002",
      "tcp:5433",
      "udp:53",
    ]);
    expect(found.get("tcp:5433")).toEqual({
      containerId: "id-db",
      containerName: "db",
      image: "postgres:16",
    });
  });
});
