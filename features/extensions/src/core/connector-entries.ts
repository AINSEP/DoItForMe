/**
 * The services offered in the connectors list. This file is the whole configuration:
 * adding a service means adding an entry here, and no code names any of them.
 */
export const connectorEntries: readonly unknown[] = [
  {
    id: 'linear',
    title: 'Linear',
    publisher: 'linear.app',
    description: 'Issues, projects and cycles in your Linear workspace.',
    url: 'https://mcp.linear.app/mcp',
  },
  {
    id: 'notion',
    title: 'Notion',
    publisher: 'notion.com',
    description: 'Pages and databases in your Notion workspace.',
    url: 'https://mcp.notion.com/mcp',
  },
];
