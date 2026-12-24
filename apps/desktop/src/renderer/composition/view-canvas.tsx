import type { ComponentProps } from 'react';
import { useT } from '@jini-ai/ui';
import { useFormats } from '../i18n/index.ts';
import { useLiveData } from '../views/live-data.ts';
import { ViewCanvas as Canvas } from '../views/ViewCanvas.tsx';

const hooks = { useT, useFormats, useLiveData };

export function ViewCanvas(props: Omit<ComponentProps<typeof Canvas>, 'hooks'>) {
  return <Canvas {...props} hooks={hooks} />;
}
