import { forwardRef, useState, type ClipboardEvent, type ComponentProps } from 'react';
import { SecretInput, useSecretReveal } from '@jini-ai/ui-kit/react';
import './vault-secret-input.css';

/** Attributes that keep browsers and password-manager extensions from filling or saving a field. */
export const noCaptureAttrs = {
  autoComplete: 'off',
  autoCorrect: 'off',
  autoCapitalize: 'off',
  spellCheck: false,
  'data-1p-ignore': 'true',
  'data-lpignore': 'true',
  'data-bwignore': 'true',
  'data-form-type': 'other',
  'data-protonpass-ignore': 'true',
} as const;

/** Keeps the input a text field: browsers only offer to save passwords from type="password". */
function useTextSecretReveal(...args: Parameters<typeof useSecretReveal>) {
  return { ...useSecretReveal(...args), inputType: 'text' as const };
}

type Props = Omit<ComponentProps<typeof SecretInput>, 'revealed' | 'onRevealedChange' | 'useSecretRevealHook'>;

/**
 * SecretInput for vault values. It masks with CSS (data-masked) instead of type="password", blocks
 * copy while masked and carries noCaptureAttrs, so no browser or extension offers "Save password?".
 */
export const VaultSecretInput = forwardRef<HTMLInputElement, Props>(function VaultSecretInput(props, ref) {
  const [revealed, setRevealed] = useState(false);
  const guard = (event: ClipboardEvent<HTMLInputElement>) => { if (!revealed) event.preventDefault(); };
  return <SecretInput {...noCaptureAttrs} {...props} ref={ref} autoComplete="off"
    revealed={revealed} onRevealedChange={setRevealed} useSecretRevealHook={useTextSecretReveal}
    data-masked={revealed ? undefined : 'true'} onCopy={guard} onCut={guard} />;
});
