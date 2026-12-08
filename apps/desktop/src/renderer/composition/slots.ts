import type { ReactNode } from 'react';

/** The renderer supplies renderable contributions by prop, without importing any main binders. */
export type RendererSlots = {
  readonly pageBarEnd?: ReactNode;
  readonly settingsWorkspace?: ReactNode;
  readonly dashboardCalendar?: ReactNode;
};
