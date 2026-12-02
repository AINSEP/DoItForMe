import { rm } from 'node:fs/promises';
import path from 'node:path';
import { PluginInstallError, installSitePlugin, previewSitePluginInstall, readPluginArchive, type PluginInstallDeps } from '@jini-ai/plugins/host/node';
import type { ManifestHostPorts } from '@jini-ai/plugins/host';
import { hashUiFiles, readPluginContributions } from './contributions.ts';
import { archiveReader } from './archive.ts';

const unbound = (): never => { throw new Error('Executable plugins are unavailable in Do It For Me.'); };
const emptyDeclarations = { decls: [], errors: [] };

const manifestHost = {
  identityNamespace: 'difm',
  coreOwnerName: 'Do It For Me',
  pluginSdkBinding: {
    hookIds: [], beforeSaveHook: 'unused', hookSemantics: {}, runtimeSdkVersion: '0.1.0',
    readDefinedPlugin: unbound, buildSdk: ({ sdk }) => sdk, definePlugin: unbound,
  },
  capabilityVocabulary: [],
  declarativeContentTypes: {
    validateManifest: ({ manifest }) => ({ ...emptyDeclarations,
      errors: Array.isArray(manifest.contentTypes) && manifest.contentTypes.length
        ? [{ code: 'UNSUPPORTED_CONTRIBUTIONS', file: 'jini.plugin.json', message: 'Do It For Me does not support plugin content type contributions.' }] : [] }),
    parse: () => emptyDeclarations, plan: unbound, apply: unbound,
  },
} satisfies ManifestHostPorts;

export function bindRegularPackages({ userData }: { userData: string }) {
  const installDir = path.join(userData, 'plugins');
  const deps: PluginInstallDeps = {
    ...manifestHost, installDir, builtInIds: [], repo: { listAll: async () => [] }, conflicts: async () => [],
    archiveReader: (input) => readPluginArchive({ ...input, reader: archiveReader }),
    tierPolicy: {
      execution: 'in-process', siteErrors: () => [], allowLoad: () => false,
      checkInstall: ({ manifest, files }) => {
        if (manifest.tier !== 'tier-1' || [...files.keys()].some((name) => !/\.(?:md|json|txt)$/i.test(name))) {
          throw new PluginInstallError('PLUGIN_MANIFEST_INVALID', 'Do It For Me accepts declarative tier-1 packages with JSON and text files.');
        }
        hashUiFiles(files, readPluginContributions({ files }, 'regular')?.ui);
      },
    },
  };
  return {
    preview: ({ bytes }: { bytes: Uint8Array }) => previewSitePluginInstall({ archive: bytes, deps }),
    install: ({ bytes, digest }: { bytes: Uint8Array; digest: string }) =>
      installSitePlugin({ archive: bytes, expectedDigest: digest, deps }),
    remove: ({ id }: { id: string }) => rm(path.join(installDir, id), { recursive: true, force: true }),
    location: ({ id, version }: { id: string; version: string }) => path.join(installDir, id, version),
  };
}
