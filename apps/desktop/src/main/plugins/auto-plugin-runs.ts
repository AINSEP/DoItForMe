import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { createAutomaticAgentPluginUse, readChatAgentPluginState, type AgentPluginSearchCandidate, type ChatAgentPluginState, type ChatAgentPlugins } from '@jini-ai/agent-plugins/lifecycle';
import { createScopedAutomaticPluginRuns, type AskAgentPluginChoice } from '@jini-ai/agent-plugins/site/automatic-agent-plugins';
import type { AgentToolDefinition, Principal } from '@jini-ai/core';
import type { ChatDeleteSurfaceDeps } from '@jini-ai/core/contracts/site/daemon-surface-exchanges';
import type { AgentPluginGuidanceOffer } from '@jini-ai/core/contracts/site/daemon';
import { bindAgentPluginResolver, formatPluginToolPointer, listAgentPluginCandidates } from './auto-candidates.ts';
import { explainMatches, type AutoPluginLoaded } from './auto-plugin-report.ts';
import type { PluginPackages } from './packages.ts';

export type AutoPluginMatch = { id: string; name: string; why: string };
/** What Jini's chat usage strip reads: the chat's plugin decision, exclusions and the plugins in use. */
export type AgentPluginUsage = { conversationId: string; state: ChatAgentPluginState; plugins: readonly { id: string; name: string }[] };
export type AutoPluginTurn = {
  turnId: string;
  signal?: AbortSignal;
  ask?: (input: { matches: readonly AutoPluginMatch[]; signal: AbortSignal }) => Promise<boolean>;
  report?: (loaded: AutoPluginLoaded) => void;
  notice?: (text: string) => void;
  usage?: (usage: AgentPluginUsage) => void;
};

export const agentPluginPrincipal: Principal = { id: 'desktop-operator', roles: ['owner'] };
const workspaceId = 'difm';
/** CLI engines receive the overlay as an argument; prefer the catalog once the full text exceeds this. */
const maxFullGuidanceBytes = 32_000;
const discoveryPointer = 'Agent Plugins may have guidance for this request. Find one with invoke plugin.searchLocal and load it with invoke plugin.load before acting in its domain.';

/** Tool id of Jini's load registration; the command registry exposes it as plugin.load. */
export const loadAgentPluginToolId = 'load_agent_plugin';

export const loadAgentPluginCatalog = [{
  name: loadAgentPluginToolId,
  description: 'Load an installed Agent Plugin\'s guidance by pluginId before acting in its domain. Optional skill selects another declared skill and file reads a supporting file relative to that skill folder (default SKILL.md). Find ids with plugin.searchLocal.',
  sideEffects: 'none', authorization: { permission: 'desktop.assistant.use' },
  inputSchema: { type: 'object', additionalProperties: false, required: ['pluginId'], properties: {
    pluginId: { type: 'string', minLength: 1 }, skill: { type: 'string', minLength: 1 }, file: { type: 'string', minLength: 1 } } },
}] satisfies AgentToolDefinition[];

function bindStateStore(db: DatabaseSync) {
  db.exec('CREATE TABLE IF NOT EXISTS chat_agent_plugin_state (conversation_id TEXT PRIMARY KEY, state TEXT NOT NULL) STRICT');
  const select = db.prepare('SELECT state FROM chat_agent_plugin_state WHERE conversation_id = ?');
  const upsert = db.prepare(`INSERT INTO chat_agent_plugin_state (conversation_id, state) VALUES (?, ?)
    ON CONFLICT(conversation_id) DO UPDATE SET state = excluded.state`);
  const parse = (raw: string | undefined): unknown => {
    try { return raw ? JSON.parse(raw) : undefined; } catch { return undefined; }
  };
  const read = (conversationId: string) => readChatAgentPluginState({ value: parse((select.get(conversationId) as { state?: string } | undefined)?.state) });
  /** One source of truth: exclusions only grow, so a chip removed in the chat survives a turn that started before it. */
  const write = (conversationId: string, state: ChatAgentPluginState) => {
    const excluded = [...new Set([...read(conversationId).excluded, ...state.excluded])];
    const next = { ...state, excluded };
    upsert.run(conversationId, JSON.stringify(next));
    return next;
  };
  return {
    read, write,
    exclude: (conversationId: string, ids: readonly string[]) => write(conversationId, { ...read(conversationId), excluded: [...ids] }),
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

type Ports = {
  db: DatabaseSync; packages: Pick<PluginPackages, 'find' | 'effectiveFile' | 'listRecords' | 'rankAgentPlugins'>;
  readMode: () => unknown; writeMode: (mode: ChatAgentPlugins) => void;
};

/**
 * With no matching plugin, Jini's offer still carries the one-line-per-plugin catalog; that is sent as a catalog,
 * not as a full load. Otherwise prefer full text, then the catalog, then a discovery pointer that fits the CLI argument.
 */
function pickVariant(offer: AgentPluginGuidanceOffer) {
  const bytes = (text: string) => Buffer.byteLength(text);
  if (!offer.fullSections.length) return { variant: offer.fullPrefix ? 'catalog' as const : 'none' as const, text: offer.fullPrefix, delivered: [] };
  if (bytes(offer.fullPrefix) <= maxFullGuidanceBytes) {
    return { variant: 'full' as const, text: offer.fullPrefix, delivered: offer.fullSections.map(({ pluginId }) => pluginId) };
  }
  if (offer.catalogPrefix && bytes(offer.catalogPrefix) <= maxFullGuidanceBytes) return { variant: 'catalog' as const, text: offer.catalogPrefix, delivered: [] };
  return { variant: 'pointer' as const, text: discoveryPointer, delivered: [] };
}

type RunDeps = Parameters<typeof createScopedAutomaticPluginRuns>[0]['deps'];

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
  return {
    principal: agentPluginPrincipal, conversationId, state: store.read(conversationId), query: query.slice(0, 16_000), pinned: [], signal,
    emitSurface: ({ channel, payload }: { channel: string; payload: Record<string, unknown> }) => {
      if (channel === 'text_delta' && typeof payload['delta'] === 'string') turn.notice?.(payload['delta'].trim());
      return Promise.resolve();
    },
    publish: ({ conversationId: id, state, plugins }: AgentPluginUsage) => {
      turn.usage?.({ conversationId: id, state: store.write(id, state), plugins });
      return Promise.resolve();
    },
  };
}

function buildRuns({ packages, readMode, writeMode, list, rank, askAgentPluginChoice }: Omit<Ports, 'db'> & Pick<RunDeps, 'list' | 'rank'> & {
  askAgentPluginChoice: AskAgentPluginChoice;
}) {
  return createScopedAutomaticPluginRuns({ deps: {
    workspaceId, preferences: bindPreferences({ read: readMode, write: writeMode }), siteTitleReady: Promise.resolve(),
    list, rank, resolveForEntry: () => bindAgentPluginResolver({ packages }), formatPluginToolPointer,
    createAutomaticAgentPluginUse, readChatAgentPluginState,
    catalog: loadAgentPluginCatalog, metadata: {}, derivedRisk: new Map([[loadAgentPluginToolId, 'none']]),
    catalogModule: 'apps/desktop/src/main/plugins/auto-plugin-runs.ts',
    copy: loadCopy,
    warn: (error) => { console.warn('[difm] Agent Plugin guidance unavailable', error instanceof Error ? error.message : 'unknown error'); },
  }, surfaces: {} as ChatDeleteSurfaceDeps, askAgentPluginChoice });
}

/** Jini's automatic plugin runs over DIFM's plugin registry, preferences and per-chat state. */
export function createDesktopAutoPlugins({ db, packages, readMode, writeMode }: Ports) {
  const store = bindStateStore(db);
  const asks = new Map<string, NonNullable<AutoPluginTurn['ask']>>();
  const list = () => Promise.resolve(listAgentPluginCandidates({ packages }));
  const rank = (input: { query: string; candidates: readonly AgentPluginSearchCandidate[]; limit: number }, options?: { automatic?: boolean }) =>
    packages.rankAgentPlugins(input, options);
  const askAgentPluginChoice: AskAgentPluginChoice = async ({ conversationId, matches, signal }) => {
    const ask = asks.get(conversationId);
    const allowed = ask ? await ask({ matches, signal }) : false;
    return allowed ? { action: 'use', selected: matches.map(({ id }) => id) } : { action: 'skip', selected: [] };
  };
  const runs = buildRuns({ packages, readMode, writeMode, list, rank, askAgentPluginChoice });

  /** Offer, choose the variant that fits the CLI argument, then commit only what was delivered in full. */
  async function guidanceForTurn({ conversationId, query, turn, signal }: TurnInput) {
    if (!query.trim()) return '';
    const scope = { runId: turn.turnId, attempt: 1, principalId: agentPluginPrincipal.id };
    if (turn.ask) asks.set(conversationId, turn.ask);
    try {
      const offer = await runs.offer({ runId: turn.turnId, messageId: turn.turnId, context: turnContext(store, { conversationId, query, turn, signal }),
        scope, offerId: randomUUID(), isAttemptLive: () => Promise.resolve(!signal.aborted) });
      const chosen = pickVariant(offer);
      await runs.commit({ scope, offerId: offer.offerId, deliveredIds: chosen.delivered });
      // Only a turn with matching plugins gets a chat row and Activity entry; the bare catalog is not a load.
      if (offer.fullSections.length && chosen.variant !== 'none') {
        const candidates = await list();
        turn.report?.({ variant: chosen.variant, bytes: Buffer.byteLength(chosen.text),
          plugins: explainMatches({ query, candidates, ids: offer.fullSections.map(({ pluginId }) => pluginId), ranked: rank({ query, candidates, limit: 8 }, { automatic: true }) }) });
      }
      return chosen.text;
    } catch (error) {
      console.warn('[difm] Agent Plugin preflight failed', error instanceof Error ? error.message : 'unknown error');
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
    /** Exclusions chosen in the chat's usage strip; later turns in that chat skip these plugins. */
    exclude: ({ conversationId, excluded }: { conversationId: string; excluded: readonly string[] }) => store.exclude(conversationId, excluded),
    mode: () => modes.find((value) => value === readMode()) ?? 'auto',
  };
}

export type DesktopAutoPlugins = ReturnType<typeof createDesktopAutoPlugins>;
