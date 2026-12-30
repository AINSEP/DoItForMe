import { type ExtensionReporter } from '../../core/tool-failure.ts';
import type { ChatPluginTurnSlot, ChatPluginUsage } from '@difm/contracts';
import { loadPluginInputSchema } from '../../tools/plugin-load.ts';
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { createAutomaticAgentPluginUse, readChatAgentPluginState, type AgentPluginSearchCandidate, type ChatAgentPluginState, type ChatAgentPlugins } from '@jini-ai/agent-plugins/lifecycle';
import { createScopedAutomaticPluginRuns, type AskAgentPluginChoice } from '@jini-ai/agent-plugins/site/automatic-agent-plugins';
import type { AgentToolDefinition, Principal } from '@jini-ai/core';
import type { ChatDeleteSurfaceDeps } from '@jini-ai/core/contracts/site/daemon-surface-exchanges';
import type { AgentPluginGuidanceOffer } from '@jini-ai/core/contracts/site/daemon';
import { bindAgentPluginCandidates, bindAgentPluginResolver, formatPluginToolPointer } from './auto-candidates.ts';
import { explainMatches, type AutoPluginLoaded } from '../../core/auto-plugin-report.ts';
import type { PluginPackages } from './packages.ts';

export type AutoPluginMatch = { id: string; name: string; why: string };
/** What Jini's chat usage strip reads: the chat's plugin decision, exclusions and the plugins in use. */
export type AgentPluginUsage = ChatPluginUsage & { state: ChatAgentPluginState };
export type AutoPluginTurn = ChatPluginTurnSlot & { report?: (loaded: AutoPluginLoaded) => void };

export const agentPluginPrincipal: Principal = { id: 'desktop-operator', roles: ['owner'] };
const workspaceId = 'difm';
/** CLI engines receive the overlay as an argument; prefer the catalog once the full text exceeds this. */
const maxFullGuidanceBytes = 32_000;
const discoveryPointer = 'Agent Plugins may have guidance for this request. Find one with invoke plugin.searchLocal and load it with invoke plugin.load before acting in its domain.';

/** Tool id of Jini's load registration; the command registry exposes it as plugin.load. */
export const loadAgentPluginToolId = 'load_agent_plugin';

export const loadAgentPluginCatalog: AgentToolDefinition[] = [{
  name: loadAgentPluginToolId,
  description: 'Load an installed Agent Plugin’s guidance, skill instructions, or supporting file into the current turn.\nUse when: loading domain guidance for a pluginId found via plugin.searchLocal before acting in that plugin’s domain.\nDon\'t use when: searching installed Agent Plugins by capability — use plugin.searchLocal instead; reading a general plugin manifest or notes — use plugin.readFile or plugin.readNotes instead; or enabling a disabled plugin — use plugin.enable instead.\nArguments: pluginId (non-empty plugin ID from plugin.searchLocal), optional skill (declared skill name within the plugin), and optional file (supporting file path relative to the skill folder, defaults to SKILL.md).\nReturns: Loaded plugin guidance text and status note (e.g. loaded, installed-but-inactive, excluded, untrusted, missing, off, cancelled, or unavailable).\nSide effects: None; read-only guidance load (inactive plugins return read-only guidance while keeping their tools unavailable).\nFails when: Input fails validation (INPUT), plugin/file cannot be resolved, or the turn signal is aborted.\nKeywords: load agent plugin, load skill guidance, read SKILL.md. Examples: "Load the guidance for the slide-design agent plugin"; "Read the supporting file for this plugin skill."',
  sideEffects: 'none', authorization: { permission: 'desktop.assistant.use' },
  inputSchema: loadPluginInputSchema(),
}];

function bindStateStore(db: DatabaseSync, report?: ExtensionReporter) {
  db.exec('CREATE TABLE IF NOT EXISTS chat_agent_plugin_state (conversation_id TEXT PRIMARY KEY, state TEXT NOT NULL) STRICT');
  const select = db.prepare('SELECT state FROM chat_agent_plugin_state WHERE conversation_id = ?');
  const upsert = db.prepare(`INSERT INTO chat_agent_plugin_state (conversation_id, state) VALUES (?, ?)
    ON CONFLICT(conversation_id) DO UPDATE SET state = excluded.state`);
  const parse = (raw: string | undefined): unknown => {
    try { return raw ? JSON.parse(raw) : undefined; } catch (error) { report?.({ operation: 'extensions.guidance.state', error }); return undefined; }
  };
  const read = (conversationId: string) => readChatAgentPluginState({ value: parse((select.get(conversationId) as { state?: string } | undefined)?.state) });
  const save = (id: string, state: ChatAgentPluginState) => {
    upsert.run(id, JSON.stringify(state));
    return state;
  };
  return {
    read,
    /** One source of truth: exclusions only grow, so a chip removed in the chat survives a turn that started before it. */
    // A turn may add exclusions through a plugin choice, but must not reinstate exclusions the user cleared while it ran.
    write: (id: string, state: ChatAgentPluginState, initial: ChatAgentPluginState) => save(id, {
      ...state, excluded: [...new Set([...read(id).excluded, ...state.excluded.filter((entry) => !initial.excluded.includes(entry))])],
    }),
    exclude: (id: string, ids: readonly string[]) => save(id, { ...read(id), excluded: [...new Set(ids)] }),
  };
}

const modes: readonly ChatAgentPlugins[] = ['auto', 'ask', 'off'];

function bindPreferences({ read, write }: { read: () => unknown; write: (mode: ChatAgentPlugins) => void }) {
  const mode = (): ChatAgentPlugins => modes.find((value) => value === read()) ?? 'auto';
  return {
    mode: () => Promise.resolve(mode()),
    snapshot: () => Promise.resolve({ mode: mode(), revisionSeq: modes.indexOf(mode()) }),
    saveAuto: () => { write('auto'); return Promise.resolve(); },
  };
}

type Ports = { report?: ExtensionReporter;
  db: DatabaseSync; packages: Pick<PluginPackages, 'find' | 'effectiveFile' | 'listRecords' | 'rankAgentPlugins'>;
  readMode: () => unknown; writeMode: (mode: ChatAgentPlugins) => void;
};

/** The installed catalog is available via command. Only matched guidance belongs in the turn. */
function pickVariant(offer: AgentPluginGuidanceOffer) {
  if (!offer.fullSections.length) return { variant: 'none' as const, text: '', delivered: [] };
  const text = offer.fullSections.map((section) => section.text).join('\n\n');
  if (Buffer.byteLength(text) <= maxFullGuidanceBytes) {
    return { variant: 'full' as const, text, delivered: offer.fullSections.map(({ pluginId }) => pluginId) };
  }
  return { variant: 'pointer' as const, text: discoveryPointer, delivered: [] };
}

type RunDeps = Parameters<typeof createScopedAutomaticPluginRuns>[0]['deps'];

// A single keyword scores four in Jini. Generic words like "reply" do not warrant a skill load.
const singleKeywordScore = 4;

const loadCopy: RunDeps['copy'] = {
    preferenceBeforeAnswer: 'Your Agent Plugins setting changed before this card opened. Nothing was loaded.',
    preferenceAfterAnswer: 'Your Agent Plugins setting changed while this card was open. Nothing was loaded.',
    loadNotes: ({ pluginId }) => ({
      loaded: '',
      'installed-but-inactive': `Read-only guidance from an installed plugin that is off. Its tools stay unavailable until the owner enables ${pluginId}.`,
      excluded: 'This plugin is excluded from this chat. No guidance was loaded.',
      untrusted: 'This plugin failed the installed-package check. No guidance was loaded.',
      missing: 'This plugin is not installed. No guidance was loaded.',
      off: 'Agent Plugins are off for this chat. No guidance was loaded.',
      cancelled: 'The plugin load was cancelled. No guidance was loaded.',
      unavailable: 'This plugin\'s guidance could not be read. No guidance was loaded.',
    }),
};

type Store = ReturnType<typeof bindStateStore>;
type TurnInput = { conversationId: string; query: string; turn: AutoPluginTurn; signal: AbortSignal };

function turnContext(store: Store, { conversationId, query, turn, signal }: TurnInput) {
  const initial = store.read(conversationId);
  let published = false;
  return {
    principal: agentPluginPrincipal, conversationId, state: initial, query: query.slice(0, 16_000), pinned: [], signal,
    emitSurface: ({ channel, payload }: { channel: string; payload: Record<string, unknown> }) => {
      if (channel === 'text_delta' && typeof payload['delta'] === 'string') turn.notice?.(payload['delta'].trim());
      return Promise.resolve();
    },
    // A no-match turn can finish without a lifecycle publication. Supersede the
    // previous strip even then, without writing the turn's stale initial state.
    publishIfSilent: () => {
      if (!signal.aborted && !published) turn.usage?.({ conversationId, state: store.read(conversationId), plugins: [] });
    },
    publish: ({ conversationId: id, state, plugins }: AgentPluginUsage) => {
      const saved = store.write(id, state, initial);
      published = true;
      turn.usage?.({ conversationId: id, state: saved, plugins: plugins.filter(({ id }) => !saved.excluded.includes(id)) });
      return Promise.resolve();
    },
  };
}

/** Jini hands the cause to `reporter` and only user copy to `warn`, so the incident is recorded from the reporter. */
export function guidanceFailurePorts(report: Ports['report']) {
  return {
    reporter: { record: ({ error }: { error: unknown }) => {
      report?.({ operation: 'extensions.guidance.prepare', error });
      return { errorId: '' };
    } },
    // The reporter above already recorded this failure.
    warn: () => undefined,
  };
}

function buildRuns({ packages, readMode, writeMode, list, rank, askAgentPluginChoice, report }: Omit<Ports, 'db'> & Pick<RunDeps, 'list' | 'rank'> & {
  askAgentPluginChoice: AskAgentPluginChoice;
}) {
  return createScopedAutomaticPluginRuns({ deps: {
    workspaceId, preferences: bindPreferences({ read: readMode, write: writeMode }), siteTitleReady: Promise.resolve(),
    list, rank, resolveForEntry: () => bindAgentPluginResolver({ packages, report }), formatPluginToolPointer,
    createAutomaticAgentPluginUse, readChatAgentPluginState,
    catalog: loadAgentPluginCatalog, metadata: {}, derivedRisk: new Map([[loadAgentPluginToolId, 'none']]),
    catalogModule: 'features/extensions/src/adapters/plugins/auto-plugin-runs.ts',
    copy: loadCopy,
    ...guidanceFailurePorts(report),
  }, surfaces: {} as ChatDeleteSurfaceDeps, askAgentPluginChoice });
}

function pluginChoices() {
  const asks = new Map<string, NonNullable<AutoPluginTurn['ask']>>();
  const askAgentPluginChoice: AskAgentPluginChoice = async ({ conversationId, matches, signal }) => {
    const ask = asks.get(conversationId);
    const allowed = ask ? await ask({ matches, signal }) : false;
    return allowed ? { action: 'use', selected: matches.map(({ id }) => id) } : { action: 'skip', selected: [] };
  };
  return { asks, askAgentPluginChoice };
}

/** Jini's automatic plugin runs over DIFM's plugin registry, preferences and per-chat state. */
export function createDesktopAutoPlugins({ db, packages, readMode, writeMode, report }: Ports) {
  const store = bindStateStore(db, report);
  const { asks, askAgentPluginChoice } = pluginChoices();
  const candidates = bindAgentPluginCandidates({ packages });
  const list = () => Promise.resolve(candidates());
  const rank = (input: { query: string; candidates: readonly AgentPluginSearchCandidate[]; limit: number }, options?: { automatic?: boolean }) =>
    packages.rankAgentPlugins(input, options).filter(({ score }) => !options?.automatic || score > singleKeywordScore);
  const runs = buildRuns({ packages, readMode, writeMode, list, rank, askAgentPluginChoice, report });

  /** Offer, choose the variant that fits the CLI argument, then commit only what was delivered in full. */
  async function guidanceForTurn({ conversationId, query, turn, signal }: TurnInput) {
    if (!query.trim()) return '';
    const scope = { runId: turn.turnId, attempt: 1, principalId: agentPluginPrincipal.id };
    if (turn.ask) asks.set(conversationId, turn.ask);
    try {
      const context = turnContext(store, { conversationId, query, turn, signal });
      const offer = await runs.offer({ runId: turn.turnId, messageId: turn.turnId, context,
        scope, offerId: randomUUID(), isAttemptLive: () => Promise.resolve(!signal.aborted) });
      const chosen = pickVariant(offer);
      await runs.commit({ scope, offerId: offer.offerId, deliveredIds: chosen.delivered });
      context.publishIfSilent();
      // Only a turn with matching plugins gets a chat row and Activity entry; the bare catalog is not a load.
      if (offer.fullSections.length && chosen.variant !== 'none') {
        const candidates = await list();
        turn.report?.({ variant: chosen.variant, bytes: Buffer.byteLength(chosen.text),
          plugins: explainMatches({ query, candidates, ids: offer.fullSections.map(({ pluginId }) => pluginId), ranked: rank({ query, candidates, limit: 8 }, { automatic: true }) }) });
      }
      return chosen.text;
    } catch (error) {
      if (!signal.aborted) report?.({ operation: 'extensions.guidance.turn', error });
      return '';
    } finally {
      if (asks.get(conversationId) === turn.ask) asks.delete(conversationId);
    }
  }

  return {
    guidanceForTurn,
    forget: ({ turnId }: { turnId: string }) => { runs.forget({ runId: turnId }); },
    prepareGuidance: runs.prepareGuidance,
    loadRegistration: runs.loadRegistration,
    list, rank,
    exclusions: (id: string) => store.read(id).excluded,
    /** Exclusions chosen in the chat's usage strip; later turns in that chat skip these plugins. */
    exclude: ({ conversationId, excluded }: { conversationId: string; excluded: readonly string[] }) => store.exclude(conversationId, excluded),
    mode: () => modes.find((value) => value === readMode()) ?? 'auto',
  };
}

export type DesktopAutoPlugins = ReturnType<typeof createDesktopAutoPlugins>;
