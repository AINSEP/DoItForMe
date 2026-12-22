import type { I18nContextValue } from '@jini-ai/ui';
import { useSyncExternalStore } from 'react';
import type { ChatProgress } from './chat-progress.js';

const labels: Readonly<Record<string, string>> = {
  idle: 'No response yet. You can keep waiting, or choose Stop and try again.',
  prepare: 'Preparing your reply…',
  'doc.read': 'Reading doc…',
  'doc.insert': 'Writing section…',
  'doc.replace_section': 'Writing section…',
  'doc.rewrite_selection': 'Writing selection…',
  'doc.replace_text': 'Replacing text…',
  'doc.format': 'Formatting doc…',
  'doc.insert_image': 'Inserting image…',
  'sheet.read_range': 'Reading spreadsheet…',
  'sheet.set_range': 'Writing spreadsheet…',
  'sheet.add_rows': 'Writing spreadsheet…',
  'deck.get': 'Reading slides…',
  'deck.add_slide': 'Writing slides…',
  'deck.update_slide': 'Writing slides…',
  'view.get': 'Reading page…',
  'page.update': 'Updating page…',
};

export function ChatProgressLine({ progress, busy, useTranslate }: { progress: ChatProgress; busy: boolean; useTranslate: () => I18nContextValue['t'] }) {
  const t = useTranslate();
  const step = useSyncExternalStore(progress.subscribe, progress.get);
  if (!busy || !step) return null;
  const label = labels[step];
  return label ? <p className="difm-chat-note" role="status">{t(label)}</p> : null;
}
