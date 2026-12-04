# DIFM shell breakdown (for Open Marketing)

Paths are relative to `apps/desktop/src/renderer/` unless they start with `../` or a package name. DIFM pins `@jini-ai/*` at 0.7.4 (Open Marketing is on 0.7.5: align before copying). "Jini" = a published package import; "DIFM" = hand-rolled in this repo.

## 1. Chat page

Layout (`components/ChatPanel.tsx`, CSS in `components/assistant.css`, `components/chat-agent-picker.css`):
- Thread in the centre, the right-hand "Chats" list (`aside.difm-chat-history`) beside it, header on top.
- Header = `components/AssistantHeader.tsx`: Jini `ConversationTitle` (`@jini-ai/chat/react`, inline rename) + DIFM `IconButton`s: New chat (`edit-box-line`), panel toggle (`layout-right-line`).
- Chats list = `ChatHistory` in `AssistantHeader.tsx` -> `components/PastChats.tsx` (rows, rename/delete) + `components/ChatHistorySearch.tsx` (search box, jump-to-message via `focusMessage`). All DIFM. Under 760px it becomes an overlay drawer (`useHistoryView`, `hooks/use-narrow-window.ts`, `DRAWER_BELOW`). Open/closed state persists as `chatHistoryOpen` (`../contracts/app-data.ts`, `hooks/use-interface-preferences.ts`).

The pane and its pieces:
| Piece | Source |
|---|---|
| Whole thread + composer | Jini `ChatPane` from `@jini-ai/chat/react/chat-pane`, driven by DIFM hooks (`useDesktopChatPane` in `components/ChatQueue.tsx`) |
| Message list, tool-call rows ("Working…" via our en catalog override, `i18n/dictionaries.ts`) | Jini `@jini-ai/chat` (`MessageList`, `tool-call-display`) |
| Scroll-to-bottom button | Jini, `MessageList.hooks` in `@jini-ai/chat/react`; nothing of ours |
| "Using: <plugin> x" chips | Jini `AgentPluginUsage` (`@jini-ai/chat/react/features/chat-pane/components/AgentPluginUsage`); DIFM only feeds `agentPluginsMode` and exclusions (`components/use-agent-plugin-exclusions.ts`) |
| Composer, + attach, send, discovery menu | Jini `Composer` / `ComposerDiscovery`; DIFM supplies `composerSlots` (discovery groups, `ChatReferencePicker.tsx` for "chat-references") and file access (`hooks/use-attachment-access.ts`) |
| Mic (hold to talk) | DIFM: `audio/ChatAudio.tsx` (`useChatAudio`, `usePushToTalk`), placed in the composer's `footerLeadingAccessory` |
| Thumbs / feedback | DIFM: `ChatSkillMark` in `components/ChatSkillFeedback.tsx` (same slot) |
| Engine/model picker ("6.2 Sol") and effort ("Default") | Jini `AgentRuntimePicker` / `RuntimeDropUp` (chat-pane feature); DIFM supplies `agents` + `selection` via `hooks/use-agent-picker.ts` and `hooks/use-agent-inventory.ts` (Claude Code / Codex / agy only) |
| Approvals, secrets, charts, data views inside the thread | DIFM: `ChatApproval.tsx`, `ChatSecretCard.tsx`, `ChatSurfaces.tsx`, `ChatCharts.tsx`, `ChatDataView.tsx`; transport `chat-transport.ts` |
| Welcome, placeholder, queue/retry/progress lines | DIFM props/components: `ChatQueue.tsx`, `ChatProgress.tsx` |

Page vs docked assistant: ONE component, `ChatPanel`, mounted once in `App.tsx` (~line 170). On `#/chat` it renders full page (`data-view="page"`, no `dock` prop). On other pages the same instance is the side-panel dock (`dock={{onClose,onExpand}}`, `data-view="dock"`, hidden until opened). `useChatDock` (in `App.tsx`, ~line 207) holds open state (sessionStorage `assistantDockSessionKey`), `AssistantLauncher.tsx` is the toolbar button (`sparkling-2-line`, Cmd/Ctrl+K) plus `useAssistantCorner` (dock corner/side). The dock header (`DockChatActions`) swaps the panel toggle for new chat, `DockPastChats.tsx` popover, expand-to-Chat and close. Because it is one instance, both views share ONE conversation store: `hooks/use-session-chats.ts` (`useSessionChats`) over `bridge.history` (`ConversationBridge`, `../contracts/bridge.ts`), persisted by `../main/chat-database.ts` via `../main/chat-ipc.ts`. Linking: `#/chat?conversation=<id>&message=<id>` (`useLinkedChat`).

## 2. Dashboard (`#/dashboard`)

- Page: `pages/Dashboard.tsx` + `pages/dashboard.css` + `pages/dashboard-i18n.ts`. Contract `../contracts/dashboard.ts` (`dashboardSummary`, items carry `href` deep links). Data: `../main/dashboard.ts` (`dashboard.get` with `limit` 1-20, default 5; `dashboard.open`); the page re-fetches on every source's `onChanged` and each minute.
- Hook `useDashboard()`; rows `DashboardRow`; cards `DashboardCard`; summary line `DashboardSummaryLine`. Components are DIFM: `PageHeading` (`pages/PageLayout.tsx`), `.difm-card`, `.difm-count`, `.difm-button`.
- Sections in order: Urgent notifications (critical/high first, accent bar, severity chip; Open + Mark read), Approvals waiting (chat approvals + action items; Review), Overdue to-dos, To-dos due today (Open), Today's calendar, Schedule errors (24h), PDFs waiting for signing (Sign), Inbox waiting on you (tasks + paired-phone reviews). Header line: "N things need you now" / "All caught up…".
- Links: notification -> its target (also marks read), approvals -> `#/chat?...approval=` or action-items, tasks -> task page, calendar -> event, signing -> PDF draft (`dashboard.openSigning`), inbox -> `#/work-inbox`.
- Empty state: one check icon + sentence per card. "Showing 5 of N" footer when truncated. 1 column below ~50rem container width, 2 above (container query).
- Known gap: no "Mark done" button (needs a typed renderer command for `task.update`).

## 3. Navigation

- Panel registry: `nav/panels.ts` (`DIFM_PANELS`: id, title, nav label/group/order/icon as 18x18 stroke SVG path strings). `nav/nav-model.ts` = Jini `buildNav` over panels -> groups. `nav/sidebar-layout.ts` splits "fixed" groups (Dashboard, Chat) from named sortable sections and merges the saved order; `nav/sidebar-preferences.ts` persists it.
- Sidebar: `components/AppSidebar.tsx` composes Jini `Sidebar` (`Sidebar.Nav`, `Sidebar.Footer`, `Sidebar.RailToggle`, `useSidebar`, `NavSections`) from `@jini-ai/admin/react` with `useSidebarEmptyClickToggle` (`@jini-ai/admin/shell/hooks/...`). DIFM adds: collapsible section headers (`SectionHeader`, `.cms-group-toggle`) and drag-reorder / "Move to section" via the workspace package `@difm/sortable-nav` (`../../../packages/sortable-nav`: `SortableGroups/Group/Item`, `useSortableOrder`; styles `components/sidebar-order.css`). Rail mode below 900px (`RAIL_BELOW`), tooltips are Jini's.
- Header (`components/ShellChrome.tsx`, `Toolbar`), left to right: recording/mic = `../features/meeting/renderer/RecordingToolbar.tsx` (`useMeetingControls`); assistant launcher = `components/AssistantLauncher.tsx`; key/secrets = `components/api-keys/ApiKeysLauncher.tsx` (`ToolbarKeys` in `App.tsx`); settings gear = `components/SettingsMenu.tsx` (quick scheme/font/language popover, saves via `settings.set`); bell + unread badge + inbox popover = `pages/notifications/NotificationBell.tsx` (+ `notification-inbox.ts`, `notifications.css`). Icons: `components/IconButton.tsx` (`Glyph`, `IconButton` with required translated label/tooltip).
- Tokens: `styles/difm-theme.css`, `styles/themes.css`, `theme/difm-theme.ts`; rules in `development/design-system.md` (repo root).

## 4. Generic pieces worth upstreaming to Jini

| Piece (DIFM path) | Why generic | Suggested Jini home |
|---|---|---|
| `components/SettingsMenu.tsx` (gear popover: scheme, font, language, "All settings") | Any Jini admin app has scheme/font/locale; only the saver differs | `@jini-ai/admin` shell toolbar slot (`SettingsPopover`, takes preferences + onChange) |
| `pages/notifications/NotificationBell.tsx` + inbox | Bell, badge, popover, mark-read, severity are app-agnostic given a bridge | `@jini-ai/admin` `NotificationBell` / `NotificationInbox` over a small port interface |
| `components/PastChats.tsx`, `ChatHistorySearch.tsx`, `AssistantHeader.tsx` `ChatHistory`, `DockPastChats.tsx`, `hooks/use-session-chats.ts` | Chat history list/search/rename/drawer is needed by every Jini chat host | `@jini-ai/chat/react` `ChatHistoryPanel` + `useSessionChats(port)` |
| `App.tsx` `useChatDock`, `components/AssistantLauncher.tsx` (dock/FAB, corners, Cmd+K) | Page-or-dock single-instance assistant is a shell pattern | `@jini-ai/admin` `AssistantDock` / `useAssistantDock` |
| `pages/Dashboard.tsx` row/card/summary pieces, `pages/dashboard.css` | "What needs me now" list with severity chip, count, empty state, actions is generic; data comes from a port | `@jini-ai/ui-kit` `AttentionCard`, `AttentionRow`, `SeverityChip`; keep `dashboard.get` per app |
| `hooks/use-narrow-window.ts` + drawer/rail behaviour (`RAIL_BELOW`, `DRAWER_BELOW`) | Same breakpoints needed for sidebar rail and side panels | `@jini-ai/ui` `useNarrowWindow` + drawer primitive |
| `components/SideTabs.tsx` + `side-tabs.css` (settings sub-nav with section labels) | Standard settings layout | `@jini-ai/ui-kit` `SideTabs` |
| `components/IconButton.tsx` (`label` required -> aria-label + tooltip) | Enforces the icon-button-needs-tooltip rule | `@jini-ai/ui` `IconButton` |
| `.difm-button` rules (fit-content, `.is-block`, neutral/primary/tonal) in `styles.css` | Shared button contract | `@jini-ai/ui/styles` admin-widgets |
| `../../../packages/sortable-nav` | Already a standalone package | publish as `@jini-ai/sortable-nav` |

Notes for the copier: do not copy `bridge.ts`/`commands` wiring; replace with your own ports. Every control needs a registry command so the in-app AI can do the same thing (DIFM iron rule).
