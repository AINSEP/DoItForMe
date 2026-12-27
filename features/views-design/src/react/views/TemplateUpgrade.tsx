import { operationError } from '@difm/contracts';
import type { Translate } from '../types.ts';
import { useState } from 'react';
import type { PersistedView, TemplateUpgrade as Upgrade, ViewTarget } from '@difm/contracts';

export function TemplateUpgrade({ t, upgrade, view, onUpdate }: { t: Translate;
  upgrade: (input: ViewTarget & { apply: boolean; keepEdits: boolean; digest?: string }) => Promise<Upgrade>; view: PersistedView; onUpdate: (view: PersistedView) => void;
}) {
  const [version, setPreview] = useState<Upgrade>();
  const [error, report] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (apply: boolean, keepEdits = false) => {
    setBusy(true);
    report('');
    try {
      const result = await upgrade({ id: view.id, revision: view.revision, apply, keepEdits, digest: apply ? version?.digest : undefined });
      setPreview(result.applied ? undefined : result);
      if (result.applied) onUpdate(result.applied);
    } catch (problem) { report(operationError({ error: problem, fallback: 'Could not check for a template update.' })); }
    finally { setBusy(false); }
  };
  if (!view.template) return null;
  return <details>
    <summary>{t('Template ·')} {view.template.version}</summary>
    <button type="button" className="difm-button" disabled={busy} onClick={() => void run(false)}>{t('Check for template update')}</button>
    {error && <p role="alert">{error}</p>}
    {version && <UpgradePreview t={t} preview={version} template={view.template} busy={busy}
      apply={(keepEdits) => void run(true, keepEdits)} dismiss={() => setPreview(undefined)} />}
  </details>;
}

function UpgradePreview({ t, preview, template, busy, apply, dismiss }: { t: Translate;
  preview: Upgrade; template: NonNullable<PersistedView['template']>; busy: boolean;
  apply: (keepEdits: boolean) => void; dismiss: () => void;
}) {
  const hasConflicts = preview.conflicts.length > 0;
  return <>
    <p role="status">{preview.version === template.version ? t('The current template version is installed.') : t('Template version {version}', { version: preview.version })}</p>
    {hasConflicts && <ul>{preview.conflicts.map((conflict) => <li key={conflict}>{conflict}</li>)}</ul>}
    {preview.draft && <div className="difm-view-controls">
      <button type="button" className="difm-button" disabled={busy}
        onClick={() => apply(hasConflicts)}>{hasConflicts ? t('Apply and keep my edits at conflicts') : t('Apply template update')}</button>
      <button type="button" className="difm-button" onClick={dismiss}>{t('Keep my version')}</button>
      <a className="difm-button" href={`#/custom?template=${encodeURIComponent(template.contribution)}`}>{t('Install as another page')}</a>
    </div>}
  </>;
}
