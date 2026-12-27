export type AddOnContentTab = {
  id: string;
  label: string;
  title: string;
  hint?: string;
  icon?: 'sliders' | 'code';
  tag?: string;
};

/** Add text tabs here. Use unique, stable URL slugs of at most 24 characters per page. */
export const connectorContentTabs: readonly AddOnContentTab[] = [];

export const integrationContentTabs: readonly [AddOnContentTab, ...AddOnContentTab[]] = [
  {
    id: 'mcp-server', label: 'MCP Server', icon: 'sliders', tag: 'Soon',
    title: 'MCP Server is coming soon', hint: 'Connect compatible apps to this workspace.',
  },
  {
    id: 'webhooks', label: 'Webhooks', icon: 'code', tag: 'Soon',
    title: 'Webhooks are coming soon', hint: 'Send workspace events to another application.',
  },
];
