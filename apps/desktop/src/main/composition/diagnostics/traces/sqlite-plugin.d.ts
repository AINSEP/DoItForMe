declare module '@jini-ai/provider-plugins/observability-sqlite-trace/0.7.16/server/index.mjs' {
  type Capture = ReturnType<typeof import('@jini-ai/plugins/host').createPluginContributionCapture>;
  const plugin: { definition: { setup(sdk: Pick<Capture, 'providers'>): void } };
  export default plugin;
}
