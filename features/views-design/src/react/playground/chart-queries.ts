import { useEffect, useState } from 'react';
import { findSpreadsheets } from './data.ts';
import type { ChartLibrary } from './ports.ts';
import type { LibraryItem, SheetsBridge } from '@difm/contracts';

export function useSheetFiles(library: ChartLibrary) {
  const [files, setFiles] = useState<LibraryItem[]>();
  const [query, search] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    let current = true;
    const timer = window.setTimeout(() => {
      void findSpreadsheets(library, { query: query.trim() }).then((items) => {
        if (current) { setFiles(items); setError(false); }
      }).catch((error: unknown) => { if (current && error !== undefined) { setFiles(undefined); setError(true); } });
    }, 180);
    return () => { current = false; window.clearTimeout(timer); };
  }, [library, query]);
  return { files, query, search, error };
}

export function useWorksheetNames(sheets: SheetsBridge, id: string) {
  const [names, setNames] = useState<string[]>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    void sheets.request({ type: 'open', id }).then(({ worksheets }) => {
      if (current) setNames(worksheets.map(({ name }) => name));
    }).catch((error: unknown) => { if (current && error !== undefined) setError(true); });
    return () => { current = false; };
  }, [sheets, id, attempt]);
  const retry = () => { setError(false); setAttempt((value) => value + 1); };
  return { names, error, retry };
}
