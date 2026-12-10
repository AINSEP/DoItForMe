import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { useT } from '@jini-ai/ui';
import { Glyph } from '../shared/IconButton.tsx';
import { pageExamples } from '../../contracts/page-examples.ts';
import { claimExamples, examplesOwner, setExamplesShown, subscribeExamples, useExamplesShown } from './examples-state.ts';
import './examples.css';

/** The route ID of the open page, so shared headings and empty states know which examples to show. */
export const ExamplePageContext = createContext<string | undefined>(undefined);

/** Opens a new chat with a draft (never sent), so "Use this" creates nothing until the user sends it. */
export const ExampleDraftContext = createContext<((prompt: string) => void) | undefined>(undefined);

export function usePageCaption() {
  const t = useT();
  const examples = pageExamples(useContext(ExamplePageContext));
  return examples ? t(examples.caption) : undefined;
}

/** "Show examples" on the page heading: an icon button with a translated tooltip, remembered per page. */
export function ExamplesToggle({ useTranslate = useT, useShown = useExamplesShown }: { useTranslate?: typeof useT; useShown?: typeof useExamplesShown }) {
  const t = useTranslate();
  const page = useContext(ExamplePageContext);
  const shown = useShown(page);
  if (!pageExamples(page)) return null;
  const label = t(shown ? 'Hide examples' : 'Show examples');
  return <button type="button" className="difm-icon-button difm-examples-toggle" aria-pressed={shown} aria-label={label} title={label}
    onClick={() => setExamplesShown(page!, !shown)}><Glyph name="lightbulb-line" size={16} /></button>;
}

/** Shows the page's examples under the heading (when turned on) or inside an empty list. */
export function ExamplesBlock({ rank, useTranslate = useT }: { rank: 'heading' | 'empty'; useTranslate?: typeof useT }) {
  const t = useTranslate();
  const page = useContext(ExamplePageContext);
  const draft = useContext(ExampleDraftContext);
  const examples = pageExamples(page);
  const [owner] = useState(() => Symbol('examples'));
  useEffect(() => examples ? claimExamples(owner, rank) : undefined, [examples, owner, rank]);
  const current = useSyncExternalStore(subscribeExamples, examplesOwner);
  if (!examples || current !== owner) return null;
  return <section className="difm-examples" aria-label={t('Examples of what this page holds. They are not your data.')} data-rank={rank}>
    <p className="difm-examples-intro">{t('Examples of what this page holds. They are not your data.')}</p>
    <ul className="difm-examples-list">
      {examples.items.map((item) => <li key={item.title} className="difm-example-item">
        <span className="difm-example-badge">{t('Example')}</span>
        <span className="difm-example-text">
          <span className="difm-example-title">{t(item.title)}</span>
          <span className="difm-example-note">{t(item.note)}</span>
        </span>
        {draft && <button type="button" className="difm-button difm-example-use" aria-label={t('Use this example: {title}', { title: t(item.title) })}
          onClick={() => draft(t(item.prompt))}>{t('Use this')}</button>}
      </li>)}
    </ul>
  </section>;
}
