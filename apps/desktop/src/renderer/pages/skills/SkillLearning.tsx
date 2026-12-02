import { useT } from '@jini-ai/ui';
import { useState } from 'react';
import type { SkillInventory, SkillsBridge } from '../../../contracts/skills.ts';
import { SkillHistoryDialog, SkillReviewDialog, useSkillsQuery } from './SkillDialogs.tsx';
import './skills.css';

const list = { action: 'list' } as const;
type Selection = { review: string } | { skill: string };

export function SkillLearning({ bridge }: { bridge: SkillsBridge }) {
  const t = useT();
  const state = useSkillsQuery<SkillInventory>({ bridge, request: list });
  const [selected, select] = useState<Selection>();
  const close = () => select(undefined);
  if (!state) return <p role="status">{t('Loading skill history…')}</p>;
  if (state.error) return <p role="alert">{state.error}</p>;
  const { managed, proposals } = state.value!;
  return <>
    {proposals.length > 0 && <section className="difm-skill-section" aria-label={t('Skill proposals')}>
      <h2>{t('Skill proposals')}</h2>
      <ul className="difm-package-list">
        {proposals.map(({ id, name, isNew }) => <li className="difm-skill-row" key={id}>
          <div><strong>{name}</strong><small>{isNew ? t('New skill') : t('Proposed edit')}</small></div>
          <button type="button" className="difm-button" onClick={() => select({ review: id })}>{t('Review')}</button>
        </li>)}
      </ul>
    </section>}
    {managed.length > 0 && <section className="difm-skill-section" aria-label={t('Versioned skills')}>
      <h2>{t('Versioned skills')}</h2>
      <ul className="difm-package-list">
        {managed.map(({ key, name, plugin, archived, version, useCount }) => <li className="difm-skill-row" key={key}>
          <div><strong>{name}</strong><small>{key.startsWith('learned:') ? t('Learned skills') : plugin}
            {' · '}{archived ? t('Archived · ') : ''}{t('Version')} {version} · {useCount} {useCount === 1 ? t('use') : t('uses')}</small></div>
          <button type="button" className="difm-button" onClick={() => select({ skill: key })}>{t('History')}</button>
        </li>)}
      </ul>
    </section>}
    {selected && ('review' in selected
      ? <SkillReviewDialog bridge={bridge} id={selected.review} close={close} />
      : <SkillHistoryDialog bridge={bridge} skillKey={selected.skill} close={close} />)}
  </>;
}
