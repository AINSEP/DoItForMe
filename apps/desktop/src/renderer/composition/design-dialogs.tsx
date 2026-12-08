import { useT } from '@jini-ai/ui';
import type { ComponentProps } from 'react';
import { ColorFields as Colors, DialogActions as Actions, ShapeFields as Shape, StyleDialog as Style, TitleDialog as Title,
  useSave } from '@difm/views-design/react';
import { DesignModal } from '../shared/DesignModal.tsx';

export { DesignModal };
export function ColorFields(props: Omit<ComponentProps<typeof Colors>, 't'>) { return <Colors {...props} t={useT()} />; }
export function DialogActions(props: Omit<ComponentProps<typeof Actions>, 't'>) { return <Actions {...props} t={useT()} />; }
export function ShapeFields(props: Omit<ComponentProps<typeof Shape>, 't'>) { return <Shape {...props} t={useT()} />; }
export function StyleDialog(props: Omit<ComponentProps<typeof Style>, 't' | 'DesignModal' | 'useSave'>) {
  return <Style {...props} t={useT()} DesignModal={DesignModal} useSave={useSave} />;
}
export function TitleDialog(props: Omit<ComponentProps<typeof Title>, 't' | 'DesignModal' | 'useSave'>) {
  return <Title {...props} t={useT()} DesignModal={DesignModal} useSave={useSave} />;
}
