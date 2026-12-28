#!/usr/bin/env node
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { Command } from "commander";
import { explainPort } from "../ai/explain.js";
import { ConfigError, loadConfig, resolveConfigPaths } from "../configLoader.js";
import { PortHistory } from "../history.js";
import { scanPorts } from "../scan/index.js";
import type { PortEntry } from "../types.js";
import { createWebServer } from "../web/server.js";
import { addAiCommand, nameOf, withChoice } from "./aiCommand.js";
import { type FreeOptions, freePort } from "./freeCommand.js";
import { plain } from "./plain.js";
import { renderTable } from "./renderTable.js";

const { version } = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf-8"),
) as { version: string };
const program = new Command();

program
  .name("portmind")
  .description("Shows what is listening on the ports of your computer")
  .version(version);

interface ListOptions {
  range?: string;
  dockerOnly?: boolean;
  unusual?: boolean;
  exposed?: boolean;
  json?: boolean;
}

program
  .command("list")
  .description("List all listening ports on localhost")
  .option("--range <range>", "filter by port range, e.g. 3000-9000")
  .option("--docker-only", "only show Docker-backed ports")
  .option("--unusual", "only show ports with something else than usual")
  .option("--exposed", "only show ports that other computers can reach")
  .option("--json", "output machine-readable JSON")
  .action(async (options: ListOptions) => {
    try {
      const range = parseRange(options.range);
      const config = await loadConfig();
      let entries = await scanPorts(config);

      if (range) {
        entries = entries.filter((e) => e.port >= range.min && e.port <= range.max);
      }
      if (options.dockerOnly) {
        entries = entries.filter((e) => e.docker !== null);
      }
      if (options.unusual) {
        entries = entries.filter((e) => !e.history.usual);
      }
      if (options.exposed) {
        entries = entries.filter((e) => e.exposed);
      }

      entries.sort((a, b) => a.port - b.port);

      if (options.json) {
        console.log(JSON.stringify(entries satisfies PortEntry[], null, 2));
      } else {
        console.log(renderTable(entries));
      }
    } catch (error) {
      if (error instanceof ConfigError) {
        console.error(`portmind list: config error - ${error.message}`);
        process.exitCode = 2;
      } else {
        console.error(`portmind list: scan failed - ${(error as Error).message}`);
        process.exitCode = 1;
      }
    }
  });

program
  .command("free")
  .description("Stop what listens on a TCP port. Shows it and asks first")
  .argument("<port>", "port number to free")
  .option("--yes", "do not ask")
  .option("--force", "make it stop if it does not do so when asked")
  .action(async (portArg: string, options: FreeOptions) => {
    const port = parsePort("free", portArg);
    if (port === null) return;
    try {
      process.exitCode = await freePort(port, options);
    } catch (error) {
      console.error(`portmind free: ${(error as Error).message}`);
      process.exitCode = error instanceof ConfigError ? 2 : 1;
    }
  });

program
  .command("history")
  .description("Show what has been on a port")
  .argument("<port>", "port number")
  .action(async (portArg: string) => {
    const port = parsePort("history", portArg);
    if (port === null) return;
    try {
      const { history } = await loadConfig();
      const past = new PortHistory(history);
      const found = past.occupants(port);
      past.close();
      if (found.length === 0) console.log(`Nothing has been seen on port ${port}.`);
      for (const { protocol, occupant, days, firstSeen, lastSeen } of found) {
        const count = `${days} ${days === 1 ? "day" : "days"}`.padEnd(9);
        console.log(`${protocol}  ${count} ${firstSeen} - ${lastSeen}  ${plain(occupant)}`);
      }
    } catch (error) {
      console.error(`portmind history: ${(error as Error).message}`);
      process.exitCode = error instanceof ConfigError ? 2 : 1;
    }
  });

interface WebOptions {
  port: string;
  open: boolean;
}

program
  .command("web")
  .description("Start the local web dashboard")
  .option("--port <port>", "port for the dashboard itself", "4400")
  .option("--no-open", "don't open the browser automatically")
  .action((options: WebOptions) => {
    const port = parsePort("web", options.port);
    if (port === null) return;

    const url = `http://127.0.0.1:${port}`;
    const server = createWebServer({ port });
    server.once("error", (error: NodeJS.ErrnoException) => {
      const reason =
        error.code === "EADDRINUSE"
          ? `port ${port} is already in use, choose another with --port`
          : error.message;
      console.error(`portmind web: could not start - ${reason}`);
      process.exitCode = 1;
    });
    server.once("listening", () => {
      console.log(`portmind web: dashboard running at ${url}`);
      if (options.open) openBrowser(url);
    });
  });

program
  .command("explain")
  .description("Explain with AI what is on a port")
  .argument("<port>", "port number to explain")
  .option("--ai <service[/model]>", "use this AI for this question")
  .action(async (portArg: string, options: { ai?: string }) => {
    const port = parsePort("explain", portArg);
    if (port === null) return;

    try {
      const loaded = await loadConfig();
      const resolvedConfig = options.ai ? withChoice(loaded, options.ai) : loaded;
      const entries = await scanPorts(resolvedConfig);
      const entry = entries.find((e) => e.port === port);
      if (!entry) {
        console.error(`portmind explain: nothing is currently listening on port ${port}`);
        process.exitCode = 1;
        return;
      }

      const explanation = await explainPort(entry, resolvedConfig, {
        onAsk: (service) => {
          console.error(`Asking ${nameOf(service)}. Data goes to: ${service.receiver}`);
        },
      });
      console.log(explanation);
    } catch (error) {
      if (error instanceof ConfigError) {
        console.error(`portmind explain: ${error.message}`);
        process.exitCode = 2;
      } else {
        console.error(`portmind explain: failed - ${(error as Error).message}`);
        process.exitCode = 1;
      }
    }
  });

addAiCommand(program);

const config = program.command("config").description("Inspect resolved portmind configuration");

config
  .command("show")
  .description("Print the resolved config (defaults + user + project merged)")
  .action(async () => {
    try {
      const resolved = await loadConfig();
      console.log(JSON.stringify(resolved, null, 2));
    } catch (error) {
      console.error(`portmind config show: ${(error as Error).message}`);
      process.exitCode = 2;
    }
  });

config
  .command("path")
  .description("Print the path(s) to the active config file(s) and whether they exist")
  .action(async () => {
    try {
      const paths = await resolveConfigPaths();
      console.log(`user:    ${paths.user}${paths.userExists ? "" : " (not found)"}`);
      console.log(`project: ${paths.project}${paths.projectExists ? "" : " (not found)"}`);
    } catch (error) {
      console.error(`portmind config path: ${(error as Error).message}`);
      process.exitCode = 2;
    }
  });

function parsePort(command: string, text: string): number | null {
  const port = /^\d+$/.test(text) ? Number(text) : 0;
  if (port >= 1 && port <= 65535) return port;
  console.error(`portmind ${command}: invalid port "${text}"`);
  process.exitCode = 2;
  return null;
}

function openBrowser(url: string): void {
  const opener = process.platform === "darwin" ? "open" : "xdg-open";
  execFile(opener, [url], (error) => {
    if (error) {
      console.error(`portmind web: could not open browser automatically (${error.message})`);
    }
  });
}

function parseRange(range: string | undefined): { min: number; max: number } | null {
  if (!range) return null;
  const match = range.match(/^(\d+)-(\d+)$/);
  if (!match) {
    throw new Error(`invalid --range "${range}", expected format like 3000-9000`);
  }
  const min = Number.parseInt(match[1] as string, 10);
  const max = Number.parseInt(match[2] as string, 10);
  if (min > max) {
    throw new Error(`invalid --range "${range}", min must be <= max`);
  }
  return { min, max };
}

program.parseAsync(process.argv);
