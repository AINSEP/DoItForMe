const chartGuidance = 'Do It For Me currently renders pie charts through render_ui. Use its desktop schema from the tool catalog. For other chart types, offer an output supported by the current tools.';

const guidance: ReadonlyMap<string, string> = new Map([
  ['charts-echarts', chartGuidance],
  ['charts-recharts', chartGuidance],
]);

export function bundledPluginGuidance({ id, bundled }: { id: string; bundled?: true }) {
  return bundled ? guidance.get(id) : undefined;
}
