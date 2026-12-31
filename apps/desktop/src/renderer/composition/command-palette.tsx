import { openRoute } from '@difm/contracts/route-location';
import { CommandPalette, useCommandPaletteView, useT, useWiredCommandPalette, type CommandPaletteItem } from '@jini-ai/ui';
import type { AdminNavGroup } from '@jini-ai/core/contracts/site/nav';
import type { CalendarBridge } from '@difm/contracts/calendar';
import { useCallback, useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { itemLabel, openCalendarPage } from '../nav/page-targets.ts';
import { IconButton } from '../shared/IconButton.tsx';
import { isMac, runPageReload, runPageStep } from '../shared/ShellChrome.tsx';
import { hasWorkspaceModal } from '../components/workspace-overlay-focus.ts';
import { readPageHistory } from '../page-history.ts';
import '@jini-ai/ui/styles/command-palette.css';

type Translate = ReturnType<typeof useT>;
type Entry = CommandPaletteItem & { run: () => void };

export interface CommandPaletteProps {
  readonly groups: readonly AdminNavGroup[];
  readonly calendar?: CalendarBridge;
  readonly commandBridge: boolean;
  /** Absent when there is no assistant to talk to. */
  readonly newChat?: () => void;
  /** Absent on the Chat page, which has no side panel. */
  readonly toggleAssistant?: () => void;
  readonly useTHook?: typeof useT;
}

const shortcutHint = isMac ? '⇧⌘P' : 'Ctrl+Shift+P';
const ariaShortcut = `${isMac ? 'Meta' : 'Control'}+Shift+P`;

/** Only actions that change what is on screen: nothing here sends, spends, posts or deletes. */
function actionEntries({ commandBridge, newChat, toggleAssistant }: CommandPaletteProps, t: Translate): Entry[] {
  const history = readPageHistory();
  const actions: [id: string, name: string, run: (() => void) | undefined][] = [
    ['new-chat', t('New chat'), newChat],
    ['assistant', t('Open or close the assistant'), toggleAssistant],
    ['back', t('Go back'), history.canGoBack ? () => runPageStep('back', commandBridge) : undefined],
    ['forward', t('Go forward'), history.canGoForward ? () => runPageStep('forward', commandBridge) : undefined],
    ['reload', t('Reload this page'), () => runPageReload(commandBridge)],
  ];
  const kind = t('Action');
  return actions.flatMap(([id, name, run]) => run ? [{ id: `action:${id}`, name, kind, run }] : []);
}

/** The sidebar's own list, so a page that appears or goes away there does so here too. Hidden links stay findable. */
function pageEntries({ groups, calendar }: CommandPaletteProps, t: Translate): Entry[] {
  return groups.flatMap((group) => group.items.map((item) => ({
    id: `page:${item.id}`, name: itemLabel(item, t), kind: group.label ? t(group.label) : t('Page'), keywords: item.id,
    run: () => {
      if (item.id === 'calendar' && calendar) openCalendarPage(calendar);
      else openRoute(item.href);
    },
  })));
}

function isPaletteShortcut(event: KeyboardEvent) {
  return (event.metaKey || event.ctrlKey) && event.shiftKey && !event.altKey && !event.repeat && event.key.toLowerCase() === 'p';
}

function usePaletteShortcut(show: () => void) {
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (!isPaletteShortcut(event) || hasWorkspaceModal()) return;
      event.preventDefault();
      show();
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [show]);
}

/** The palette closes itself on Escape; marking the key handled keeps the assistant dock behind it open. */
function claimEscape(event: ReactKeyboardEvent) {
  if (event.key === 'Escape') event.preventDefault();
}

function PaletteOverlay({ close, useTHook = useT, ...props }: CommandPaletteProps & { close: () => void }) {
  const t = useTHook();
  const entries = [...actionEntries(props, t), ...pageEntries(props, t)];
  // A portal: the page column is inert while the narrow-window assistant drawer is open.
  return createPortal(<div className="difm-command-palette" onKeyDown={claimEscape}>
    <CommandPalette items={entries} onClose={close} placeholder={t('Search pages and actions')}
      onSelect={({ id }) => entries.find((entry) => entry.id === id)?.run()}
      useWiredCommandPalette={useWiredCommandPalette} useTHook={useTHook} useCommandPaletteViewHook={useCommandPaletteView} />
  </div>, document.body);
}

export function CommandPaletteLauncher(props: CommandPaletteProps) {
  const { useTHook = useT } = props;
  const t = useTHook();
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  usePaletteShortcut(show);
  return <>
    <IconButton label={`${t('Search pages and actions')} (${shortcutHint})`} icon="command-line"
      aria-keyshortcuts={ariaShortcut} aria-haspopup="dialog" onClick={show} />
    {open && <PaletteOverlay {...props} close={close} />}
  </>;
}
