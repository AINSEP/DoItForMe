import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { schedulesEs, type RecipeCatalogEntry } from '@difm/contracts';
import { builtinRecipes } from '../adapters/schedule/recipes/builtin.ts';
import { RecipePicker } from '../react/schedule/RecipePicker.tsx';
import type { TaskUi, Translate } from '../react/ui.ts';

const entry: RecipeCatalogEntry = {
  recipe: builtinRecipes[0]!, enabled: false, source: 'builtin', sourceLabel: 'Built-in',
  disabled: { reason: 'tools', plugin: 'Calendar' },
};

for (const { locale, catalog, expected } of [
  { locale: 'English', catalog: {}, expected: 'Connect Calendar so the required read tools are available.' },
  { locale: 'Spanish', catalog: schedulesEs, expected: 'Conecta Calendar para que estén disponibles las herramientas de lectura requeridas.' },
]) {
  test(`a disabled recipe explains how to connect in ${locale}`, () => {
    const t: Translate = (key, values) => ((catalog as Record<string, string>)[key] ?? key).replace('{plugin}', String(values?.['plugin']));
    const ui = { usePluginText: () => t, Glyph: () => null,
      WorkspaceDialog: ({ children }: { children: ReactNode }) => children } as unknown as TaskUi;
    const markup = renderToStaticMarkup(<RecipePicker ui={ui} entries={[entry]} timeZone="UTC" busy={false} close={() => {}} preview={() => {}} />);
    assert.ok(markup.includes(expected), markup);
  });
}
