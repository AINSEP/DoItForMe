import { defaultProps as defaults } from '@difm/views-design/react';
import { interpolate, type Translate } from '../i18n/index.ts';

export { BlockFields, useBlockSources, ViewEditor } from '../composition/view-controls.tsx';

export const defaultProps = (component: Parameters<typeof defaults>[0], t: Translate = interpolate) => defaults(component, t);
