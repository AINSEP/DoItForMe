# S4 Jini swap audit

Audited origin/main at `63eb3865` against Jini’s CAPABILITIES.md and the workspace’s installed package exports, declarations and implementations. All four DIFM implementations are present on that baseline. Each row has a compatibility gap, so this PR records the audit without migrating product code or stored data.

- Row 82. JINI GAP: @jini-ai/ui/tab-strip/TabBar - 0.7.23 renders horizontal tabs without an orientation or grouping API and provides no tab IDs or aria-controls for the host panel - needed by apps/desktop/src/renderer/components/SideTabs.tsx:25 and apps/desktop/src/renderer/components/SectionTabs.tsx:31.
- Row 61. JINI GAP: @jini-ai/voice/browser and @jini-ai/voice/desktop/preload - neither entry point is installed or declared by Desktop or the chat feature at the pinned baseline, so browser capture and native speech IPC parity could not be verified - needed by apps/desktop/src/renderer/audio/record-audio.ts:21 and apps/desktop/src/main/audio.ts:124.
- Row 68. JINI GAP: @jini-ai/agent-plugins/ainsep-browser/launch-mcp.mjs - 0.7.24 provides a standalone launcher but no importable companion discovery or status API for DIFM’s version reporting, live inventory and run binding - needed by apps/desktop/src/main/ainsep/service.ts:103 and apps/desktop/src/main/ainsep/service.ts:134.
- Row 21. JINI GAP: @jini-ai/agent-plugins/calendar/lib/sqlite-store.mjs/createSqliteCalendarStore - 0.7.24 hard-deletes events and has no tombstone or restore API to preserve existing Trash entries, event IDs and revision history through remove, restore and purge - needed by plugins/agent/difm-calendar/src/adapters/index.mts:24.

The locked dependencies were available for inspection. pnpm’s install reported ignored dependency build scripts. The local Oxlint and tsrs quick checks found no changed source files. CI owns the test run.
