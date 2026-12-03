import { useEffect, useRef, useState } from 'react';
import { useT } from '@jini-ai/ui';
import { notesError } from '../../../renderer/pages/notes/shared.ts';
import type { MeetingReviewDraft } from '../contracts/index.ts';

export function useMeetingReviewDraft({
  review, conversationId, ready, composer,
}: {
  review?: MeetingReviewDraft; conversationId?: string; ready: boolean;
  composer: { current: { insertText: (text: string) => void } | null };
}) {
  const t = useT();
  const current = useRef({ review, conversationId });
  current.current = { review, conversationId };
  const handled = useRef<MeetingReviewDraft['file'] | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!review || !conversationId || !ready || !composer.current || handled.current === review.file) return;
    handled.current = review.file;
    setError(null);
    void review.bridge.request({ action: 'review', reference: review.file.reference, conversationId }).then(({ reference }) => {
      if (current.current.conversationId !== conversationId) return;
      composer.current?.insertText(t('Review meeting transcript {reference}. Queue confirmed decisions and to-dos with exact timestamped evidence in Action Items for my review.', { reference }));
    }).catch((error: unknown) => setError(notesError({ error }))).finally(() => {
      handled.current = undefined;
      if (current.current.review?.file === review.file) review.done();
    });
  }, [review, conversationId, ready, composer, t]);
  return error;
}
