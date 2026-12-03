import { useT } from '@jini-ai/ui';
import { Glyph } from '../../../renderer/components/ShellChrome.tsx';

export function QueuePagination({ label, previous, next, onPrevious, onNext }: {
  label: string; previous: boolean; next: boolean; onPrevious: () => void; onNext: () => void;
}) {
  const t = useT();
  if (!previous && !next) return null;
  return <nav className="difm-queue-pagination" aria-label={t('Pagination')}>
    <span aria-live="polite">{label}</span>
    <button type="button" className="difm-button" aria-label={t('Previous page')} title={t('Previous page')}
      disabled={!previous} onClick={onPrevious}><Glyph name="arrow-left-line" /></button>
    <button type="button" className="difm-button" aria-label={t('Next page')} title={t('Next page')}
      disabled={!next} onClick={onNext}><Glyph name="arrow-right-line" /></button>
  </nav>;
}
