import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** The element at the end of the file tab row. It stays null outside the Folders workspace. */
const FileToolsContext = createContext<HTMLElement | null>(null);
export const FileToolsSlot = FileToolsContext.Provider;

export function FileTools({ children, useSlot = useContext }: { children: ReactNode; useSlot?: typeof useContext }) {
  const slot = useSlot(FileToolsContext);
  return slot ? createPortal(children, slot) : <>{children}</>;
}
