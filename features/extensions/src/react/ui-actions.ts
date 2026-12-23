import type { SkillGroup, SkillGroupInventory, SkillGroupSave } from '@difm/contracts';
import type { ActionModesBridge, ComputerUseBridge, ConnectorSearchResult, ExternalMcpBridge, PluginBridge, SkillsBridge } from '@difm/contracts';

export interface PackageActions extends Pick<PluginBridge, 'list' | 'onChanged' | 'searchCatalog' | 'preview' | 'previewBundled'> {
  runSkillCatalog?: PluginBridge['skillCatalog'];
  runImportSkill?: PluginBridge['importSkill'];
  runEnableSkill?: PluginBridge['enableSkill'];
  runLayers: PluginBridge['layers'];
  runSaveNotes: PluginBridge['saveNotes'];
  runSaveImprovement: PluginBridge['saveImprovement'];
  runRemoveImprovement: PluginBridge['removeImprovement'];
  runRemove: PluginBridge['remove'];
  runPurge: PluginBridge['purge'];
  runInstall: PluginBridge['install'];
  runToggle: PluginBridge['toggle'];
  runConnect: PluginBridge['connect'];
  runFile: PluginBridge['file'];
  runControlSettings: PluginBridge['controlSettings'];
}

export interface IntegrationActions extends Pick<ExternalMcpBridge, 'list'> {
  runAdd: ExternalMcpBridge['add'];
  runCheck: ExternalMcpBridge['check'];
  runCredential: ExternalMcpBridge['credential'];
  runGrant: ExternalMcpBridge['grant'];
  runRemove: ExternalMcpBridge['remove'];
  runSignIn(input: { id: string }): Promise<void>;
  runSearch(input: { source: 'directory' | 'registry'; query?: string; cursor?: string }): Promise<ConnectorSearchResult>;
}
export type ActionModeActions = Pick<ActionModesBridge, 'onChanged'> & { run: ActionModesBridge['request'] };
export type ComputerActions = Pick<ComputerUseBridge, 'onChanged'> & { run: ComputerUseBridge['request'] };
export type SkillReviewActions = Pick<SkillsBridge, 'onChanged'> & { run: SkillsBridge['request'] };

export type SkillGroupActions = {
  list: () => Promise<SkillGroupInventory>;
  save: (input: SkillGroupSave) => Promise<SkillGroup>;
  remove: (input: { id: string; expectedRevision: number }) => Promise<{ id: string }>;
  subscribe: (listener: () => void) => () => void;
};
