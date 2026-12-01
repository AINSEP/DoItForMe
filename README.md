# Do It For Me (DIFM)

> [!WARNING]
> **Not ready for release. Do not use.** This is an early experiment: a bare desktop shell with no working features, no stable data format, and no security review. Expect everything to change or break.

Do It For Me is a planned desktop task manager that works from chat. Drop in a picture or a file, ask for an outcome, and choose an AI agent you already use. The first workflows are filling a PDF, tracking job applications, and helping with a Chrome tab you choose.

DIFM reuses the published `@jini-ai/*` 0.x stack that powers Tovu, including its desktop shell patterns, assistant chat, plugins, and MCP. DIFM has its own installer, local data, and permissions. It does not depend on the Tovu checkout or include website-making.

| Folder | What will live there |
| --- | --- |
| [apps/desktop](apps/desktop/) | The desktop shell, chat, sidebar, and trusted app wiring |
| [apps/chrome-extension](apps/chrome-extension/) | The AINSEP in Chrome companion extension |
| [apps/chrome-native-host](apps/chrome-native-host/) | The small local bridge between Chrome and DIFM |
| [features](features/) | DIFM-owned behavior such as saved visualizations and PDF workflows |
| [plugins/agent](plugins/agent/) | Bundled guidance and tool declarations for agents |
| [plugins/regular](plugins/regular/) | Bundled app extensions such as the Jobs page and its database schema |
| [development](development/) | Engineering notes and future cloud verification handoffs |
| [docs](docs/) | Product decisions and the plan for review |

Only a bare desktop shell exists (`apps/desktop`). Start with the [plan for confirmation](docs/PLAN.md) and the [decision log](docs/DECISIONS.md). To run it: `npm install && npm run dev` from the repo root (needs `codex login` for chat).
