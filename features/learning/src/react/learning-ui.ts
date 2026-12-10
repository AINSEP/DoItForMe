import type { ComponentPropsWithRef, ComponentType, ReactNode } from 'react';
import type { I18nContextValue } from '@jini-ai/ui';
import type { useLearningView } from './use-learning-view.js';

export interface LearningUi {
  useT: () => I18nContextValue['t'];
  useFormats: () => { t: I18nContextValue['t']; date: (value: number | Date, options?: Intl.DateTimeFormatOptions) => string };
  useLearningView: () => ReturnType<typeof useLearningView>;
  PageHeading: ComponentType<{ title: string; description: string; actions?: ReactNode }>;
  EmptyState: ComponentType<{ title: string }>;
  IconButton: ComponentType<ComponentPropsWithRef<'button'> & { label: string; icon: string }>;
  /** Opens another workspace page by name, for the Memory and Skills links. */
  openPage: (page: 'memory' | 'skills') => void;
}
