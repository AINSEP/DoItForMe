import { higgsfieldPluginId } from './higgsfield-package.ts';

const chartGuidance = 'Do It For Me currently renders pie charts through render_ui. Use its desktop schema from the tool catalog. For other chart types, offer an output supported by the current tools.';
const mediaGuidance = 'In Do It For Me, open Agent Plugins, enable Higgsfield, and use its Connect Higgsfield card for browser sign-in. ' +
  'Use list_external_mcp_tools and call_external_mcp_tool for current, granted Higgsfield tools. Use Integrations for discovery and generation grants. ' +
  'Ask the user to review the request in the native confirmation dialog before spending credits. Use async generation and check status by job ID. ' +
  'After an ambiguous generation response, check existing jobs instead of starting another generation. Return the finished asset URL or direct the user to Higgsfield Assets. ' +
  'Use the desktop tools above for this workflow. Keep credentials in the browser sign-in and host vault.';

const guidance: ReadonlyMap<string, string> = new Map([
  ['charts-echarts', chartGuidance],
  ['charts-recharts', chartGuidance],
  [higgsfieldPluginId, mediaGuidance],
]);

export function bundledPluginGuidance({ id, bundled }: { id: string; bundled?: true }) {
  return bundled ? guidance.get(id) : undefined;
}
