> **Owner decision 2026-11-27:** Hermes is NOT offered as a DIFM engine, not even as an optional one (no split brain). DIFM only borrows its designs: bounded memory with write scanning, schedule tools on Jini routines, and deny-by-default messaging pairing. opencode stays the "any model" engine.

# Do It For Me (DIFM): which open-source agent engine for "any model"

Date: 2026-11-27 (Pacific). Read-only research by one Opus subagent. Repo stats (stars, forks, contributors, releases, published security advisories) come from the GitHub API on 2026-11-27. **UNVERIFIED** marks anything from a single secondary source, a mirror, or general knowledge I could not re-check today.

It builds on two earlier documents and does not repeat them: `Tovu/ADS-memory/.local-artifacts/research/2026-11-27-open-assistant-landscape.md` (OpenClaw, Cowork, AionUi, engine wiring, Anthropic and OpenAI terms) and `DoItForMe/docs/browser-extension-design.md` (browser tools and their safety gates).

## TL;DR

1. **opencode stays as the "any model" engine.** No other engine beats it on everything DIFM needs at once: MIT license, the most momentum (230k stars, about 1,100 contributors, several releases a week), native ACP, a full HTTP/OpenAPI server, an MCP client, and the widest provider list. That list includes official ChatGPT sign-in, Copilot, Ollama and any OpenAI-compatible endpoint. Its weak spots are a coding-first prompt, allow-everything permissions by default, no memory, no scheduler, and two server RCE CVEs in January 2026.
2. **Hermes Agent (Nous Research, MIT, 267k stars) is the best *general-purpose* engine**: memory, cron, web and browser tools, messaging, ACP, and an OpenAI-compatible API. It should **not** be the main engine. It is pre-1.0 (v0.23), carries about 20k open issues and 35k open PRs, has a heavy CVE history, and its ACP mode leaves out cron and messaging. It would also duplicate the memory, scheduler and vault that DIFM owns itself. Offer it as an optional ACP provider and borrow its designs.
3. **Runner-up as an embeddable engine: goose (Linux Foundation AAIF, Apache-2.0).** ACP is its main product surface (goose Desktop itself runs over it), every tool is an MCP extension, and it ships a scheduler, an "adversary" reviewer and prompt-injection detection. Against it: it runs in autonomous mode by default, it published 3 high advisories on 2026-11-26 (one on ACP session load), and its own docs report weak tool calling on small local models.
4. **pi is out as a DIFM engine.** It has no MCP client and its author says it never will, so it cannot receive DIFM's tools. It also has no permission system. Letta Code, Agent Zero, OpenHands (now "Agent Canvas"), Crush (FSL), Kilo, Cline, Qwen Code and Open Interpreter each lose on fit, license or focus. Details below.
5. **Keep the multi-engine design**, but ship three engines by default: Claude Code (native), Codex app-server (native) and opencode (ACP). Every other ACP agent is an "advanced" option at no extra product cost. **Jini's own loop should not be the main any-model engine.** It should run DIFM's own background jobs (scheduled triggers, memory consolidation, the injection reviewer) on a cheap BYOK model, so those jobs never depend on an installed CLI.
6. **No engine covers the "do anything" gaps:** payments safety, email/calendar scoping, phone/messages, prompt injection, long-term memory and scheduling. DIFM has to own all of them in the host. What to borrow: Hermes and Letta (memory), IronClaw and OpenClaw (credentials at the boundary), goose (independent reviewer), Hermes and IronClaw (scheduling), nanobrowser (confirm gates, already in the browser design).

## 1. Comparison table

Stars and contributors come from the GitHub API on 11-27. "Cadence" is the time the last 30 GitHub releases cover. "Adv." counts GitHub-published security advisories by severity (C critical / H high / M medium / L low); a blank count does not mean the project is secure.

| Engine | License · maintainer | Stars · contributors · cadence | Focus (default prompt) | Providers | Built-in tools | Memory | Scheduling | Embedding | Permissions / sandbox | Adv. | GUI |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **opencode** v2.4.2 | MIT · Anomaly (ex-SST) | 230k · ~1,104 · 30 in 2 mo | Coding ("The open source coding agent"); `build`/`plan`/`general` agents | Widest: 75+ via AI SDK (count UNVERIFIED), ChatGPT sign-in, Copilot, Bedrock, Vertex, Ollama, custom; hidden "Claude Agent" provider runs the user's Claude Code | read/edit/glob/grep/shell, webfetch, websearch (Exa, Firecrawl, Parallel, Tavily, TinyFish), subagents, skills, browser (desktop plugin), **MCP client** | None built in (AGENTS.md, skills) | None built in | **Native ACP** (`opencode acp`), OpenAPI 3.1 server (190 ops, "Experimental HttpApi"), TS SDK/client | Rule list allow/ask/deny; base policy **allow `*`**; no sandbox ("shell runs with the host user's ... authority") | 1C 2H | TUI, desktop (beta), web |
| **Hermes Agent** v0.23.4 | MIT · Nous Research | 267k · ~6,800 · 30 in 2.5 mo (with canaries) | **General personal agent**, "grows with you" | Any: Nous Portal, OpenRouter, OpenAI/Codex OAuth, xAI OAuth, Anthropic, custom | files, terminal (6 backends), web_search, web_extract, browser (CDP), vision, TTS, memory, cron, delegate, execute_code, **MCP client** | **Yes**: bounded MEMORY.md/USER.md, FTS5 session search, provider plugins (Honcho, Mem0...), skill self-creation | **Yes**: cron with delivery to any channel | **Native ACP** (curated toolset, **no cron or messaging**), TUI-gateway JSON-RPC (full surface), OpenAI-compatible `/v1` API, Python `AIAgent` | "smart" LLM approval on by default, hardline blocklist; `local` backend has **no isolation**; Docker/Modal/Daytona optional | 1H on GitHub; 10 on GitLab DB (10-26); "9 CVEs in 4 days" (CSA, 05-04) | TUI, Hermes Desktop, chat apps |
| **goose** | Apache-2.0 · AAIF (Linux Foundation), from Block | 57k · ~703 · 30 in 5 mo | General ("coding, research, writing, automation") | 85+ providers, in-process local models | developer (files, shell), computer controller, memory MCP, any MCP extension | Memory extension (MCP) | **Yes**: scheduled recipes (`goose schedule`) | **Native ACP is the main embed path**; oi-kit Rust crates (alpha) | Modes auto/smart/approve/chat; **autonomous by default**; adversary reviewer (fail-open); pattern and ML injection detection | 4H (3 on 11-26) | Desktop, CLI |
| **pi** | MIT · Earendil (Mario Zechner, Armin Ronacher) | 124k · ~322 · 30 in 4 mo | Minimal coding harness; "skips sub-agents and plan mode" | Many via pi-ai; `/login` for subscriptions | read/write/edit/bash; extensions | No | No | RPC (Jini has a pi-rpc adapter), SDK, JSON mode; ACP only via the third-party pi-acp adapter | **No permission system**; container it yourself | 1H 1M 2L | TUI |
| **OpenHands** | MIT (core) · All Hands AI | 94k · ~605 · 30 in 2 mo | Coding; repo now ships **Agent Canvas**, a control center running OpenHands, Claude Code, Codex, Pi, OpenCode or any ACP agent | Any LLM (LiteLLM) | Coding tools, browser, automations (Slack, GitHub...) | No personal memory | **Yes** (automations on schedule or trigger) | Agent server, Python SDK, native ACP | Docker sandbox optional; "Without a Sandbox ... full access" | 1H | Web canvas |
| **Open Interpreter** | Apache-2.0 · Open Interpreter Inc | 69k · ~617 · 30 in 5 mo | Now "a coding agent optimized for low-cost models"; **fork of OpenAI Codex** | Open and cheap models (Kimi, GLM, Qwen...) via **harness emulation** (`/harness claude-code`, `kimi-code`, `qwen-code`...) | Codex tool set, MCP | No | No | ACP (`interpreter acp`), drop-in for the Codex SDK (`codexPathOverride`) | Presumably Codex's sandbox (UNVERIFIED) | 0 | Workstation app (separate repo) |
| **Letta Code** | Apache-2.0 · Letta Inc | 3.9k · ~53 · 30 in 3 wks (Letta server: 25.6k, last release 2026-05-14) | **Stateful, self-improving agent** | `/connect` OpenAI/ChatGPT, Anthropic, Z.ai...; local backend uses pi-ai (code) | Coding tools, subagents, hooks, MCP | **Best in class**: memory blocks, git-tracked MemFS, sleeptime "dreaming", message search | **Yes**: crons and heartbeats | Headless `-p`, `letta-acp` adapter (local backend), app server on ws://127.0.0.1:4500 | Permission modes; **secrets only with Letta Cloud sign-in** | 0 | Web (chat.letta.com), channels |
| **Agent Zero** | MIT · Agent Zero s.r.o. | 20k · ~75 · 30 in 7 mo | **General**: "Give your agent a full Linux computer" | Cloud keys, ChatGPT/Codex sign-in, local | Terminal, browser, XFCE desktop in Docker, plugins, MCP | Projects memory | UNVERIFIED | Web UI and A0 CLI connector; no ACP | Runs in its own Docker Linux box (a strong boundary, but separate from the user's files) | 0 | Web UI, launcher |
| **Crush** | **FSL-1.1-MIT** (source-available, each version becomes MIT 2 years later) · Charm | 29k · ~169 | Coding | Many | Coding tools, MCP (stdio/http/sse, OAuth), LSP | No | No | `crush serve` (UNVERIFIED); **not on the ACP list** | Asks per tool (UNVERIFIED) | 0 | TUI |
| **Cline** | Apache-2.0 · Cline Bot Inc | 72k · ~356 · 30 in 7 wks | Coding | Many | Coding tools, browser, MCP | No | **Yes**: `cline schedule` cron | **@cline/sdk** (Node), CLI headless, native ACP | Approval per action | 1C 1H 1L (incl. hijacked npm publish, 02-17) | IDE, desktop app |
| **Kilo CLI** | MIT · Kilo Code Inc | 28k · ~1,276 | Coding; **"Kilo CLI is a fork of OpenCode"** | Many plus the Kilo gateway | As opencode | No | No | As opencode (not on the ACP list) | As opencode | 0 | IDE, CLI, cloud |
| **Qwen Code** | Apache-2.0 · Alibaba Qwen team (Gemini CLI fork) | 31k · ~654 · 30 in 2.5 wks | Coding, expanding ("terminal, editor, desktop, browser, and chat") | OpenAI, Anthropic, Gemini, Qwen APIs, Ollama/vLLM | Coding tools, auto-memory, computer use and browser use (MCP), chat integrations | Auto-memory | **Yes**: scheduled tasks | Native ACP, TS/Python SDK, `qwen serve` daemon | Approval modes (UNVERIFIED details) | 0 | Desktop, web, IDE |

**Newer general personal-assistant projects** (not coding agents):

| Project | License · stars | What is notable | Use for DIFM |
|---|---|---|---|
| **IronClaw** (NEAR AI) | Apache-2.0 · 12.7k | Rust "Agent OS": WASM-sandboxed tools with capability permissions, **credentials injected at the host boundary with leak scans of requests and responses**, endpoint allowlists, routines (cron, events, webhooks), heartbeat, MCP | **Borrow the security design**; not an engine |
| **QwenPaw** (ex-CoPaw, Alibaba AgentScope) | Apache-2.0 · 38k | Personal assistant: three-layer memory (ReMe), cron, channels including **iMessage**, kernel sandbox, Tool/File Guard, desktop (Tauri beta). Its "ACP" is the *Agent Communication* Protocol, not Zed's Agent Client Protocol | Learn (memory layers, guards) |
| **nanobot** (HKUDS) 50k, **NanoClaw** 31k, **PicoClaw** 30k, **ZeroClaw** 34k, **Moltis** 3k | MIT / Apache | Small OpenClaw-style assistants; NanoClaw runs each agent in its own container | Learn (container per agent) |
| **Khoj** | **AGPL-3.0** · 38k | "AI second brain" with scheduled automations | Skip (AGPL) |

## 2. Per-engine notes

### opencode (recommended "any model" engine)

- **Who and how fast.** Anomaly (formerly SST). V2 was a rewrite into one background service that the TUI, web and desktop clients all attach to. V2 shipped around 2026-10-12 (UNVERIFIED, secondary sources), and v2.4.2 came out 2026-11-26. The repo is moving toward a Rust CLI (`packages/cli-rs`) and has a `parity/acp` test suite.
- **Providers (its main strength).** The providers doc covers ChatGPT Plus/Pro via **Sign in with ChatGPT**, which OpenAI's help center lists by name as an approved open-source client. It also covers Copilot, Bedrock, Vertex, Azure, Ollama and custom endpoints. OpenCode Go ($10/month) offers "coding models tested by the OpenCode team".
  - A hidden doc page (`noindex: true`), **Claude Agent**, runs the user's own `claude` binary as a *model*: "Claude uses OpenCode's tools and permissions instead of Claude Code's built-in tools", and Claude Code's hooks, CLAUDE.md, MCP and memory are not loaded.
  - That makes it a possible single-engine path, but it drops `--chrome` and Claude Code's tuned tools. Whether Anthropic bills this through the subscription or as "extra usage" after the 2026-04-04 change is **UNVERIFIED**. Keep DIFM's native `claude -p` adapter.
- **Tools.**
  - Built in: files, shell, `webfetch`, and `websearch` with five providers. The search tool can also use "your Claude plan" through Claude Agent.
  - Subagents, skills, and an **MCP client**.
  - `@opencode/plugin-browser` exposes the *opencode desktop* browser (tabs, snapshot, click, fill_form, evaluate, network...) through "Code Mode". It only works with opencode's own desktop app, so DIFM's browser MCP tools still apply.
- **Permissions.**
  - Ordered allow/ask/deny rules, the last match wins. The base policy is `{action:"*", resource:"*", effect:"allow"}`, and `external_directory` is allowed by default.
  - Org/managed **policies** can only tighten, for example by denying a provider.
  - There is no sandbox. DIFM must pass a strict permission config (ask on shell, deny external directories except granted folders, deny `webfetch` to non-allowlisted hosts) and should treat the CLI as untrusted.
- **Security record.**
  - CVE-2026-22812, an unauthenticated HTTP server allowed arbitrary command execution (high, 2026-01-12).
  - CVE-2026-22813, XSS in the web UI led to RCE (critical, 2026-01-12).
  - A cross-site server upgrade could install npm packages (high, 2026-09-24).
  - All three hit the *server*. DIFM should use `opencode acp` over stdio, never expose `serve`, and pin the version.
- **Non-Claude quality.** It is the most common harness for GLM, Kimi and Qwen users (general knowledge, UNVERIFIED). There is no public head-to-head with goose or Hermes on the same model. Terminal-Bench 2.0 (Simon Willison's analysis, 2026-02-27) lists opencode only with Claude Opus 4.5, at 0.523.
- **Jini status.** `defs/opencode` (JSON event stream) is live. `defs/opencode-acp` is a pilot, "listed in BASE_AGENT_DEFS only after the cloud parity check passes".
- **Gaps vs Claude Code.** No Claude in Chrome. Coding-first system prompt. No memory or scheduler. V2 HTTP API is experimental. Frequent breaking churn (V1 to V2 needed `opencode upgrade --major`).

### Hermes Agent (best general-purpose engine; optional provider and design source)

- **Who and how fast.** Nous Research, MIT. v0.23.4 on 2026-11-24, with daily canaries.
  - **6,800+ contributors, about 20,200 open issues and 34,600 open PRs** (GitHub search, 11-27). Nobody can triage that. Expect regressions and slow fixes.
  - Python 3.14 plus Node, installed by `curl | bash`.
- **General purpose by design.**
  - Self-improving loop: it creates skills after complex tasks, nudges itself to save memory, and searches past sessions.
  - Messaging gateway: Telegram, Discord, Slack, WhatsApp, Signal, Email, Home Assistant.
  - Cron with delivery to any platform.
  - Six terminal backends.
  - An importer for OpenClaw, Claude Code, Codex and Cursor settings and memory.
- **Memory (worth copying).**
  - Two *bounded* files: MEMORY.md (~2,200 chars) and USER.md (~1,375 chars), loaded into the system prompt as a frozen snapshot at session start.
  - The memory tool supports add/patch/remove, and when the store is full the tool returns an error so the agent has to consolidate.
  - **Entries are scanned for prompt-injection, exfiltration and invisible Unicode before they are accepted.**
  - Optional `write_approval`.
  - FTS5 search over all past sessions in SQLite.
  - Provider plugins: Honcho, Mem0, Supermemory and others.
- **Embedding.**
  - `hermes acp`: stdio JSON-RPC, on the official ACP list. It uses a curated toolset that **excludes messaging and cronjob management**.
  - The full surface is the "TUI gateway" JSON-RPC used by Hermes Desktop. It has documented breaking changes (`client.capabilities` must be sent, and some methods are refused with `-32601`).
  - OpenAI-compatible `/v1/chat/completions`, `/v1/responses` and `/v1/runs`, with approval, steer and stop.
- **Security.**
  - Approvals default to "smart": an auxiliary LLM auto-approves low-risk commands. A hardline blocklist covers `rm -rf /` and fork bombs.
  - The `local` backend "runs directly on the host with no isolation".
  - Its own policy reportedly says the OS is the only real boundary (NeuralTrust, 2026-10-26).
  - Record:
    - an external audit of v0.8.0 found 4 critical and 9 high (2026-04);
    - CSA research note, "9 CVEs in 4 days" (2026-05-04);
    - 10 GitLab advisories (2026-10-26);
    - CVE-2026-130164 (high, 2026-11-19).
- **Why not the main engine.**
  1. It wants to own memory, schedules, secrets and channels, which DIFM owns. Two brains disagree.
  2. Its ACP mode leaves out the general features that make it attractive.
  3. Pre-1.0 with that backlog and CVE rate.
  4. A Python runtime adds a big install to an Electron app.

  Jini already has `defs/hermes` (ACP), so offering it as an option costs nothing.

### goose (runner-up; best embeddable general engine)

- **Who and how fast.** Moved from Block to the Agentic AI Foundation at the Linux Foundation, with open governance (`GOVERNANCE.md`). Apache-2.0. 57k stars. The project is split into **oi-kit**, reusable Rust crates (alpha), and goose, the full agent.
- **Embedding.** The README's own path is "Build an app over ACP": `goose acp` as a subprocess, "your app owns the interface and workflow. This is also how goose Desktop talks to its backend." Every tool is an MCP extension, so DIFM's MCP server is a first-class citizen. A "custom distributions" guide covers preconfigured providers, extensions and branding.
- **General purpose.** Developer, computer-controller and memory extensions; scheduled recipes; recipes and sub-recipes for repeatable workflows.
- **Safety features worth copying.**
  - **Adversary mode**: a second model reviews each tool call against the user's original task and rules in plain language. Its documented weakness is that it is **fail-open**.
  - Pattern-based injection detection with optional ML scanning.
  - Per-tool permissions.
  - Against all that, **the default mode is fully autonomous**.
- **Security record.** Four high advisories:
  - CVE-2026-72718, command execution via `goose review` and git `core.fsmonitor` (07-24);
  - three on 2026-11-26: recipe parameter template injection **on ACP session load**, forged tool approvals in imported sessions, and Desktop loading `.env` from the working directory.

  These are fresh and directly relevant to an ACP host.
- **Non-Claude quality.** goose's own April 2025 benchmark found weak tool calling on local models without native tool support. Its "toolshim" workaround needs a second interpreter model. An AAIF write-up found a 7B model still could not drive MCP tools reliably. Hosted frontier models (GPT, Gemini, GLM, Kimi) are fine by general report (UNVERIFIED).
- **Why runner-up, not winner.** Smaller community and slower releases than opencode, an autonomous default, and fewer subscription logins (no first-class ChatGPT sign-in found; UNVERIFIED). Pick it over opencode only if DIFM wants a general-purpose default prompt and foundation governance more than provider breadth.

### pi (keep the adapter; not a DIFM engine)

- **Who and how fast.** Earendil (moved from badlogic/pi-mono to earendil-works/pi). MIT. 124k stars.
  - **New issues and PRs from new contributors are auto-closed by default.**
  - The monorepo now also ships `pi-durable` (a durable conversation and task runtime), `chord` and `pi-chat` (Slack).
- **Decisive gaps for DIFM.**
  - Jini's own def records that pi "does not and will not support MCP" (`agent-runtime/src/defs/pi/index.ts`), so DIFM's tool server cannot reach it.
  - "Pi does not include a built-in permission system"; the docs suggest Gondolin micro-VM, Docker or OpenShell.
  - Four advisories, including project-local extensions that load without approval (CVE-2026-54325).
- **Worth reusing.** `@earendil-works/pi-ai` is a clean multi-provider LLM library. Letta Code uses it for local models. Jini's own provider adapters already cover the same ground.

### OpenHands → Agent Canvas

The OpenHands repo now leads with **Agent Canvas**, a self-hosted control center. It runs OpenHands, Claude Code, Codex, Gemini, Pi, OpenCode "or any ACP-compatible agent" across local, Docker, VM and cloud backends, with scheduled or triggered automations. That makes it a *competitor to DIFM's host role*, not an engine for it.

The OpenHands agent itself is coding-focused, Python, and listed on ACP natively. Running without a sandbox gives "full access to your filesystem". **Learn** from its backend switching and automation triggers. Skip it as an engine.

### Open Interpreter

It is now a **Rust fork of OpenAI Codex**, "optimized for low-cost models". Its notable idea is **harness emulation**: per model, it switches to the harness that model was tuned on (`claude-code`, `kimi-code`, `qwen-code`, `deepseek-tui`...). It speaks ACP and is a drop-in for the Codex SDK.

For DIFM it is an interesting *open-model specialist* that plugs in as an extra ACP provider or, through Codex protocol compatibility, behind the existing Codex adapter (UNVERIFIED that `app-server` is included). It is coding-only and has a small active core team. The idea worth copying is per-model prompt and tool shapes.

### Letta Code

It has the best long-term memory design of any engine here: memory blocks the agent rewrites, **MemFS** (all context tracked in git and syncable to a repo), sleeptime "dreaming" and reflection, cross-agent message search, crons and heartbeats.

Against it:
- Letta Cloud is the default backend. A local backend exists (`--backend local`, state under `~/.letta/lc-local-backend`).
- **Secrets and remote computers require signing in to Letta.**
- The Letta *server* repo has had no release since 2026-05-14.
- It only has about 53 contributors.
- ACP comes through a separate `letta-acp` adapter.

Borrow the memory ideas, not the engine.

### Agent Zero

A general agent that lives in **its own Docker Linux desktop** (terminal, browser, XFCE apps), with a Web UI, plugin hub, Codex/ChatGPT sign-in and an A0 CLI connector that can reach the host browser and files. It has no ACP and no headless embed contract I could find.

Its model is the opposite of DIFM's: the agent gets its own computer, rather than scoped grants on yours. Learn from its browser annotation UX only.

### Crush

Polished Charm TUI with MCP (including OAuth) and LSP. The **FSL-1.1-MIT** license is source-available, not OSI open source, until each version's two-year MIT date. It also forbids competing commercial use (general knowledge of FSL; UNVERIFIED wording). It is not on the ACP list. Skip it.

### Cline and Kilo CLI

- **Cline** now presents itself as "an SDK, IDE extension, or CLI assistant": `@cline/sdk`, a desktop app, `cline schedule` cron and native ACP.
  - Its record includes two cross-origin WebSocket hijacks (CVE-2026-44211, critical, and CVE-2026-59723).
  - It also had a **hijacked npm publish (cline@2.3.0) whose postinstall installed OpenClaw** (2026-02-17).
  - Coding-only.
- **Kilo CLI** "is a fork of OpenCode". It brings nothing for DIFM that opencode doesn't, apart from the Kilo gateway.

### Qwen Code

A Gemini CLI fork from Alibaba's Qwen team that has grown fast: native ACP, TS/Python SDK, a `qwen serve` daemon, auto-memory, scheduled tasks, computer-use and browser-use MCP tools, and Chinese chat apps (DingTalk, WeChat, Feishu). "Qwen Code 1.0 Preview" merges in the Qoder harness.

It is a good *extra* ACP provider for Qwen-model users. As the default, it would be a step down from opencode in provider breadth and community.

## 3. Recommendation

### Q1. Best "any model" engine: **opencode, and it still wins**

| Criterion (DIFM weight) | opencode | goose | Hermes |
|---|---|---|---|
| Takes DIFM's tools over MCP | Yes | Yes (MCP-native) | Yes |
| Embeds cleanly (ACP, stdio, no exposed port) | Yes (`opencode acp`) | Yes (main path) | Partly (ACP leaves out cron and messaging) |
| Provider breadth incl. user subscriptions | **Best** (ChatGPT sign-in, Copilot, Ollama, 75+, custom) | 85+, local in-process | Broad (OpenAI/Codex and xAI OAuth, OpenRouter, Nous) |
| Stays stateless, so DIFM owns memory, schedule and vault | Yes | Yes | No (wants to own them) |
| Momentum and maintenance capacity | **Best** | Good (foundation) | Huge but untriaged |
| License | MIT | Apache-2.0 | MIT |
| Safe defaults | Poor (allow `*`) | Poor (autonomous) | Fair (smart approvals) |
| Security record | Server RCEs (01-12) | 3 highs on 11-26 | Worst (dozens of CVEs) |
| General-purpose prompt | No (coding) | **Yes** | **Yes** |

The coding-first prompt is the only place opencode loses, and DIFM can fix that itself: opencode supports custom agents and system prompt delivery (Jini already passes one via `systemPromptDelivery`). Ship a DIFM "assistant" agent definition with its own prompt, a tool allowlist and strict permissions.

### Q2. One engine or many? Keep multi-engine, with three defaults

- **Default set:**
  1. **Claude Code**: native `claude -p` stream-json of the user's unmodified binary. It keeps Claude in Chrome and the terms position from the landscape report.
  2. **Codex app-server**: native, under ChatGPT's own sign-in.
  3. **opencode over ACP**: any model and any key. Ship a pinned version downloaded on first enable, so a user with only an API key never has to install anything.

  The test matrix stays at three, which fits the owner's all-CLIs rule (Claude, Codex, agy) plus one.
- **Advanced:** any other ACP agent that `agent-runtime` already defines (goose, Hermes, Gemini/agy, Qwen, Cline, Kimi, Open Interpreter...), with a "best-effort" label and no promises.
- **Do not pick Hermes or Letta as the main engine.** Both are *stateful assistants*. DIFM's design puts state (memory, schedules, vault, approvals) in the host and treats engines as stateless workers behind one MCP server. A stateful engine would split the user's memory and schedules into two places.
- **Jini's own loop (`@jini-ai/agent-runtime/providers/tool-turn`) is not the any-model engine.**
  - What it has: `runProviderToolTurn` and adapters for Anthropic, OpenAI chat, Google, Azure, Ollama and AIHubMix.
  - What it lacks: compaction, subagents, file and shell tools, per-model prompt tuning and subscription logins. Building those is the "rebuild what vendors tune weekly" trap the landscape report warned about.
  - **Better role for it (proposed):** the *host's own background brain* for short, tool-light jobs that must not depend on an installed CLI:
    - deciding whether a scheduled trigger should wake a full engine;
    - memory consolidation ("dreaming");
    - the independent injection reviewer (section 4.6);
    - summaries and notifications.

    These run on a cheap BYOK model through DIFM's MCP tools only.

## 4. Gaps for a "do anything" assistant, and what to borrow

No engine covers these to DIFM's standard. Each belongs in the host, so it works the same whichever engine is driving.

### 4.1 Long-term memory: borrow Hermes (shape and safety) plus Letta (consolidation)

- **Hermes:**
  - small *bounded* curated files: one about the user, one with agent notes;
  - a frozen snapshot per session, which keeps the prompt cache stable;
  - writes go through a tool that rejects overflow;
  - **every entry scanned for injection, exfiltration and invisible Unicode**;
  - optional write approval and a review queue (`/memory pending`);
  - FTS5 search over past sessions.
- **Letta:** a sleeptime or reflection pass that rewrites memory between sessions, and memory versioned in git (MemFS), so the user can see diffs and roll back.
- **DIFM wiring:** expose `memory_*` tools on the DIFM MCP server so every engine shares one memory. `@jini-ai/memory`'s note store is the storage starting point. The SQLite conversation store port is already flagged as missing in the landscape report. Mem0 and Graphiti (Apache) are optional semantic layers later. Honcho is AGPL; avoid it.

### 4.2 Scheduled and background tasks: borrow Hermes cron plus IronClaw routines

- **Hermes:** a `cronjob` tool with create, list, update, pause, resume, run and remove, written in natural language, with results delivered to a chosen channel.
- **IronClaw:** routines triggered by cron, *events* and webhooks, plus a heartbeat for proactive checks.
- **Letta:** self-managed schedules.
- **DIFM wiring:** a host-owned scheduler with `schedule_*` MCP tools, persisted in SQLite. Jini's loop decides whether to wake a full engine. Each run is capped (time, tokens, cost) per the owner's no-unbounded-run rule. Scheduled runs get **no** pay, send or delete rights unless the user pre-approved them for that schedule.
- **Open question:** what happens while the app is closed. A login item, or a launchd agent on macOS, is **UNVERIFIED** for fit.

### 4.3 Phone and messages: borrow Hermes gateway security, but ship outbound only first

- **Hermes and OpenClaw** have the reach: Telegram, Signal, WhatsApp, Slack, Email. Hermes's gateway is **deny-by-default** (no allowlist means everyone is denied), uses one-time DM pairing codes, and strips sensitive variables from tools. QwenPaw adds iMessage.
- **But** inbound channels are OpenClaw's biggest injection surface (landscape report section 6).
- **DIFM v1:** outbound notifications plus "reply to approve" over one paired owner channel. Full inbound chat comes later, behind Hermes-style pairing and allowlists. Reading SMS or iMessage on macOS needs Full Disk Access to `chat.db` (UNVERIFIED for current macOS). Leave it out.

### 4.4 Email and calendar: no engine solves it; use scoped OAuth MCP tools

- Hermes treats email only as a *channel*. No engine has a scoped Gmail or Calendar model built in.
- **DIFM wiring:** first-party `mail_*` and `calendar_*` tools on the DIFM MCP server, using `@jini-ai/oauth` PKCE.
  - Request the **narrowest scopes** (read-only first; add compose or drafts later; full send last).
  - **Drafts by default**; *send* goes through the same confirm gate as browser submit.
  - The confirm dialog shows recipients, subject and attachments.
- Rate-limit sends, and block sending to addresses first seen in untrusted content unless the user confirms (heuristic, v2).

### 4.5 Payments safety: no engine solves it; borrow IronClaw, OpenClaw and nanobrowser

- **Structural, not model-based:**
  1. "Pay" **always asks**, in DIFM's own UI. This is already in the browser design (section 6.3, nanobrowser's classifier and gate).
  2. Card data lives only in the vault and is filled by reference with origin binding (already designed).
  3. **IronClaw's** credential injection *at the host boundary*, endpoint allowlists and **leak scanning of outbound requests**.
  4. **OpenClaw's** egress proxy, which hands the agent a placeholder and swaps in the real secret only for an exact allowed host.
- **Proposed extra:** per-task spend caps, and support for single-use or merchant-locked virtual cards from the user's bank or card issuer. Product availability is UNVERIFIED. The agent then never holds a reusable card.

### 4.6 Prompt injection: borrow goose (reviewer), Hermes (scans), IronClaw (wrapping and leak checks)

- **goose adversary mode:** an independent model checks each tool call against *the user's original request* and plain-language rules. DIFM should make it **fail-closed** for side-effecting tools (goose fails open) and run it on Jini's loop, so it is independent of the driving engine.
- **Hermes:** scans context files (AGENTS.md, SOUL.md) and memory writes before they enter the prompt.
- **IronClaw:** wraps tool output for safe LLM context injection, and scans for leaks on requests and responses.
- **Already in DIFM's browser design:** owned tabs only, nonce-wrapped untrusted content, no `evaluate`, origin-bound secrets, upload folder gate.
- **Also needed:** treat all MCP tool results from mail, web and files as untrusted; a cross-source flow check (content read from site or email A must not decide a send to B without confirmation); and an injection eval suite run against every default engine (Claude Code, Codex, opencode) with non-Claude models included.

### 4.7 Smaller gaps

- **Per-model tuning for open models:** Open Interpreter's harness emulation suggests DIFM's opencode agent definition might need per-family prompt variants (GLM, Kimi, Qwen). Measure before building.
- **Evaluation:** no public benchmark compares these engines on the same non-Claude model. Terminal-Bench shows harness choice moves scores a lot (a "20+ points" figure is UNVERIFIED secondary). Run DIFM's two benchmark tasks (job application, name.com auto-renew off) through opencode, goose and Hermes with GPT-5.x, Gemini, GLM and Kimi before locking the default.

## Sources

Repo data comes from the GitHub REST API (`repos/*`, `releases`, `contributors`, `security-advisories`, `search/issues`) on 2026-11-27 for: anomalyco/opencode, NousResearch/hermes-agent, aaif-goose/goose, earendil-works/pi, OpenHands/OpenHands, openinterpreter/openinterpreter, letta-ai/letta, letta-ai/letta-code, agent0ai/agent-zero, charmbracelet/crush, cline/cline, Kilo-Org/kilocode, QwenLM/qwen-code, nearai/ironclaw, agentscope-ai/QwenPaw, HKUDS/nanobot, nanocoai/nanoclaw, sipeed/picoclaw, zeroclaw-labs/zeroclaw, moltis-org/moltis, khoj-ai/khoj, mem0ai/mem0, plastic-labs/honcho, getzep/graphiti.

- opencode: README; docs in-repo `services/site/src/docs/content/{providers,claude-agent,websearch,tools,policies,network,permissions}.mdx`; https://opencode.ai/docs/permissions/ ; https://opencode.ai/docs/server/ ; `packages/plugin-browser/README.md`; V2 timeline from https://ai-tldr.dev/releases/anomalyco-opencode-2-0/ and https://capitalandcompute.net/blog/opencode-2-0-what-changed/ (secondary, UNVERIFIED dates)
- Hermes: README; https://hermes-agent.nousresearch.com/docs/user-guide/security ; https://hermes-agent.nousresearch.com/docs/user-guide/features/tools ; https://hermes-agent.nousresearch.com/docs/user-guide/features/memory ; https://hermes-agent.nousresearch.com/docs/developer-guide/programmatic-integration ; https://hermes-agent.nousresearch.com/docs/user-guide/features/acp ; https://labs.cloudsecurityalliance.org/research/csa-research-note-hermes-agent-cves-20260504-csa-styled/ ; https://neuraltrust.ai/blog/hermes-agent-security ; https://advisories.gitlab.com/pkg/pypi/hermes-agent/ ; https://github.com/NousResearch/hermes-agent/issues/40889
- goose: README; in-repo `documentation/docs/guides/managing-tools/goose-permissions.md`, `guides/security/adversary-mode.md`, `guides/security/prompt-injection-detection.md`; https://goose-docs.ai/docs/guides/tool-shim ; https://goose-docs.ai/blog/2025/04/11/finetuning-toolshim ; https://aaif.io/blog/can-mcp-help-a-small-local-model-shine-hands-on-with-goose
- pi: README (earendil-works/pi); Jini `packages/agent-runtime/src/defs/pi/index.ts`
- Letta Code: README; https://docs.letta.com/letta-code/headless/ ; https://docs.letta.com/letta-code/local-mode ; https://docs.letta.com/platform/acp
- OpenHands, Open Interpreter, Agent Zero, Crush (LICENSE.md), Cline, Kilo, Qwen Code, IronClaw, QwenPaw: READMEs on GitHub
- ACP agent list: https://agentclientprotocol.com/overview/agents
- Benchmarks: https://gist.github.com/simonw/3bff274abcbbbf8766e9437a542db248 (2026-02-27); https://www.tbench.ai/leaderboard/terminal-bench/2.1 (data loads dynamically; not readable)
- Anthropic third-party harness change: https://www.infoworld.com/article/4154435/anthropic-cuts-openclaw-access-from-claude-subscriptions-offers-credits-to-ease-transition.html (2026-04-06); https://www.theregister.com/2026/02/20/anthropic_clarifies_ban_third_party_claude_access ; https://venturebeat.com/technology/anthropic-cracks-down-on-unauthorized-claude-usage-by-third-party-harnesses
- Comparisons (vendor-written, treated as weak evidence): https://composio.dev/content/openclaw-vs-hermes-agent ; https://www.hongkiat.com/blog/openclaw-vs-hermes-agent/
- Local code: `/Users/la/Programming/Jini/packages/agent-runtime/src/{defs/*,native-runtime.ts,providers/tool-turn.ts}`, `/Users/la/Programming/Jini/packages/memory/README.md`
