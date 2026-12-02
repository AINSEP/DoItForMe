import { useFormats } from '../../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { useCallback, useState } from 'react';
import type { LibraryItem, LibraryLink } from '@difm/library';
import type { LibraryBridge } from '../../../contracts/library.ts';
import { LibraryItemDialog } from './LibraryItemDialog.tsx';
import { importMessage, useLibraryAction, useLibraryQuery, type LibrarySurface } from './library-state.ts';
import './library.css';

function LinkedFiles({ items, link, library, action, onOpen }: {
  items: LibraryItem[]; link: LibraryLink; library: LibraryBridge;
  action: ReturnType<typeof useLibraryAction>; onOpen: (id: string) => void;
}) {
  const t = useT();
  return <ul className="difm-library-task-files">
    {items.map(({ id, name }) => <li key={id}>
      <button className="difm-library-document" onClick={() => onOpen(id)}>{name}</button>
      <button className="difm-button" disabled={action.busy} aria-label={t('Detach {v1}', { v1: name })}
        onClick={() => void action.run({ work: () => library.request({ type: 'unlink', id, link }) })}>{t('Detach')}</button>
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

function LinkedPagination({ page }: { page: ReturnType<typeof useLinkedFiles> }) {
  const t = useT();
  const { offset, setOffset, page: data } = page;
  if (!offset && !data?.more) return null;
  return <nav className="difm-library-controls" aria-label={t('Linked file pages')}>
    <button className="difm-button" disabled={offset === 0} onClick={() => setOffset(offset - 20)}>{t('Previous')}</button>
    <button className="difm-button" disabled={!data?.more} onClick={() => setOffset(offset + 20)}>{t('Next')}</button>
  </nav>;
}

function LinkedFileResults({ page, ...ports }: Omit<Parameters<typeof LinkedFiles>[0], 'items'> & {
  page: ReturnType<typeof useLinkedFiles>;
}) {
  const t = useT();
  if (page.error) return <p role="alert">{t(page.error)}</p>;
  if (!page.page) return <p role="status">{t('Loading linked files…')}</p>;
  return <>
    {page.page.items.length ? <LinkedFiles {...ports} items={page.page.items} /> : <p>{t('No files linked to this task.')}</p>}
    <LinkedPagination page={page} />
  </>;
}

export function TaskFiles({ taskId, library, pdf }: LibrarySurface & { taskId: string }) {
  const { t, locale } = useFormats();
  const page = useLinkedFiles({ taskId, library });
  const action = useLibraryAction();
  const [selected, setSelected] = useState<string>();
  const item = page.page?.items.find(({ id }) => id === selected);
  const pick = () => action.run({ work: async () => importMessage(await library.request({ type: 'pick', taskId }), t, locale) });
  return <section className="difm-library-task">
    <div className="difm-library-controls"><h3>{t('Linked files')}</h3>
      <button className="difm-button" disabled={action.busy} onClick={() => void pick()}>{t('Import and attach')}</button>
    </div>
    {action.status && <p role="status">{t(action.status)}</p>}
    {action.error && <p role="alert">{t(action.error)}</p>}
    <LinkedFileResults page={page} link={{ kind: 'task', targetId: taskId }} library={library} action={action} onOpen={setSelected} />
    {item && <LibraryItemDialog key={item.id} item={item} library={library} pdf={pdf} onClose={() => setSelected(undefined)} />}
  </section>;
}
