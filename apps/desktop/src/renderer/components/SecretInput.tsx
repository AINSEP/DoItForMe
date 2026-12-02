import { useT } from '@jini-ai/ui';
import { SecretInput as Input, type SecretInputProps } from '@jini-ai/ui-kit/react';
import type { Ref } from 'react';

export function SecretInput({ label, ref, ...props }: SecretInputProps & { ref?: Ref<HTMLInputElement> }) {
  const t = useT();
  return <Input {...props} ref={ref} label={label} toggleLabels={{ show: t('Show {label}', { label }), hide: t('Hide {label}', { label }) }} />;
}
