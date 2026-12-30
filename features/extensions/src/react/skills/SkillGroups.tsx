import { useEffect, useState, type FormEvent } from 'react';
import type { SkillGroup, SkillGroupInventory } from '@difm/contracts';
import { skillGroupText as text } from '../../core/skills-i18n.ts';
import type { ExtensionUi } from '../ui.ts';

import type { SkillGroupActions } from '../ui-actions.ts';

function showGroupError(setError: (copy: string) => void, reason: unknown) {
  if (!(reason instanceof Error)) return setError(text.error);
  if (reason.name === 'AbortError') return setError('');
  setError(reason.message.includes(text.reload) ? text.reload : text.error);
}

export function useSkillGroups(actions: SkillGroupActions) {
  const [inventory, setInventory] = useState<SkillGroupInventory>();
  const [error, setError] = useState('');
  useEffect(() => {
    let sequence = 0;
    const refresh = () => {
      const request = ++sequence;
      void actions.list().then((list) => {
        if (request === sequence) { setInventory(list); setError(''); }
      }).catch((reason: unknown) => { if (request === sequence) showGroupError(setError, reason); });
    };
    const unsubscribe = actions.subscribe(refresh);
    refresh();
    return () => { sequence++; unsubscribe(); };
  }, [actions]);
  return { inventory, error };
}

function GroupIcon({ ui, text, icon, onClick }: { ui: ExtensionUi; text: string; icon: string; onClick: () => void }) {
  return <button type="button" className="difm-icon-button" title={text} aria-label={text} onClick={onClick}><ui.Glyph name={icon} size={16} /></button>;
}

function MemberFields({ ui, inventory, selected, toggle }: {
  ui: ExtensionUi; inventory: SkillGroupInventory; selected: string[]; toggle: (key: string) => void;
}) {
  const t = ui.useT();
  const available = new Map(inventory.skills.map((skill) => [skill.key, skill]));
  const missing = selected.filter((key) => !available.has(key)).map((key) => ({ key, name: key, source: '', enabled: false, reason: text.missing }));
  return <fieldset className="difm-skill-group-members">
    <legend>{t(text.members)}</legend>
    {[...inventory.skills, ...missing].map(({ key, name, source, enabled, reason }) => <label key={key}>
      <input type="checkbox" checked={selected.includes(key)} disabled={selected.length >= 12 && !selected.includes(key)} onChange={() => toggle(key)} />
      <span>{[name, source, !enabled && t(reason ?? text.unavailable)].filter(Boolean).join(' · ')}</span>
    </label>)}
  </fieldset>;
}

function GroupEditor({ ui, group, inventory, save, close, useMutation }: {
  ui: ExtensionUi; group?: SkillGroup; inventory: SkillGroupInventory; save: SkillGroupActions['save']; close: () => void; useMutation: typeof useGroupMutation;
}) {
  const t = ui.useT();
  const [name, setName] = useState(group?.name ?? '');
  const [members, setMembers] = useState(group?.members ?? []);
  const { busy, error, run } = useMutation(close);
  const toggle = (key: string) => setMembers((keys) => keys.includes(key) ? keys.filter((member) => member !== key) : [...keys, key]);
  const submit = (event: FormEvent) => { event.preventDefault(); run(() => save({ id: group?.id, expectedRevision: group?.revision, name, members })); };
  return <ui.WorkspaceDialog title={t(group ? text.edit : text.add)} onClose={close} pending={busy}>
    <ui.DialogForm onSubmit={submit} actions={
      <button className="difm-button is-primary" type="submit" disabled={busy || !name.trim() || !members.length || members.length > 12}>{t('Save')}</button>}>
      <div className="difm-skill-group-editor"><label>{t(text.name)}<input value={name} maxLength={60} required onChange={(event) => setName(event.target.value)} /></label>
      <MemberFields ui={ui} inventory={inventory} selected={members} toggle={toggle} />
      {error && <p role="alert">{t(error)}</p>}</div>
    </ui.DialogForm>
  </ui.WorkspaceDialog>;
}

function useGroupMutation(close: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    void action().then(close).catch((reason: unknown) => showGroupError(setError, reason)).finally(() => setBusy(false));
  };
  return { busy, error, run };
}

function GroupDelete({ ui, group, remove, close, useMutation }: {
  ui: ExtensionUi; group: SkillGroup; remove: SkillGroupActions['remove']; close: () => void; useMutation: typeof useGroupMutation;
}) {
  const t = ui.useT();
  const { busy, error, run } = useMutation(close);
  return <ui.WorkspaceConfirmation title={t(text.confirmRemove, { name: group.name })} confirmLabel={t(text.remove)}
    tone="danger" pending={busy} onCancel={close} onConfirm={() => run(() => remove({ id: group.id, expectedRevision: group.revision }))}
    body={<><p>{t(text.keepsSkills)}</p>{error && <p role="alert">{t(error)}</p>}</>} />;
}

type Selection = { type: 'edit'; group?: SkillGroup } | { type: 'delete'; group: SkillGroup };

export function SkillGroups({ ui, actions, useGroups = useSkillGroups }: { ui: ExtensionUi; actions: SkillGroupActions; useGroups?: typeof useSkillGroups }) {
  const t = ui.useT();
  const { inventory, error } = useGroups(actions);
  const [selection, setSelection] = useState<Selection>();
  const close = () => setSelection(undefined);
  if (!inventory) return error ? <p role="alert">{t(error)}</p> : null;
  const add = <GroupIcon ui={ui} text={t(text.add)} icon={inventory.groups.length ? 'add-line' : 'folder-add-line'}
    onClick={() => setSelection({ type: 'edit' })} />;
  return <>
    {/* With no groups there is nothing to head: only the way to add one, beside Add a skill. */}
    {inventory.groups.length ? <section className="difm-skill-groups">
      <div className="difm-page-actions"><h2>{t(text.groups)}</h2>{add}</div>
      <ul className="difm-package-list">{inventory.groups.map((group) => <li key={group.id} className="difm-skill-row">
        <strong>{group.name}</strong>
        <div className="difm-page-actions">
          <GroupIcon ui={ui} text={t(text.edit)} icon="pencil-line" onClick={() => setSelection({ type: 'edit', group })} />
          <GroupIcon ui={ui} text={t(text.remove)} icon="delete-bin-line" onClick={() => setSelection({ type: 'delete', group })} />
        </div>
      </li>)}</ul>
    </section> : add}
    {selection?.type === 'edit' && <GroupEditor useMutation={useGroupMutation} ui={ui} group={selection.group} inventory={inventory} save={actions.save} close={close} />}
    {selection?.type === 'delete' && <GroupDelete useMutation={useGroupMutation} ui={ui} group={selection.group} remove={actions.remove} close={close} />}
  </>;
}
