/**
 * The themes a person or the assistant can pick, for the main process and the renderer alike.
 * DoItForMe comes first, which makes it the default. Each caller reads theme.css its own way
 * (the file system in main, Vite's raw import in the renderer) and passes the text in.
 */
import { defineBuiltInTheme, type BuiltInTheme } from '@jini-ai/theming';
import { glassTheme } from '@jini-ai/theming/glass';
import { classicTheme, glideTheme, monoTheme } from '@jini-ai/theming/themes';

export const defaultThemeId = 'difm';

export function builtInThemes(difm: { manifest: unknown; css: string }): [BuiltInTheme, ...BuiltInTheme[]] {
  return [defineBuiltInTheme(defaultThemeId, difm), classicTheme, glideTheme, monoTheme, glassTheme];
}
