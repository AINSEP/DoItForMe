import { RemixIcon, useI18n, useT } from '@jini-ai/ui';
import { useCallback, useState } from 'react';
import type { LibraryItem, LibraryLink } from '@difm/contracts';
import type { LibraryBridge, LibraryViewActions } from './library-state.js';
import type { LibraryPagePorts } from './LibraryPage.js';
import { useLibraryAction, useLibraryQuery } from './library-state.js';
import './library.css';

function LinkedFiles({ items, link, actions, action, onOpen, useTHook = useT }: {
  items: LibraryItem[]; link: LibraryLink; actions: LibraryViewActions;
  action: ReturnType<typeof useLibraryAction>; onOpen: (id: string) => void;
} & { useTHook?: typeof useT }) {
  const t = useTHook();
  return <ul className="difm-library-task-files">
    {items.map(({ id, name }) => <li key={id}>
      <button className="difm-library-document" onClick={() => onOpen(id)}>{name}</button>
      <button className="difm-button" disabled={action.busy} aria-label={t('Detach {v1}', { v1: name })}
        onClick={() => void action.run({ work: () => actions.run({ type: 'unlink', id, link }) })}>{t('Detach')}</button>
    </li>)}
  </ul>;
}

function useLinkedFiles({ library, taskId }: { library: LibraryBridge; taskId: string }) {
  const [offset, setOffset] = useState(0);
  const read = useCallback(() => library.request({ type: 'list',
    filter: { link: { kind: 'task', targetId: taskId }, limit: 20, offset },
  }), [library, taskId, offset]);
  const result = useLibraryQuery({ bridge: library, read });
  return { page: result?.data, error: result?.error, offset, setOffset };
}

function LinkedPagination({ page, useTHook = useT }: { page: ReturnType<typeof useLinkedFiles> } & { useTHook?: typeof useT }) {
  const t = useTHook();
  const { offset, setOffset, page: data } = page;
  if (!offset && !data?.more) return null;
  return <nav className="difm-library-controls" aria-label={t('Linked file pages')}>
    <button className="difm-button" disabled={offset === 0} onClick={() => setOffset(offset - 20)}>{t('Previous')}</button>
    <button className="difm-button" disabled={!data?.more} onClick={() => setOffset(offset + 20)}>{t('Next')}</button>
  </nav>;
}

function LinkedFileResults({ page, useTHook = useT, ...ports }: Omit<Parameters<typeof LinkedFiles>[0], 'items'> & {
  page: ReturnType<typeof useLinkedFiles>;
} & { useTHook?: typeof useT }) {
  const t = useTHook();
  if (page.error) return <p role="alert">{t(page.error)}</p>;
  if (!page.page) return <p role="status">{t('Loading linked files…')}</p>;
  return <>
    {page.page.items.length ? <LinkedFiles {...ports} items={page.page.items} /> : <p>{t('No files linked to this task.')}</p>}
    <LinkedPagination page={page} />
  </>;
}

export function TaskFiles({ taskId, library, actions, openFile, importMessage, useI18nHook = useI18n, useLinkedFilesHook = useLinkedFiles, useLibraryActionHook = useLibraryAction }: Pick<LibraryPagePorts, 'openFile' | 'importMessage'> & { library: LibraryBridge; taskId: string; actions: LibraryViewActions } & { useI18nHook?: typeof useI18n; useLinkedFilesHook?: typeof useLinkedFiles; useLibraryActionHook?: typeof useLibraryAction }) {
  const { t, locale } = useI18nHook();
  const page = useLinkedFilesHook({ taskId, library });
  const action = useLibraryActionHook();
  const pick = () => action.run({ work: async () => importMessage(await actions.run({ type: 'pick', taskId }), t, locale) });
  return <section className="difm-library-task">
    <div className="difm-library-controls"><h3>{t('Linked files')}</h3>
      <button type="button" className="difm-icon-button" disabled={action.busy} title={t('Import and attach')} aria-label={t('Import and attach')}
        onClick={() => void pick()}><RemixIcon name="attachment-2" size={16} /></button>
    </div>
    {action.status && <p role="status">{t(action.status)}</p>}
    {action.error && <p role="alert">{t(action.error)}</p>}
    <LinkedFileResults page={page} link={{ kind: 'task', targetId: taskId }} actions={actions} action={action} onOpen={openFile} />
  </section>;
}
