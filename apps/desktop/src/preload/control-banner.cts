export {};

const { ipcRenderer } = require('electron') as typeof import('electron');

window.addEventListener('DOMContentLoaded', () => {
  document.getElementById('stop')?.addEventListener('click', () => ipcRenderer.send('difm:computer-use:stop-banner'));
});
