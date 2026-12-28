# portmind

[![npm version](https://img.shields.io/npm/v/portmind-cli.svg)](https://www.npmjs.com/package/portmind-cli)
[![node](https://img.shields.io/badge/node-%3E%3D22-brightgreen)](https://nodejs.org)
[![license](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)

Shows what is listening on the ports of your computer, and frees a port when you need it.

- each port with its process, command line, folder, start time and Docker container
- which ports other computers can reach
- what is usually on a port, and when something else has taken it
- stops what is on a port, after asking
- explains a port with the AI of your choice, off until you turn it on
- in the terminal or on a local web page

```
PORT  PROTO  PROCESS   PID    ACCESS   DOCKER  USUAL  NOTE
3000  tcp    node      41822  local    -       NO     /Users/you/Projects/other-app
5432  tcp    postgres  1758   local    -       yes    PostgreSQL Database
6379  tcp    docker    2210   network  cache   yes    redis:7
```

## Install

Requires Node 22 or newer, macOS or Linux, and `lsof`.

```bash
npm install -g portmind-cli
```

## Use

| Command | What it does |
|---|---|
| `portmind list` | lists the ports |
| `portmind free 3000` | shows what is on the port, asks, and stops it |
| `portmind history 3000` | shows what has been on the port, and on how many days |
| `portmind explain 3000` | explains the port with AI |
| `portmind web` | opens the web page, http://127.0.0.1:4400 |

| Option | |
|---|---|
| `list --range 3000-9000` | only these ports |
| `list --exposed` | only ports that other computers can reach |
| `list --unusual` | only ports with something else than usual |
| `list --docker-only` | only ports of Docker containers |
| `list --json` | for scripts |
| `free 3000 --yes` | without asking |
| `free 3000 --force` | also when the process does not stop when asked. Unsaved data is lost |
| `web --port 4401` | the web page on another port |
| `web --no-open` | without opening the browser |

**ACCESS** is `network` when the program listens to other computers too. A firewall may still block them.

**USUAL** is `yes` or `NO` after something has been on the port on three days, and `-` before that. The same program in another folder counts as another one.

**NOTE** is the registered service of the port when the process looks like it, otherwise the Docker image or the folder.

Exit codes: `0` success, `1` failure, `2` config error or a question that nobody can answer.

## Choose the AI

Do one row once. After that `portmind explain <port>` and the button on the web page use it.

For example, OpenAI:

```bash
portmind ai key openai      # asks for the key and saves it
portmind ai use openai      # turns it on
portmind explain 3000       # explains port 3000
```

| AI | Do this |
|---|---|
| **Claude Code** | Install [Claude Code](https://claude.com/claude-code) and sign in, then `portmind ai use claude-code` |
| **Claude** | [Make a key](https://platform.claude.com/settings/keys), then `portmind ai key claude` and `portmind ai use claude` |
| **OpenAI** | [Make a key](https://platform.openai.com/api-keys), then `portmind ai key openai` and `portmind ai use openai` |
| **Gemini** | [Make a key](https://aistudio.google.com/apikey), then `portmind ai key gemini` and `portmind ai use gemini` |
| **Grok** | [Make a key](https://console.x.ai), then `portmind ai key grok` and `portmind ai use grok` |
| **Ollama**, on your own computer | Start [Ollama](https://ollama.com), `ollama pull <model>`, then `portmind ai use ollama/<model>` |
| **Any other** | [Add your own](#add-your-own) |

| Command | What it does |
|---|---|
| `portmind ai` | shows the services and what each still needs |
| `portmind ai use openai/<model>` | uses another model of the service |
| `portmind explain 5432 --ai gemini` | uses another AI for one question |
| `portmind ai off` | turns AI off |

Keys are saved in `~/.portmind/keys.env`, which only you can read. The variables `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` and `XAI_API_KEY` are used if they are set. To remove a key, delete its line from the file.

### Add your own

Any service or server with the same interface as OpenAI can be added with a name, its base URL and a model:

```bash
portmind ai add my-service https://api.example.com/v1 name-of-the-model
portmind ai key my-service       # if it needs a key
portmind ai use my-service
```

A server on your own computer, such as LM Studio:

```bash
portmind ai add lmstudio http://localhost:1234/v1
portmind ai use lmstudio
```

## Privacy

- Nothing leaves the computer unless AI is on and you ask for an explanation. With a model on your own computer, nothing leaves it then either.
- A question has the process name, command line, port, protocol and Docker image, and nothing else. `ai.fields_sent` in the config removes any of them.
- Passwords and keys in the command line are hidden before sending. They are recognised by their form, so one in an unusual form is not hidden.
- The same question to the same model is answered from `~/.portmind/portmind.db` without asking again.
- The web page listens on `127.0.0.1` only and rejects requests from other web pages.
- The history of ports is kept in the same file for 180 days. `history.enabled: false` in the config turns it off.

## Config

All of it is optional. `~/.portmind/config.yaml` is for you, `.portmind.yaml` in the current folder is for one project and comes first. `ai.services` is read only from your own file. [portmind.config.example.yaml](./portmind.config.example.yaml) has every key and its default.

```bash
portmind config show   # the config in use
portmind config path   # where the files are
```

Descriptions of ports come from the IANA registry, included in the package. Your own are added like this:

```yaml
known_ports:
  source: both                       # iana, custom or both
  custom_db_path: ~/ports.json       # [{"port": 6379, "protocol": "tcp", "service_name": "redis", "description": "Redis"}]
```

## Development

```bash
pnpm install
pnpm build
pnpm test
pnpm lint
node dist/cli/index.js list
```

```
src/
  cli/          the commands
  scan/         finds ports, processes and Docker containers
  ai/           services, keys and questions
  web/          the server of the web page
  knownPorts/   the registered services
static/         the web page
data/           registered services, AI services
```

## License

[MIT](./LICENSE)
