const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('prefs', {
  get: () => ipcRenderer.invoke('prefs-get'),
  set: (key, value) => ipcRenderer.invoke('prefs-set', key, value),
  relaunch: () => ipcRenderer.send('prefs-relaunch')
});
