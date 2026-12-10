import { InfoTip } from '@jini-ai/ui';
import { useId } from 'react';
import { exactRedactable } from '@difm/contracts';
import './secrets.css';

type Translate = (text: string) => string;

export const redactTip = 'When on, this value is hidden as [REDACTED] anywhere it shows up in chat, logs and tool results. Turn it off for values that are ordinary words, like a password that is also a name.';
export const tooShortTip = 'This value is too short to hide in chat. It needs at least 8 characters, or 12 when it is only letters.';

/** The per-credential "Redact in chat" switch, shared by Secrets, the custom key form and Passwords. */
export function RedactToggle({ on, allowed, busy, change, t }: {
  on: boolean; allowed: boolean; busy: boolean; change: (on: boolean) => void; t: Translate;
}) {
  const describedBy = useId();
  const tip = allowed || on ? t(redactTip) : `${t(redactTip)}\n${t(tooShortTip)}`;
  return <div className="difm-secret-redact">
    <label>
      <input type="checkbox" role="switch" name="redactInChat" checked={on}
        disabled={busy || (!allowed && !on)} aria-describedby={describedBy} onChange={(event) => change(event.currentTarget.checked)} />
      {t('Redact in chat')}
    </label>
    <InfoTip label={tip} descriptionId={describedBy} triggerLabel={t('About Redact in chat')} />
  </div>;
}

export function ShortWarning({ value, t }: { value: string; t: Translate }) {
  return value && !exactRedactable(value) ? <small className="difm-secret-warning" role="status">{t('Too short to hide in chat')}</small> : null;
}
