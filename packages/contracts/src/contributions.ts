import type { Caller, Command } from '@difm/commands';

/** The feature's ./tools catalog, mounted by the app's single dispatcher. */
export type CommandCatalog<C extends Caller> = readonly Command<C>[];

export type SettingsContribution<Section> = { readonly id: string; readonly section: Section };
export type HealthContribution<Status, Context = void> = {
  readonly id: string;
  readonly check: (context: Context) => Status | Promise<Status>;
};
export type CommandContribution<C extends Caller> = {
  readonly id: string;
  readonly bind: (registrar: { register: (definition: Command<C>) => void }) => void;
};
export type ExtensionContribution<Entry> = { readonly id: string; readonly entry: Entry };
