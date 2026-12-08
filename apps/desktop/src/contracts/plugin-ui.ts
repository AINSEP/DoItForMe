export { pluginUi, type PluginUi, type WidgetDefinition, type TemplateDefinition, type WidgetEntry, type TemplateEntry, type CatalogMatch, type WidgetMount, widgetFramePath, widgetFrameScheme, catalogSearch, templateSelection, widgetAction, contributionId, dataSchema, uiVersion, type PluginPageClient, type PluginPageDefinition, type PluginPageEntry } from '@difm/contracts';
import type { PluginTemplateReview } from '@difm/contracts';
import type { ViewDraft } from './views.ts';
export type TemplateReview = PluginTemplateReview<ViewDraft>;
