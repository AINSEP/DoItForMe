import { useEffect, useRef, useState } from 'react';
import { useT } from '@jini-ai/ui';
import { createObservabilityClient, type ObservabilityFetch } from '@jini-ai/observability/client';
import { ObservabilityPage } from '@jini-ai/observability/react';
import type { ObservabilityConfirmRequest } from '@jini-ai/core/contracts/observability-module';
import type { ObservabilitySelfTestResult } from '@jini-ai/observability/server';
import '@jini-ai/observability/react/styles.css';
import { observabilityPath, observabilitySelfTestPath } from '../../contracts/observability.ts';
import { WorkspaceConfirmation } from '../shared/WorkspaceDialog.tsx';
import { IconButton } from '../shared/IconButton.tsx';
import { observabilityFetch } from '../bridge.ts';

type Question = ObservabilityConfirmRequest & { answer: (accepted: boolean) => void };

function useClearConfirmation() {
  const pending = useRef<Question | undefined>(undefined);
  const [question, setQuestion] = useState<Question>();
  useEffect(() => () => { pending.current?.answer(false); }, []);
  const confirm = (request: ObservabilityConfirmRequest) => new Promise<boolean>((answer) => {
    pending.current?.answer(false);
    pending.current = { ...request, answer };
    setQuestion(pending.current);
  });
  const settle = (accepted: boolean) => {
    pending.current?.answer(accepted);
    pending.current = undefined;
    setQuestion(undefined);
  };
  return { question, confirm, settle };
}

function SelfTest({ send }: { send: ObservabilityFetch }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function test() {
    setBusy(true);
    try {
      const response = await send(observabilitySelfTestPath, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      if (!response.ok) throw new Error('Self-test could not run.');
      const result: ObservabilitySelfTestResult = await response.json();
      const passed = [result.saved, result.readBack, result.secretMasked, result.emailMasked].every((value) => value === 'pass');
      setMessage(t(passed ? 'Observability self-test passed ({id}).' : 'Observability self-test did not pass ({id}).', { id: result.errorId }));
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setMessage(t('Observability self-test could not run.'));
    }
    finally { setBusy(false); }
  }
  return <div>
    <IconButton icon="test-tube-line" label={t('Run observability self-test')} disabled={busy} onClick={() => void test()} />
    <span role="status">{message}</span>
  </div>;
}

export default function WorkspaceObservability() {
  const t = useT();
  const { question, confirm, settle } = useClearConfirmation();
  const [data] = useState(() => createObservabilityClient({ baseUrl: observabilityPath, fetch: observabilityFetch }, {
    clear: true, exportStatus: true, losses: true,
  }));
  return <>
    <SelfTest send={observabilityFetch} />
    <ObservabilityPage data={data} slots={{ confirm, translate: t }} />
    {question && <WorkspaceConfirmation title={t(question.title)} body={t(question.message)} confirmLabel={t(question.confirmLabel)}
      tone="danger" onCancel={() => settle(false)} onConfirm={() => settle(true)} />}
  </>;
}
