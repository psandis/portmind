import type { Command } from "commander";
import { type AiService, chosenService, parseChoice } from "../ai/services.js";
import {
  addService,
  allStatuses,
  readKeys,
  readyService,
  saveChoice,
  saveKey,
  turnOff,
} from "../ai/setup.js";
import type { PortmindConfig } from "../config.js";
import { ConfigError, loadConfig } from "../configLoader.js";
import { askSecret } from "./askSecret.js";

/** The config with AI on and this service and model, for one question or to be saved. */
export function withChoice(config: PortmindConfig, choice: string): PortmindConfig {
  return { ...config, ai: { ...config.ai, enabled: true, ...parseChoice(choice) } };
}

export const nameOf = ({ title, model }: AiService): string =>
  model ? `${title} ${model}` : title;

export function addAiCommand(program: Command): void {
  const ai = program.command("ai").description("Choose the AI that explains ports");

  ai.command("list", { isDefault: true })
    .description("Show the services, and what each still needs")
    .action(() => guard("list", list));

  ai.command("use")
    .description("Turn AI on with a service, or a service and its model")
    .argument("<service[/model]>", "for example openai, or ollama/gemma4:12b")
    .action((choice: string) =>
      guard("use", async () => {
        const { service } = await readyService(withChoice(await loadConfig(), choice), readKeys());
        await saveChoice(service);
        console.log(`AI is on: ${nameOf(service)}. Data goes to: ${service.receiver}`);
        console.log("Try it: portmind explain <port>");
      }),
    );

  ai.command("key")
    .description("Save the key of a service. It is asked for and not shown")
    .argument("<service>")
    .action((id: string) =>
      guard("key", async () => {
        const service = chosenService(withChoice(await loadConfig(), id));
        if (service.setup && !service.keyVariable) {
          throw new ConfigError(`${service.id} needs no key`);
        }
        if (service.keyPage) console.error(`Get a key at ${service.keyPage}`);
        const key = await askSecret(`Paste the key of ${service.title} and press Enter: `);
        const file = await saveKey(service, key);
        console.log(`Saved in ${file}, which only you can read.`);
        console.log(`Use it: portmind ai use ${service.id}`);
      }),
    );

  ai.command("add")
    .description("Add a service or a server with the same interface as OpenAI")
    .argument("<name>", "a name of your choice")
    .argument("<address>", "its base URL, for example http://localhost:1234/v1")
    .argument("[model]", "the model to use")
    .action((id: string, url: string, model?: string) =>
      guard("add", async () => {
        await addService(await loadConfig(), { id, url, model });
        console.log(`Added ${id}. If it needs a key: portmind ai key ${id}`);
        console.log(`Use it: portmind ai use ${id}`);
      }),
    );

  ai.command("off")
    .description("Turn AI off")
    .action(() =>
      guard("off", async () => {
        await turnOff();
        console.log("AI is off.");
      }),
    );
}

async function list(): Promise<void> {
  const config = await loadConfig();
  const chosen = config.ai.enabled && config.ai.provider !== "none" ? chosenService(config) : null;
  const rows = (await allStatuses(config)).flatMap(({ service, ready, needs, models }) => {
    const many = !service.model && models.length > 0;
    const names = many ? models.map((model) => `${service.id}/${model}`) : [service.id];
    return names.map((name) => {
      const isChosen =
        service.id === chosen?.id && (!many || name === `${chosen.id}/${chosen.model}`);
      const where = service.local ? "stays on this computer" : `goes to ${service.receiver}`;
      return { name, text: ready ? `ready, data ${where}` : needs, isChosen };
    });
  });
  const width = Math.max(...rows.map(({ name }) => name.length)) + 2;
  for (const { name, text, isChosen } of rows) {
    console.log(`${isChosen ? "*" : " "} ${name.padEnd(width)}${text}`);
  }
  console.log(
    chosen ? `\n* in use: ${nameOf(chosen)}` : "\nAI is off. Turn it on: portmind ai use <service>",
  );
}

async function guard(name: string, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    console.error(`portmind ai ${name}: ${(error as Error).message}`);
    process.exitCode = error instanceof ConfigError ? 2 : 1;
  }
}
