import { useCallback, useState } from 'react';
import type { SchedulesBridge } from '@difm/contracts';
import type { EventLinkChange, EventLinkOverview, EventLinksUiBridge } from '../../core/event-links/settings.ts';
import { eventLinkCopy as copy } from '../../core/tasks-i18n.ts';
import type { TaskUi } from '../ui.ts';
import { EventLinksEditor } from './EventLinksEditor.tsx';

type Link = EventLinkOverview['links'][number];
type Secret = { link: Link; value: string };

function EventLinkActions({ ui, link, busy, change, reveal, replace, remove }: {
  ui: TaskUi; link: Link; busy: boolean; change: (input: EventLinkChange) => void;
  reveal?: () => void; replace: () => void; remove: () => void;
}) {
  const { IconButton, useT } = ui;
  const t = useT();
  const { id, name, paused, unseen, overlap } = link;
  return <div className="difm-event-link-actions">
    {unseen && reveal && <IconButton icon="key-2-line" label={t(copy.reveal, { name })} disabled={busy} onClick={reveal} />}
    <IconButton icon={paused ? 'play-line' : 'pause-line'} label={t(paused ? copy.resume : copy.pause, { name })}
      disabled={busy} onClick={() => change({ id, action: paused ? 'resume' : 'pause' })} />
    <IconButton icon="refresh-line" label={t(copy.replace, { name })} disabled={busy} onClick={replace} />
    {overlap && <IconButton icon="lock-line" label={t(copy.endOverlap, { name })} disabled={busy}
      onClick={() => change({ id, action: 'end-overlap' })} />}
    <IconButton icon="delete-bin-line" label={t(copy.delete, { name })} disabled={busy} onClick={remove} />
  </div>;
}

function SecretDialog({ ui, secret, close }: { ui: TaskUi; secret: Secret; close: () => void }) {
  const { WorkspaceDialog, useT } = ui;
  const t = useT();
  return <WorkspaceDialog title={t(copy.secret)} onClose={close} iconClose>
    <div className="difm-dialog-body">
      <dl className="difm-event-link-secret">
        <dt>{t(copy.address)}</dt><dd><code>{secret.link.address}</code></dd>
      </dl>
      <code className="difm-event-link-key">{secret.value}</code>
      <pre className="difm-event-link-example">{t(secret.link.profile === 'github' ? copy.githubExample : copy.standardExample)}</pre>
    </div>
  </WorkspaceDialog>;
}

function ReplacementDialog({ ui, link, close, replace }: {
  ui: TaskUi; link: Link; close: () => void; replace: (endNow: boolean) => void;
}) {
  const { DialogForm, WorkspaceDialog, useT } = ui;
  const t = useT();
  return <WorkspaceDialog title={t(copy.replace, { name: link.name })} onClose={close} iconClose>
    <DialogForm onSubmit={(event) => { event.preventDefault(); replace(new FormData(event.currentTarget).has('endNow')); }}
      actions={<button type="submit" className="difm-button is-primary">{t(copy.replace, { name: link.name })}</button>}>
      <label><input type="checkbox" name="endNow" /> {t(copy.endNow)}</label>
    </DialogForm>
  </WorkspaceDialog>;
}

function DeleteDialog({ ui, link, close, remove }: { ui: TaskUi; link: Link; close: () => void; remove: () => void }) {
  const { WorkspaceConfirmation, useT } = ui;
  const t = useT();
  return <WorkspaceConfirmation title={t(copy.delete, { name: link.name })} body={t(copy.deleteWarning, { count: link.pending })}
    confirmLabel={t(copy.deleteConfirm)} tone="danger" onCancel={close} onConfirm={remove} />;
}

function AttentionList({ ui, rows, links, events, busy }: {
  ui: TaskUi; rows: EventLinkOverview['attention']; links: Link[]; events: Panel['dispose']; busy: boolean;
}) {
  const { IconButton, useT } = ui;
  const t = useT();
  if (!rows.length) return null;
  return <div><h3>{t(copy.attention)}</h3><ul className="difm-event-link-list">
    {rows.map(({ id, linkId, title, reason }) => <li key={id} className="difm-event-link-row">
      <div><strong>{title ?? links.find((link) => link.id === linkId)?.name}</strong>
        <small>{t(reason === 'target-unavailable' ? copy.missingTarget : copy.invalidFields)}</small></div>
      <div className="difm-event-link-actions">
        <IconButton icon="refresh-line" label={t(copy.retry)} disabled={busy} onClick={() => events({ id, action: 'retry' })} />
        <IconButton icon="close-line" label={t(copy.dismiss)} disabled={busy} onClick={() => events({ id, action: 'dismiss' })} />
      </div>
    </li>)}
  </ul></div>;
}

function useEventLinks({ ui, bridge, changes }: { ui: TaskUi; bridge: EventLinksUiBridge; changes: SchedulesBridge }) {
  const read = useCallback(() => bridge.overview(), [bridge]);
  const query = ui.useTaskQuery({ bridge: changes, read });
  const action = ui.useTaskAction();
  const [secret, setSecret] = useState<Secret>();
  const [notice, setNotice] = useState<string>();
  const run = (work: () => Promise<unknown>) => action.run({ work: async () => {
    setNotice(undefined);
    await work();
    query.refresh();
  } });
  const reveal = (link: Link) => run(async () => {
    const value = await bridge.reveal?.({ id: link.id });
    if (value) setSecret({ link, value });
  });
  const dispose = (input: Parameters<EventLinksUiBridge['event']>[0]) =>
    run(async () => { setNotice((await bridge.event(input)).message); });
  return { ...query, ...action, error: action.error || query.error, secret, setSecret, run, reveal, notice, dispose };
}

type Panel = ReturnType<typeof useEventLinks>;

function EventLinkRows({ ui, links, bridge, panel, replace, remove }: {
  ui: TaskUi; links: Link[]; bridge: EventLinksUiBridge; panel: Panel; replace: (link: Link) => void; remove: (link: Link) => void;
}) {
  const t = ui.useT();
  if (!links.length) return null;
  return <ul className="difm-event-link-list">{links.map((link) => <li key={link.id} className="difm-event-link-row">
    <div><strong>{link.name}</strong> · {link.targetName} · {t(link.paused ? copy.paused : copy.active)}
      <small>{link.address}</small>{link.note && <small>{t(link.note)}</small>}</div>
    <EventLinkActions ui={ui} link={link} busy={panel.busy} change={(input) => panel.run(() => bridge.change(input))}
      reveal={bridge.reveal && (() => panel.reveal(link))} replace={() => replace(link)} remove={() => remove(link)} />
  </li>)}</ul>;
}

function EventLinkDialogs({ ui, bridge, panel, creating, stopCreating, replacement, stopReplacing, removal, stopRemoving }: {
  ui: TaskUi; bridge: EventLinksUiBridge; panel: Panel; creating: boolean; stopCreating: () => void;
  replacement?: Link; stopReplacing: () => void; removal?: Link; stopRemoving: () => void;
}) {
  const { data, run, secret, setSecret } = panel;
  return <>
    {creating && data && <EventLinksEditor ui={ui} targets={data.targets} close={stopCreating}
      save={(input) => { stopCreating(); run(() => bridge.create(input)); }} />}
    {replacement && <ReplacementDialog ui={ui} link={replacement} close={stopReplacing}
      replace={(endNow) => { stopReplacing(); run(() => bridge.change({ id: replacement.id, action: 'replace', endNow })); }} />}
    {removal && <DeleteDialog ui={ui} link={removal} close={stopRemoving}
      remove={() => { stopRemoving(); run(() => bridge.change({ id: removal.id, action: 'delete' })); }} />}
    {secret && <SecretDialog ui={ui} secret={secret} close={() => setSecret(undefined)} />}
  </>;
}

const emptyOverview: EventLinkOverview = { links: [], targets: [], attention: [], listenerUnavailable: false };

export function EventLinksPanel({ ui, bridge, changes, useEventLinksHook = useEventLinks }: {
  ui: TaskUi; bridge: EventLinksUiBridge; changes: SchedulesBridge; useEventLinksHook?: typeof useEventLinks;
}) {
  const { IconButton, useT } = ui;
  const t = useT();
  const panel = useEventLinksHook({ ui, bridge, changes });
  const [creating, setCreating] = useState(false);
  const [replacement, setReplacement] = useState<Link>();
  const [removal, setRemoval] = useState<Link>();
  const { data = emptyOverview, busy, error, notice, dispose } = panel;
  return <section className="difm-schedule-section difm-event-links" aria-label={t(copy.title)}>
    <div className="difm-event-link-row"><h2>{t(copy.title)}</h2>
      <IconButton icon="add-line" label={t(copy.create)} disabled={busy || !data.targets.length} onClick={() => setCreating(true)} /></div>
    {error && <p role="alert">{t(error)}</p>}
    {notice && <p role="alert">{t(notice)}</p>}
    {data.listenerUnavailable && <p role="status">{t(copy.unavailable)}</p>}
    <EventLinkRows ui={ui} bridge={bridge} panel={panel} links={data.links} replace={setReplacement} remove={setRemoval} />
    <AttentionList ui={ui} rows={data.attention} links={data.links} busy={busy} events={dispose} />
    <EventLinkDialogs ui={ui} bridge={bridge} panel={panel} creating={creating} stopCreating={() => setCreating(false)}
      replacement={replacement} stopReplacing={() => setReplacement(undefined)}
      removal={removal} stopRemoving={() => setRemoval(undefined)} />
  </section>;
}
