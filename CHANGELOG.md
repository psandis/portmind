# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.4.0] - 2026-12-28

### Added
- Claude Code, Gemini, Grok, Ollama and any service with the same interface as OpenAI, besides Claude and OpenAI.
- `portmind ai` shows the services and what each needs. `portmind ai use`, `key`, `add` and `off` choose a service, save its key, add a service and turn AI off.
- `portmind explain <port> --ai <service[/model]>` for one question.
- `portmind explain` tells which AI is asked and where the data goes.
- `portmind free <port>` shows what is on a port, asks, and stops the process or the Docker container.
- `portmind history <port>` shows what has been on a port.
- Docker containers: the name and the image of the container behind a port.
- USUAL tells when something else than usual is on a port. It is `-` until something has been on the port on three days.
- ACCESS tells which ports other computers can reach, and `portmind list --exposed` shows only them.

### Changed
- `ai.model` is empty by default: each service has its usual model. `ai.provider` is `claude` by default, and `anthropic` still works.
- Room for the answer of Claude is 2000 tokens instead of 300, so that thinking does not use it all.
- Explanations are remembered by the model and everything that was sent, not only by process name and port. Two projects on the same port no longer get the same explanation. Earlier explanations are not used.
- The registered service of a port is shown only when the process looks like it. Before this `rapportd` was shown as "Xserve RAID".
- In JSON, `exposed` and `note` are new, `knownService` has `matchesProcess`, and `riskFlags` is gone.
- One package, `portmind-cli`, instead of three. `portmind-core` and `portmind-web` are part of it and get no new versions.
- README rewritten.

### Removed
- Config keys that had no effect: `scan.interval_seconds`, `scan.ssh_hosts`, `known_ports.refresh_days`, `risk_rules`, `ai.trigger`, `ai.cmdline_sanitization`, `output` and `logging`.

### Security
- The web dashboard shows process names, command lines and paths as plain text. Before this they were inserted as HTML, so a process or a folder with a crafted name could run a script on the page. A Content-Security-Policy now also allows only the page's own script.
- The dashboard server answers only requests addressed to this computer and sent by the dashboard itself. Before this a web page open in the same browser could read the list of ports and command lines (DNS rebinding) or start an AI explanation.
- `POST /api/explain` accepts only JSON of a scanned port, at most 256 kB.
- Command lines are redacted for AI also when the name is in lowercase (`db_password=...`) and when a password is in an address (`postgres://user:password@host`).
- `ai.services` in the `.portmind.yaml` of a project is ignored, so that a project cannot decide where keys are sent.
- A misspelled `ai.provider` is a config error. Before this the data was sent to OpenAI.

### Fixed
- `portmind web` says that the port is in use and exits with code `1`. Before this it said that the dashboard was running and then crashed.
- The explanation cache is closed after each question.
- `~` works in `known_ports.custom_db_path`.
- A missing `lsof` is an error. Before this the list was empty.
- UDP connections to other computers are not listed as listening ports.
- `portmind explain 30x` is an invalid port. Before this it meant port 30.
- The dashboard shows the error when a scan fails.

## [0.3.3] - 2026-12-08

### Changed
- Updated dependencies to their latest versions: better-sqlite3 13.0.3 to 13.2.0, commander 15.0.0 to 15.1.0, yaml 2.9.0 to 2.9.1, @types/node 26.4.1 to 26.6.11, vite 8.2.2 to 8.4.2, vitest 5.0.0 to 5.1.2. `pnpm audit` reports no known vulnerabilities (was 17).
- Default AI model is now `claude-sonnet-5-5` (was `claude-sonnet-4-6`), also in `portmind.config.example.yaml` and the README.
- `@biomejs/biome` 2.6.10 is now a dev dependency, `biome.json` is in the Biome 2 format and checks `packages/*/src` and `packages/*/tests`. Before this `pnpm lint` could not run because Biome was not installed. Formatting of the sources was fixed by Biome, no behavior changed.
- `onlyBuiltDependencies` in the root `package.json` stops pnpm 9 from compiling better-sqlite3, which ships prebuilt binaries.

## [0.3.2] - 2026-09-06

### Changed
- **Renamed all packages from the `@portmind/*` npm scope to unscoped names**: `@portmind/core` -> `portmind-core`, `@portmind/cli` -> `portmind-cli`, `@portmind/web` -> `portmind-web`. The `@portmind` scope was never actually available to publish under - npm scoped names require the scope itself to be an owned npm username or organization, and no `portmind` organization existed under the publishing account. Renaming to unscoped names (same pattern already working for `portmind-monorepo`) avoids a dependency on creating and administering a separate npm organization just to publish. The CLI's `portmind` command name is unaffected - only the npm package names changed, not the `bin` entry.
- All imports (`from "@portmind/core"` etc.), `package.json` dependency references, and README mentions updated to match.
- **`portmind-core@0.3.2`, `portmind-web@0.3.2`, and `portmind-cli@0.3.2` published to npm.** `npm install -g portmind-cli` now gives a real, working `portmind` command - confirmed via a live global install (`portmind --version`, `portmind list` both verified working). README's Install section and npm badge updated to point at `portmind-cli` instead of the no-op `portmind-monorepo`, and a "Packages" section added explaining which of the four published packages to actually install.

## [0.3.1] - 2026-09-06

### Added
- `@portmind/core`: AI `explain` feature - provider abstraction for Anthropic (`/v1/messages`) and OpenAI (`/v1/chat/completions`), selected via `ai.provider` config with no code changes needed to switch; explicit field allowlist enforcement (`buildExplainPayload`, only sends fields named in `ai.fields_sent`); cmdline secret/token redaction (`sanitizeCmdline`) before anything is sent; SQLite response cache (`ai_explanations` table) keyed by `(process_name, port)` so repeat queries don't re-call the API.
- `@portmind/cli`: `portmind explain <port>` - opt-in, requires `ai.enabled: true` and an API key in `ANTHROPIC_API_KEY`/`OPENAI_API_KEY`; fails with a clear config error (exit code `2`) rather than doing nothing if unconfigured.
- `@portmind/web`: `POST /api/explain` endpoint; the dashboard's "Explain with AI" button now makes a real request instead of showing a disabled placeholder.
- Web dashboard UX fixes: sticky header (title, filter toolbar, and column labels stay pinned while scrolling a long port list) and the detail panel is now a fixed slide-in panel from the right edge with a dimmed overlay, appearing instantly regardless of scroll position, instead of a block at the bottom of the page requiring a scroll to find. The panel now shows "Service name" and "Description" as two separate labeled fields.
- Vitest coverage: cmdline sanitization patterns, allowlist field selection, provider request-shape verification (mocked `fetch`, exact URL/headers/body per each provider's documented API), cache get/set/overwrite, and the full `explainPort` orchestration (disabled, missing key, cache hit, cache miss - all mocked).

### Known limitations
- **AI explain has not been tested against a real API key.** Every test mocks the HTTP layer; the request shapes match each provider's documented API as of this writing, but end-to-end correctness against the actual Anthropic/OpenAI services is unverified.
- The table's DESCRIPTION column and detail panel's "Description" field only populate for ports IANA has actually registered - most macOS system/app processes (e.g. rapportd, ControlCenter, Spotify) aren't registered services, so they correctly show "-" or, for genuinely coincidental port-number matches, an unrelated IANA description for that number.

## [0.3.0] - 2026-09-06

### Added
- `@portmind/core`: real IANA known-port lookup - CSV fetched and verified directly from `iana.org`, parsed into 11,394 real entries, bundled as `packages/core/data/iana-cache.json` so lookups work fully offline. `PortEntry.knownService` is now populated for any port with an official registration (e.g. `5432` -> "PostgreSQL Database", `3306` -> "MySQL").
- `@portmind/core`: real config file loader (`configLoader.ts`) - reads and deep-merges `~/.portmind/config.yaml` (user) and `.portmind.yaml` (project) over the built-in defaults. A config file that exists but fails to parse throws `ConfigError`, mapped to CLI exit code `2`. `known_ports.source: custom|both` + `custom_db_path` let a JSON file override or extend IANA (e.g. for internal services or dev-convention ports like Redis/MongoDB that IANA doesn't register).
- `@portmind/cli`: `portmind config show` (prints the fully resolved config as JSON) and `portmind config path` (prints both config file locations and whether each exists).
- `portmind.config.example.yaml` at repo root - copy-and-edit starting point for either config location.
- `scanPorts()` in `core` now takes a `knownPorts` config parameter (defaulting to `DEFAULT_CONFIG.knownPorts`), and both CLI `list` and the web server's `/api/ports` load real config via `loadConfig()` instead of using the hardcoded default - this is the actual wiring point through which config file changes take effect.
- Vitest coverage: IANA CSV parsing (quoted fields, Reserved/Unassigned filtering, non-tcp/udp transports), known-port lookup (iana/custom/both source modes, missing custom file handling), and config loading (defaults-only, project override merge, malformed-YAML error).

### Known limitations
- `known_ports.refresh_days` is not enforced - the bundled IANA cache is a one-time snapshot (fetched 2026-09-06), not auto-refreshed.
- `history.retention_days` and `risk_rules.*` are defined in config but not yet consumed - history and risk flags aren't implemented.
- `logging.audit_log` is defined but nothing writes to it yet - there's no `free`/`explain` command to audit.

## [0.2.0] - 2026-09-06

### Added
- `@portmind/web`: local-only web dashboard (Phase 8) - plain Node `http` server bound to `127.0.0.1`, `GET /api/ports` returning the same `PortEntry[]` JSON as `portmind list --json`, and a static vanilla HTML/JS page (no framework, no build step) with a sortable/filterable table and a row-click detail panel.
- `@portmind/cli`: `portmind web` command (`--port`, `--no-open`) that starts the dashboard and opens the default browser.
- Vitest coverage for the web server: page route, API route, and 404 handling.

### Fixed
- Root `package.json` (published to npm as `portmind-monorepo`) was missing `license` and `keywords` - added, along with matching metadata already present on the scoped packages.

### Known limitations
- The web dashboard's Docker-only/unusual filters have nothing to filter yet, since Docker cross-reference, history, and risk flags aren't implemented. Its "Explain with AI" button is a disabled placeholder pending Phase 9 (AI `explain`).
- `portmind-monorepo` on npm still has no `bin` field - it is not an installable CLI. The real CLI package, `@portmind/cli`, has not been published.

## [0.1.0] - 2026-09-06

### Added
- Monorepo scaffold (`packages/core`, `packages/cli`) with pnpm workspaces, shared TypeScript config, and Biome for lint/format.
- `@portmind/core`: `PortEntry` data shape and `PortmindConfig` schema with built-in defaults, matching the spec exactly (AI opt-in and off by default, explicit AI field allowlist).
- `@portmind/core`: real port scanner (Phase 1) - `lsof`-based TCP/UDP listening socket discovery with process enrichment (cmdline, cwd, start time via `ps` and `lsof -d cwd`), deduplicated across dual-stack/duplicate file descriptors.
- `@portmind/cli`: `portmind list` now runs a real scan and renders a table or `--json`, with working `--range`, `--docker-only`, and `--unusual` filters.
- Vitest test suite: `DEFAULT_CONFIG` invariants, `lsof` field-output parsing (mocked, no real sockets required), socket deduplication, table rendering, and an end-to-end CLI smoke test.
- README and this CHANGELOG.
- MIT `LICENSE`, and publish-ready `package.json` metadata (description, keywords, repository, author, `publishConfig.access: public` for both scoped packages) for an eventual `pnpm publish` of `@portmind/core` and `@portmind/cli`.

### Changed
- Upgraded all dependencies to latest major versions: `typescript` 7.0.2, `vitest` 5.0.0, `commander` 15.0.0, `better-sqlite3` 13.0.3, `@types/node` 26.4.1, `@types/better-sqlite3` 9.6.0. Added explicit `vite`/`esbuild` devDependencies to satisfy vitest 5's peer requirements. Required adding `"types": ["node"]` to the base tsconfig since TypeScript 7 no longer auto-includes `@types/node`.

### Known limitations
- Docker cross-reference, IANA known-port lookup, local history/"usual" detection, and risk flags are not implemented yet (Phases 3-6 of the build plan) - those fields on `PortEntry` are currently always `null`/empty/`true`.
