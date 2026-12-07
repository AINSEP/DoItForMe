/** A pin can only read, edit and unpin its own sticky. Main binds the ID to the window. */
export {};

const { contextBridge, ipcRenderer } = require('electron') as typeof import('electron');

contextBridge.exposeInMainWorld('difmStickyWindow', {
  read: () => ipcRenderer.invoke('difm:stickies:window-read'),
  edit: (input: unknown) => ipcRenderer.invoke('difm:stickies:window-edit', input),
  close: () => ipcRenderer.invoke('difm:stickies:window-close'),
  onChanged: (listener: () => void) => {
    const wrapped = () => listener();
    ipcRenderer.on('difm:stickies:window-changed', wrapped);
    return () => ipcRenderer.removeListener('difm:stickies:window-changed', wrapped);
  },
});
