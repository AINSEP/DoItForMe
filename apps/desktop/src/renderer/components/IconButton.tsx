import type { ComponentPropsWithRef } from 'react';
import { RemixIcon as Glyph } from '@jini-ai/ui';

export { Glyph };

type IconButtonProps = Omit<ComponentPropsWithRef<'button'>, 'type' | 'title' | 'aria-label'> & {
  label: string;
  icon: string;
};

export function IconButton({ label, icon, className, children, ...props }: IconButtonProps) {
  return <button {...props} type="button" className={className ?? 'difm-icon-button'} title={label} aria-label={label}>
    <Glyph name={icon} size={17} />{children}
  </button>;
}
