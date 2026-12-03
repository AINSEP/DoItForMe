import { invoke } from '../../bridge.ts';
import { useCallback, useEffect, useState } from 'react';
import { initialPdfView, type PdfBridge, type PdfViewState } from '../../../contracts/pdf.ts';
import { signingError } from './signing-state.ts';

export function usePdfView(bridge: PdfBridge, id: string, signRoute: boolean) {
  const [state, setState] = useState<PdfViewState>(initialPdfView);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    let request = 0;
    const refresh = () => {
      const version = ++request;
      void bridge.viewState({ id }).then((view) => {
        if (current && version === request) setState(view);
      }).catch((reason: unknown) => { if (current && version === request) setError(signingError(reason)); });
    };
    const stop = bridge.onViewChanged({ listener: refresh });
    refresh();
    return () => { current = false; stop(); };
  }, [bridge, id]);
  useEffect(() => {
    if (signRoute) void invoke('pdf.set_view', { id, panel: 'sign' }).catch((reason: unknown) => setError(signingError(reason)));
  }, [bridge, id, signRoute]);
  const run = useCallback((work: () => Promise<PdfViewState>) => {
    setError('');
    void work().catch((reason: unknown) => setError(signingError(reason)));
  }, []);
  const change = useCallback((changes: Partial<PdfViewState>) => run(() => invoke('pdf.set_view', { id, ...changes })), [id, run]);
  return { state, error, change,
    start: () => run(() => invoke('pdf.start_signing', { id })) };
}

export type PdfView = ReturnType<typeof usePdfView>;
