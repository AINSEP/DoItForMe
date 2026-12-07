import { z } from 'zod';
import { jsonOutput, command } from '../commands/actions.ts';
import type { DesktopRegistry } from '../commands/service.ts';
import { type PluginPageEntry } from '../../contracts/plugin-ui.ts';
import type { FrameCommandResult, PluginRuntimeRequest } from '../../contracts/plugin-pages.ts';
import { simulation, type bindPageEffects, type EffectOrigin } from './effects.ts';
import type { PluginPageGrants } from './page-grants.ts';
import type { ContributionCatalog } from './contribution-catalog.ts';
import { createWidgetMounts } from './widget-frame.ts';
import { pluginPageDocument } from './plugin-page-frame.ts';
import type { ViewStore } from './store.ts';

type Ports = { catalog: ContributionCatalog; grants: PluginPageGrants; effects: ReturnType<typeof bindPageEffects>;
  store: ViewStore; changed: () => void };
type MountTarget = { route: string; contribution: string; packageDigest: string };
type Invoke = Extract<PluginRuntimeRequest, { type: 'pluginPageCommand' }>;
const session = 'page.session';
const commandContracts = new Map<string, string>([[session, 'read'], [simulation, 'external']]);

export function supportedPageCommands(commands: PluginPageEntry['commands']) {
  return new Set(commands.map(({ id }) => id)).size === commands.length &&
    commands.every(({ id, version, scope }) => version === '1.0.0' && commandContracts.get(id) === scope);
}

function requirePage(catalog: ContributionCatalog, route: string) {
  const entry = catalog.panels().find(({ pluginId, routeKey }) => route === `plugin/${pluginId}/${routeKey}`);
  if (!entry || entry.trust !== 'reviewed-sandbox' || !entry.digest || !entry.artifact || !entry.artifactDigest) {
    throw new Error('This plugin page requires an enabled reviewed package and current access grants.');
  }
  return { entry, packageDigest: entry.digest, asset: entry.artifact, artifactDigest: entry.artifactDigest };
}

type Access = Omit<Extract<PluginRuntimeRequest, { type: 'pluginPageAccess' }>, 'type'>;

function accessTarget(ports: Ports, input: Access) {
  const page = ports.catalog.page(input.contribution);
  if (!page?.compatible || page.trust !== 'reviewed-sandbox' || page.digest !== input.digest) {
    throw new Error('The reviewed plugin page changed. Reopen access review.');
  }
  if (input.grant && !page.enabled) throw new Error('Enable the plugin in Add-ons before granting access.');
  return page;
}

function setAccess(ports: Ports, input: Access) {
  ports.grants.set(accessTarget(ports, input), input.grant);
}

export function registerPluginPageAccess(registry: DesktopRegistry, pages: ReturnType<typeof bindPluginPageRuntime>) {
  registry.register(command({ output: jsonOutput, id: 'page.pluginAccess', description: 'Ask the owner to grant or revoke access to one reviewed plugin page found by template.search. Pass its contribution ID, digest and grant boolean. After approval, open the returned page with navigation.open. Does not run page actions.',
    input: z.strictObject({ contribution: z.string().min(1).max(200), digest: z.string().regex(/^[a-f0-9]{64}$/u), grant: z.boolean() }),
    risk: 'external', riskFor: (_, caller) => caller.actor === 'user' ? 'local-reversible' : 'external',
    revision: (input) => JSON.stringify(pages.accessTarget(input)),
    approval: (input) => {
      const { title, requiresPermissions } = pages.accessTarget(input);
      return { title: input.grant ? 'Grant plugin page access?' : 'Revoke plugin page access?',
        detail: [title, ...requiresPermissions].join('\n'), confirmLabel: 'Confirm' };
    },
    apply: (input) => {
      const { pluginId, routeKey } = pages.accessTarget(input);
      pages.request({ ...input, type: 'pluginPageAccess' });
      return { page: `plugin/${pluginId}/${routeKey}`, granted: input.grant };
    } }));
}

function requireEffectView(store: ViewStore, origin: Extract<EffectOrigin, { kind: 'view' }>) {
  const { view } = store.current(origin);
  const props = view.spec.nodes.find(({ id }) => id === origin.node)?.props;
  const action = props?.[origin.slot];
  if (!action || typeof action !== 'object' || Array.isArray(action) || action['command'] !== simulation) {
    throw new Error('This action is unavailable. Review the current page.');
  }
}

function bindMounts({ catalog }: Ports) {
  const mounts = createWidgetMounts<MountTarget>();
  const make = (route: string) => {
    const { entry, packageDigest, artifactDigest } = requirePage(catalog, route);
    const token = mounts.add({ route, contribution: entry.qualifiedId, packageDigest }, artifactDigest);
    return { token, title: entry.title, commands: entry.commands };
  };
  const requireMount = (token: string) => {
    const { target, digest } = mounts.get(token);
    const page = requirePage(catalog, target.route);
    if (page.entry.qualifiedId !== target.contribution || page.packageDigest !== target.packageDigest || page.artifactDigest !== digest) {
      throw new Error('This plugin page revision has changed.');
    }
    return page;
  };
  const frame = async (token: string) => {
    const page = requireMount(token);
    const resource = await catalog.resource(catalog.packageOf(page.entry.pluginId), page.asset);
    if (requireMount(token).artifactDigest !== resource.digest) throw new Error('The reviewed page artifact changed.');
    return pluginPageDocument(token, resource.content);
  };
  const revokeUnavailable = () => mounts.revoke((target) => !catalog.panels().some((entry) =>
    entry.qualifiedId === target.contribution && entry.digest === target.packageDigest));
  return { make, requireMount, frame, revokeUnavailable, has: mounts.has, release: mounts.release };
}

function authorizeCommand(mounts: ReturnType<typeof bindMounts>, token: string, id: string) {
  const { entry } = mounts.requireMount(token);
  const declared = entry.commands.find((command) => command.id === id);
  if (!declared || declared.version !== '1.0.0' || commandContracts.get(id) !== declared.scope) {
    throw new Error('This command is outside this plugin page’s granted contract.');
  }
  return entry;
}

function invoke(ports: Ports, mounts: ReturnType<typeof bindMounts>, input: Invoke): FrameCommandResult {
  const entry = authorizeCommand(mounts, input.token, input.command);
  if (input.command === session) {
    z.null().parse(input.payload);
    return { value: entry.nav.label };
  }
  return { approval: ports.effects.prepare({ kind: 'plugin', contribution: entry.qualifiedId, mount: input.token }, input.payload) };
}

export function bindPluginPageRuntime(ports: Ports) {
  const mounts = bindMounts(ports);
  const authorizeEffect = (origin: EffectOrigin) => {
    if (origin.kind === 'view') return requireEffectView(ports.store, origin);
    const entry = authorizeCommand(mounts, origin.mount, simulation);
    if (entry.qualifiedId !== origin.contribution) throw new Error('The approval belongs to a different plugin page.');
  };
  return {
    accessTarget: (input: Access) => accessTarget(ports, input),
    ...mounts,
    request: (input: PluginRuntimeRequest) => {
      switch (input.type) {
        case 'pluginPageAccess':
          setAccess(ports, input);
          mounts.revokeUnavailable();
          ports.changed();
          return { complete: true as const };
        case 'pluginPageMount': return mounts.make(input.route);
        case 'pluginPageRelease': return mounts.release(input.token);
        case 'pluginPageCommand': return invoke(ports, mounts, input);
        case 'effectDecision': return ports.effects.decide(input, authorizeEffect);
      }
    },
  };
}
