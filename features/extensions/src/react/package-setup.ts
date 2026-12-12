import type { InstalledPackage } from '@difm/contracts';

// The list and inspector share the registry's requirements. Group labels
// without losing later instructions when a package needs both sign-in and a key.
export function packageSetupText(plugin: Pick<InstalledPackage, 'setup'>, t: (text: string) => string, pluginText: (text: string) => string) {
  const groups = new Map<string, string[]>();
  for (const { label, instruction } of plugin.setup ?? []) {
    const labels = groups.get(instruction) ?? [];
    if (label) labels.push(pluginText(label));
    groups.set(instruction, labels);
  }
  if (!groups.size) return undefined;
  const steps = [...groups].map(([instruction, labels]) => labels.length ? `${t(instruction)} (${labels.join(', ')})` : t(instruction));
  return [t('Needs setup'), ...steps].join(' · ');
}
