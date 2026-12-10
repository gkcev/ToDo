const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('store', {
  load: () => ipcRenderer.invoke('data:load'),
  save: (data) => ipcRenderer.invoke('data:save', data),
  path: () => ipcRenderer.invoke('data:path'),
  openUrl: (url) => ipcRenderer.invoke('open:url', url),
});
