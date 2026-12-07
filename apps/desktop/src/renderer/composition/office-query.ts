import { useEffect, useState } from 'react';
import type { OfficeItem } from '@difm/contracts';
import type { OfficeListInput, OfficeOpenInput } from '@difm/notes-office/react';
import type { LibraryBridge } from '../../contracts/library.ts';
import { invoke } from '../bridge.ts';
import { describeError } from '../views/live-data.ts';

export function useOfficeList({ bridge, kind, mode, search, revision }: OfficeListInput, library?: LibraryBridge) {
  const [items, setItems] = useState<OfficeItem[]>();
  const [error, report] = useState('');
  useEffect(() => {
    let generation = 0;
    let live = true;
    const read = () => {
      const current = ++generation;
      void bridge.list({ type: 'list', kind, search, trash: mode === 'trash' })
        .then((next) => {
          if (!live || current !== generation) return;
          setItems(mode === 'recent' ? next.filter(({ opened }) => opened > 0).sort((a, b) => b.opened - a.opened) : next);
          report('');
        }, (problem: unknown) => { if (live && current === generation) report(describeError(problem, 'Could not load Office.')); });
    };
    read();
    const stop = bridge.onChanged({ listener: read });
    const stopLibrary = library?.onChanged({ listener: read });
    return () => { live = false; stop(); stopLibrary?.(); };
  }, [bridge, kind, mode, search, revision, library]);
  return { items, error };
}

export function useOpenOffice({ id, libraryId, onOpen }: OfficeOpenInput) {
  const [result, setResult] = useState<{ id: string; item?: OfficeItem; error?: string }>();
  useEffect(() => {
    let live = true;
    void invoke('view.office', { type: 'office', command: libraryId ? { type: 'library', id: libraryId } : { type: 'open', id } }).then(
      (item) => { if (live && !Array.isArray(item)) setResult({ id, item }); },
      (error: unknown) => { if (live) setResult({ id, error: describeError(error, 'Could not open this item.') }); },
    );
    return () => { live = false; };
  }, [id, libraryId]);
  const active = result?.id === id ? result : undefined;
  const officeId = active?.item?.id;
  useEffect(() => { if (officeId) onOpen(officeId); }, [officeId, onOpen]);
  return active;
}

