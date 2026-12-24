import { useT } from '@jini-ai/ui';
import {
  Calendar as CalendarView, DateTime as DateTimeView, McpWidget as McpWidgetView, Timeline as TimelineView,
  EffectApproval as EffectApprovalView, ImportPage as ImportPageView, PluginPageAccess as PluginPageAccessView,
  TemplateUpgrade as TemplateUpgradeView, ViewForm as ViewFormView,
} from '@difm/views-design/react';
import type { ComponentProps } from 'react';
import type { ViewTarget, ViewsBridge } from '@difm/contracts';
import { invoke } from '../bridge.ts';
import { downloadOfficeFile } from './command-effects.ts';
import { useFormats } from '../i18n/index.ts';
import { PageDialog } from '../views/PageDialog.tsx';

export async function downloadSavedPage(target: ViewTarget) {
  const bundle = await invoke('view.pageExport', { type: 'pageExport', ...target });
  const title = bundle.draft.spec.title.replace(/[^\p{L}\p{N} _-]/gu, '_');
  downloadOfficeFile({ name: `${title}.difm-page.json`, mime: 'application/json', bytes: new TextEncoder().encode(JSON.stringify(bundle, null, 2)) });
}

// The original signature is called by the app's Custom and Views compatibility entries.
export function downloadPage(_bridge: ViewsBridge, target: ViewTarget) {
  return downloadSavedPage(target);
}

export function Calendar(props: Omit<ComponentProps<typeof CalendarView>, 'locale' | 'number'>) {
  const { locale, number } = useFormats();
  return <CalendarView {...props} locale={locale} number={number} />;
}
export function DateTime(props: Omit<ComponentProps<typeof DateTimeView>, 'locale' | 't'>) {
  const { locale, t } = useFormats();
  return <DateTimeView {...props} locale={locale} t={t} />;
}
export function McpWidget(props: Omit<ComponentProps<typeof McpWidgetView>, 't'>) {
  return <McpWidgetView {...props} t={useT()} />;
}
export function Timeline(props: Omit<ComponentProps<typeof TimelineView>, 'formats'>) {
  return <TimelineView {...props} formats={useFormats()} />;
}
export function EffectApproval(props: Omit<ComponentProps<typeof EffectApprovalView>, 't' | 'locale' | 'PageDialog' | 'decideEffect'> & { bridge: ViewsBridge }) {
  const { bridge: _bridge, ...view } = props;
  const { locale, t } = useFormats();
  return <EffectApprovalView {...view} t={t} locale={locale} PageDialog={PageDialog} decideEffect={(input) => invoke('view.effectDecision', { type: 'effectDecision', ...input })} />;
}
export function ImportPage(props: Omit<ComponentProps<typeof ImportPageView>, 't' | 'PageDialog' | 'reviewImport' | 'applyImport'> & { bridge: ViewsBridge }) {
  const { bridge: _bridge, ...view } = props;
  return <ImportPageView {...view} t={useT()} PageDialog={PageDialog}
    reviewImport={(source) => invoke('view.pageImportReview', { type: 'pageImportReview', source })}
    applyImport={(token, choices) => invoke('view.pageImport', { type: 'pageImport', token, choices })} />;
}
export function PluginPageAccess(props: Omit<ComponentProps<typeof PluginPageAccessView>, 't' | 'PageDialog' | 'changeAccess'> & { bridge: ViewsBridge }) {
  const { bridge: _bridge, ...view } = props;
  return <PluginPageAccessView {...view} t={useT()} PageDialog={PageDialog} changeAccess={(input) => invoke('page.pluginAccess', input)} />;
}
export function TemplateUpgrade(props: Omit<ComponentProps<typeof TemplateUpgradeView>, 't' | 'upgrade'> & { bridge: ViewsBridge }) {
  const { bridge: _bridge, ...view } = props;
  return <TemplateUpgradeView {...view} t={useT()} upgrade={(input) => invoke('view.templateUpgrade', input)} />;
}
export function ViewForm(props: Omit<ComponentProps<typeof ViewFormView>, 't'>) {
  return <ViewFormView {...props} t={useT()} />;
}
