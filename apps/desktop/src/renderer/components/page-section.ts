import { createContext, useContext } from 'react';

/** The sidebar section the open page belongs to (WORK, OFFICE, ...). Page headings show it as their eyebrow label. */
export const PageSectionContext = createContext<string | undefined>(undefined);

export function usePageSection() {
  return useContext(PageSectionContext);
}
