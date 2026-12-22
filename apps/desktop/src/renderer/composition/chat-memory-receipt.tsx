import { useEffect, useState } from 'react';
import { useT } from '@jini-ai/ui';
import { reportRendererFailure } from '@difm/chat/react';
import type { ChatMessage } from '@jini-ai/chat';
import type { MemoryBridge } from '@difm/contracts';
import type { LearningEvent } from '@difm/contracts/learning';
import { invoke, readBridge } from '../bridge.ts';

function useReceipts({ bridge, runId }: { bridge: MemoryBridge; runId: string }) {
  const [events, setEvents] = useState<LearningEvent[]>([]);
  useEffect(() => {
    let revision = 0;
    const refresh = () => {
      const request = ++revision;
      void invoke('learning.feed', { runId }).then((page) => {
        if (request === revision) setEvents(page.events.filter(({ kind }) => kind !== 'curator'));
      }).catch((error: unknown) => {
        if (request === revision) reportRendererFailure(error, 'Read chat memory receipts');
      });
    };
    const unsubscribe = bridge.onChanged({ listener: refresh });
    refresh();
    return () => { ++revision; unsubscribe(); };
  }, [bridge, runId]);
  return events;
}

type ReceiptView = { event: LearningEvent; busy: boolean; failure: boolean; undone: boolean; onUndo: () => void; useTranslate: typeof useT };

function SkillReceipt({ event, busy, failure, undone, onUndo, useTranslate }: ReceiptView) {
  const t = useTranslate();
  const name = event.targetKey.replace(/^[a-z-]+:/u, '');
  const open = <a href="#/learning">{t('Open Learning')}</a>;
  if (undone || event.status === 'undone') return <p role="status">{t('Skill change undone')}: {name}</p>;
  if (event.status === 'pending') return <p role="status">{t('Skill change waiting for review')}: {name} · {open}</p>;
  if (event.status !== 'applied') return null;
  return <p>
    <span role="status">{t('Skill updated')}: {name}</span> · {open}
    {event.canUndo && <> · <button type="button" className="difm-button" disabled={busy} onClick={onUndo}>{t('Undo')}</button></>}
    {failure && <span role="alert"> {t('Could not undo this skill change.')}</span>}
  </p>;
}

function ReceiptItem({ event, useTranslate }: { event: LearningEvent; useTranslate: typeof useT }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(false);
  const [undone, setUndone] = useState(false);
  const undo = async () => {
    setBusy(true);
    setFailure(false);
    try {
      await invoke('learning.undo', { id: event.id });
      setUndone(true);
    } catch (error) {
      reportRendererFailure(error, 'Undo chat learning');
      setFailure(true);
    } finally {
      setBusy(false);
    }
  };
  const view = { event, busy, failure, undone, onUndo: () => { void undo(); }, useTranslate };
  return event.kind === 'skill' ? <SkillReceipt {...view} /> : <MemoryReceipt {...view} />;
}

function MemoryReceipt({ event, busy, failure, undone, onUndo, useTranslate }: ReceiptView) {
  const t = useTranslate();
  if (event.action === 'blocked' && event.riskReasons.includes('credentials')) {
    return <p role="status">{t('Store credentials in')} <a href="#/secrets">{t('Secrets')}</a>.</p>;
  }
  if (event.action !== 'added') return null;
  if (event.status === 'pending') return <p role="status">{t('Waiting for review')}</p>;
  if (undone || event.status === 'undone') return <p role="status">{t('Memory save undone')}</p>;
  if (event.status !== 'applied') return null;
  return <p>
    <span role="status">{t('Saved')}</span>
    {event.canUndo && <> · <button type="button" className="difm-button" disabled={busy} onClick={onUndo}>{t('Undo')}</button></>}
    {failure && <span role="alert"> {t('Could not undo this memory save.')}</span>}
  </p>;
}

function RunReceipts({ bridge, runId, useEvents, useTranslate }: {
  bridge: MemoryBridge; runId: string; useEvents: typeof useReceipts; useTranslate: typeof useT;
}) {
  const events = useEvents({ bridge, runId });
  return <>{events.map((event) => <ReceiptItem key={event.id} event={event} useTranslate={useTranslate} />)}</>;
}

export function ChatMemoryReceipt({ messages }: { messages: readonly ChatMessage[] }) {
  const bridge = readBridge({ win: window })?.memory;
  const last = messages.at(-1);
  if (!bridge || last?.role !== 'assistant' || !last.runId) return null;
  return <RunReceipts key={last.runId} bridge={bridge} runId={last.runId} useEvents={useReceipts} useTranslate={useT} />;
}
